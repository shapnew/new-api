package relay

import (
	"bufio"
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/relay/channel/novelai"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

// novelAIZipSignature is the local-file-header magic every non-empty ZIP
// archive starts with. NovelAI answers a successful generation with one.
var novelAIZipSignature = []byte{'P', 'K', 0x03, 0x04}

// NovelAIImageHelper serves the NovelAI native POST /ai/generate-image
// contract: the client's JSON body is forwarded upstream with the billed
// fields pinned to their validated values, and the upstream ZIP archive is
// streamed back unchanged.
//
// It is a sibling of ImageHelper rather than a branch inside it because the two
// flows are inverse conversions. ImageHelper rewrites an OpenAI-format request
// into NovelAI shape and rebuilds the ZIP as OpenAI JSON; this handler must not
// touch either direction, so it bypasses ConvertImageRequest and DoResponse
// entirely. Billing is still shared: the validator projected the native body
// onto a dto.ImageRequest, so the ordinary pre-consume, image-quantity
// reservation, settlement and refund chain runs unchanged.
func NovelAIImageHelper(c *gin.Context, info *relaycommon.RelayInfo) *types.NewAPIError {
	info.InitChannelMeta(c)
	info.BillingImageCount = nil
	info.ImageRequestCount = 0

	payload, ok := common.GetContextKeyType[*dto.NovelAIImagePayload](c, constant.ContextKeyNovelAIImagePayload)
	if !ok || payload == nil {
		return types.NewErrorWithStatusCode(
			errors.New("novelai native: missing parsed request payload"),
			types.ErrorCodeInvalidRequest,
			http.StatusBadRequest,
			types.ErrOptionWithSkipRetry(),
		)
	}

	imageReq, ok := info.Request.(*dto.ImageRequest)
	if !ok {
		return types.NewErrorWithStatusCode(
			fmt.Errorf("invalid request type, expected dto.ImageRequest, got %T", info.Request),
			types.ErrorCodeInvalidRequest,
			http.StatusBadRequest,
			types.ErrOptionWithSkipRetry(),
		)
	}

	if err := helper.ModelMappedHelper(c, info, imageReq); err != nil {
		return types.NewError(err, types.ErrorCodeChannelModelMappedError, types.ErrOptionWithSkipRetry())
	}

	adaptor := GetAdaptor(info.ApiType)
	if adaptor == nil {
		return types.NewError(fmt.Errorf("invalid api type: %d", info.ApiType), types.ErrorCodeInvalidApiType, types.ErrOptionWithSkipRetry())
	}
	adaptor.Init(info)

	// The body is the client's own JSON with model, input, action and the
	// billed parameters rewritten to the validated values (see OutboundBody).
	body, err := payload.OutboundBody(info.UpstreamModelName)
	if err != nil {
		return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
	}
	requestBody, closer, err := relaycommon.NewOutboundJSONBody(body)
	if err != nil {
		return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
	}
	defer closer.Close()

	imageCount := payload.ImageCount()
	if billingErr := service.PrepareImageBillingForRequest(c, info, imageCount); billingErr != nil {
		return billingErr
	}

	statusCodeMappingStr := c.GetString("status_code_mapping")

	resp, err := adaptor.DoRequest(c, info, requestBody)
	if err != nil {
		// The request may already be generating upstream (e.g. a read timeout),
		// so a retry could make NovelAI render and charge the job twice.
		return types.NewOpenAIError(err, types.ErrorCodeDoRequestFailed, http.StatusInternalServerError, types.ErrOptionWithSkipRetry())
	}
	httpResp, ok := resp.(*http.Response)
	if !ok {
		return types.NewError(fmt.Errorf("unexpected response type: %T", resp), types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
	}
	if httpResp.StatusCode != http.StatusOK {
		newAPIError := service.RelayErrorHandler(c.Request.Context(), httpResp, false)
		service.ResetStatusCode(newAPIError, statusCodeMappingStr)
		return newAPIError
	}

	// Only a ZIP archive is a delivered generation. Anything else on a 200
	// (a misconfigured base URL answering with an HTML page, an empty body)
	// is refunded instead of billed.
	archive, archiveErr := novelAIImageArchive(httpResp.Body)
	if archiveErr != nil {
		service.CloseResponseBodyGracefully(httpResp)
		return archiveErr
	}

	// The upstream generation succeeded and its cost is already incurred, so
	// settlement runs even if the client disconnects mid-download: the copy
	// below logs a truncated transfer but never aborts the billing flow.
	streamNovelAIImageResponse(c, httpResp, archive)

	settleNovelAIImageBilling(c, info, payload)
	return nil
}

// maxNovelAIJSONResponseBytes bounds a JSON image response read into memory
// (18 images of ~1.5 MB as base64 stay well below it).
const maxNovelAIJSONResponseBytes = 64 << 20

// novelAIArchive is the body handed to the client.
type novelAIArchive struct {
	body io.Reader
	// repacked is set when the upstream answered JSON and the images were
	// packed into a ZIP here; the upstream headers then no longer apply.
	repacked bool
	size     int
}

// novelAIImageArchive checks that an upstream 200 body is a ZIP archive and
// returns a reader that still yields the complete body. A JSON body carrying
// the images (sent by some NovelAI-compatible resellers) is repacked into the
// ZIP native clients expect.
func novelAIImageArchive(body io.Reader) (*novelAIArchive, *types.NewAPIError) {
	reader := bufio.NewReader(body)
	signature, err := reader.Peek(len(novelAIZipSignature))
	if err == nil && bytes.Equal(signature, novelAIZipSignature) {
		return &novelAIArchive{body: reader}, nil
	}
	raw, readErr := io.ReadAll(io.LimitReader(reader, maxNovelAIJSONResponseBytes))
	if readErr == nil {
		if images, decodeErr := novelai.DecodeImages(raw); decodeErr == nil {
			if packed, zipErr := novelai.EncodeImagesZip(images); zipErr == nil {
				return &novelAIArchive{body: bytes.NewReader(packed), repacked: true, size: len(packed)}, nil
			}
		}
	}
	return nil, types.NewErrorWithStatusCode(
		errors.New("novelai native: upstream did not return an image archive"),
		types.ErrorCodeBadResponseBody,
		http.StatusBadGateway,
		types.ErrOptionWithSkipRetry(),
	)
}

// settleNovelAIImageBilling settles the reservation and writes the consume log.
// The billed quantity is the validated n_samples, since the ZIP is not parsed
// to recount images.
func settleNovelAIImageBilling(c *gin.Context, info *relaycommon.RelayInfo, payload *dto.NovelAIImagePayload) {
	parameters := payload.ParameterValues()
	usage := &dto.Usage{
		PromptTokens:     1,
		CompletionTokens: payload.ImageCount(),
		TotalTokens:      1,
	}
	logContent := []*common.Message{
		common.NewMessage("NovelAI native protocol"),
		common.NewMessage("Model {{model}}", map[string]any{"model": info.OriginModelName}),
		common.NewMessage("Steps {{steps}}", map[string]any{"steps": parameters.Steps}),
		common.NewMessage("Size {{width}}x{{height}}", map[string]any{"width": parameters.Width, "height": parameters.Height}),
		common.NewMessage("Images {{count}}", map[string]any{"count": payload.ImageCount()}),
	}
	service.PostTextConsumeQuota(c, info, usage, logContent)
}

// streamNovelAIImageResponse copies the upstream response to the client
// unchanged, preserving the status line and the ZIP content type. A mid-copy
// client disconnect is logged and swallowed: the response is already committed,
// so there is no way to report it and no billing decision left to change.
func streamNovelAIImageResponse(c *gin.Context, httpResp *http.Response, archive *novelAIArchive) {
	defer service.CloseResponseBodyGracefully(httpResp)

	if archive.repacked {
		c.Writer.Header().Set("Content-Type", "application/zip")
		c.Writer.Header().Set("Content-Length", strconv.Itoa(archive.size))
		c.Writer.Header().Set("Content-Disposition", "attachment; filename=images.zip")
	} else {
		for _, header := range []string{"Content-Type", "Content-Length", "Content-Disposition"} {
			if value := httpResp.Header.Get(header); value != "" {
				c.Writer.Header().Set(header, value)
			}
		}
	}
	c.Writer.WriteHeader(http.StatusOK)

	if _, err := io.Copy(c.Writer, archive.body); err != nil {
		logger.LogError(c, "novelai native: failed to stream upstream response: "+err.Error())
	}
}
