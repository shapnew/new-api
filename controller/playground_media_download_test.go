package controller

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func requestPlaygroundMediaDownload(t *testing.T, target string) *httptest.ResponseRecorder {
	t.Helper()
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodGet, target, nil)
	PlaygroundMediaDownload(context)
	return recorder
}

func downloadTarget(mediaUrl string) string {
	return "/pg/media/download?url=" + url.QueryEscape(mediaUrl)
}

// The SSRF-protected client rejects the test server's loopback address and
// random port by default; allow both for the success paths.
func allowMediaDownloadTestServer(t *testing.T) {
	t.Helper()
	service.InitHttpClient()
	original := *system_setting.GetFetchSetting()
	system_setting.GetFetchSetting().EnableSSRFProtection = true
	system_setting.GetFetchSetting().AllowPrivateIp = true
	system_setting.GetFetchSetting().AllowedPorts = []string{"1-65535"}
	t.Cleanup(func() { *system_setting.GetFetchSetting() = original })
}

func TestPlaygroundMediaDownloadReturnsImageAsAttachment(t *testing.T) {
	allowMediaDownloadTestServer(t)
	image := []byte("\x89PNG\r\n\x1a\nimage")
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(image)
	}))
	defer upstream.Close()

	recorder := requestPlaygroundMediaDownload(t, downloadTarget(upstream.URL+"/result.png"))

	require.Equal(t, http.StatusOK, recorder.Code)
	assert.Contains(t, recorder.Header().Get("Content-Disposition"), "attachment")
	assert.Contains(t, recorder.Header().Get("Content-Disposition"), ".png")
	assert.Equal(t, "image/png", recorder.Header().Get("Content-Type"))
	assert.Equal(t, image, recorder.Body.Bytes())
}

func TestPlaygroundMediaDownloadRejectsNonMediaContent(t *testing.T) {
	allowMediaDownloadTestServer(t)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		_, _ = io.WriteString(w, "<html></html>")
	}))
	defer upstream.Close()

	recorder := requestPlaygroundMediaDownload(t, downloadTarget(upstream.URL+"/page"))

	require.Equal(t, http.StatusUnsupportedMediaType, recorder.Code)
	assert.Empty(t, recorder.Header().Get("Content-Disposition"))
}

func TestPlaygroundMediaDownloadRequiresHttpURL(t *testing.T) {
	cases := map[string]string{
		"missing":     "/pg/media/download",
		"file scheme": downloadTarget("file:///etc/passwd"),
		"empty url":   downloadTarget(""),
		"ftp scheme":  downloadTarget("ftp://example.com/image.png"),
		"no host":     downloadTarget("http://"),
	}
	for name, target := range cases {
		t.Run(name, func(t *testing.T) {
			recorder := requestPlaygroundMediaDownload(t, target)
			require.Equal(t, http.StatusBadRequest, recorder.Code)
		})
	}
}
