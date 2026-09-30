package silievo

const ChannelName = "SiliEvo"

const silievoMaxAudioResponseBytes int64 = 64 << 20

const (
	TTSEndpoint            = "/v1/audio/tts"
	TranscriptionsEndpoint = "/v1/audio/transcriptions"
)

var ModelList = []string{
	"cosyvoice-v3-flash",
	"aliyun_asr/qwen3-asr-flash",
	"aliyun_asr/qwen3-asr-flash-filetrans",
}
