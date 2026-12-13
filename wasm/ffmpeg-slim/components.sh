# FFmpeg components for Voxi's slim ffmpeg.wasm core.
# Single source of truth: sourced by build.sh (WebAssembly) and by the native
# test build that checks this list against the app's real commands.
#
# What Voxi does (src/lib/audio/audioProcessor.ts):
#   1. video file -> mono 48 kHz f32le PCM          (demux + audio decode + resample)
#   2. f32le PCM  -> MP3 (libmp3lame) or WAV (pcm_s16le)
#   3. original video stream (copied, never decoded) + PCM -> MP4 with AAC audio
# Video is never decoded or encoded, so no video codecs are included.
# No GPL components: the resulting build is LGPL-2.1+ (lame is LGPL too).

FFMPEG_COMPONENTS=(
  --disable-everything
  --disable-network
  --disable-avdevice
  --disable-postproc
  --disable-swscale
  --disable-pixelutils

  --enable-protocol=file

  # Input containers. mov covers .mp4/.mov/.m4v/.m4a; the others are cheap and
  # let us accept more upload types later (WebM/MKV, MP3, WAV, AAC).
  --enable-demuxer=mov
  --enable-demuxer=matroska
  --enable-demuxer=mp3
  --enable-demuxer=wav
  --enable-demuxer=aac
  --enable-demuxer=pcm_f32le

  # Audio decoders for what phones, cameras and screen recorders produce.
  --enable-decoder=aac
  --enable-decoder=aac_latm
  --enable-decoder=mp3float
  --enable-decoder=opus
  --enable-decoder=vorbis
  --enable-decoder=ac3
  --enable-decoder=eac3
  --enable-decoder=flac
  --enable-decoder=alac
  --enable-decoder=pcm_s16le
  --enable-decoder=pcm_s16be
  --enable-decoder=pcm_s24le
  --enable-decoder=pcm_s24be
  --enable-decoder=pcm_s32le
  --enable-decoder=pcm_f32le
  --enable-decoder=pcm_f32be

  # Encoders.
  --enable-encoder=aac
  --enable-encoder=pcm_s16le
  --enable-encoder=pcm_f32le
  --enable-libmp3lame
  --enable-encoder=libmp3lame

  # Output containers.
  --enable-muxer=mp4
  --enable-muxer=mp3
  --enable-muxer=wav
  --enable-muxer=pcm_f32le

  # Parsers (stream copy + demuxers that need parsing).
  --enable-parser=aac
  --enable-parser=aac_latm
  --enable-parser=mpegaudio
  --enable-parser=opus
  --enable-parser=vorbis
  --enable-parser=ac3
  --enable-parser=flac
  --enable-parser=h264
  --enable-parser=hevc
  --enable-parser=vp9
  --enable-parser=av1

  # Bitstream filters the mp4 muxer may insert when copying streams.
  --enable-bsf=aac_adtstoasc
  --enable-bsf=vp9_superframe
  --enable-bsf=extract_extradata
  --enable-bsf=null

  # Filters ffmpeg inserts on its own (format/rate conversion, -ss/-to trims).
  # (buffer/abuffer sources and sinks are always built in.)
  --enable-filter=aresample
  --enable-filter=aformat
  --enable-filter=anull
  --enable-filter=atrim
  --enable-filter=null
  --enable-filter=format
  --enable-filter=trim
)
