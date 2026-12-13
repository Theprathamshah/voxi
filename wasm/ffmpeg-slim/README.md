# Slim ffmpeg.wasm core

Voxi only extracts audio, encodes MP3/WAV and re-muxes the original video
stream into MP4. The upstream `@ffmpeg/core` (32 MB) also ships every video
encoder, subtitles, fonts, image formats and filters. This recipe builds a core
with only what Voxi uses (see [components.sh](./components.sh)).

Result: **2.4 MB** `ffmpeg-core.wasm` instead of 32 MB, and noticeably faster
first load (the browser compiles 13x less code). It is a drop-in replacement: same FFmpeg (n5.1.4), same Emscripten (3.1.40),
same JS bindings as `@ffmpeg/core` 0.12.6, so `@ffmpeg/ffmpeg` 0.12.x works unchanged.

## Build

Pick one:

- **GitHub Actions (no local tools):** Actions tab -> "Build slim ffmpeg.wasm"
  -> Run workflow. Download the `ffmpeg-slim-dist` artifact and unzip it into
  `wasm/ffmpeg-slim/dist/`.
- **Docker:** `docker buildx build -o wasm/ffmpeg-slim/dist wasm/ffmpeg-slim`

Commit `wasm/ffmpeg-slim/dist/`. From then on `npm run dev` / `npm run build`
serve the slim core (checksums in `dist/SHA256SUMS` are verified on every
copy). Without `dist/`, the full upstream core is used, so nothing breaks.
`FFMPEG_CORE=full npm run dev` forces the full core.

## What it supports

| | |
|---|---|
| Input | MP4/MOV/M4V, WebM/MKV, MP3, WAV, AAC |
| Input audio | AAC, MP3, Opus, Vorbis, AC-3/E-AC-3, FLAC, ALAC, PCM |
| Video | passed through untouched (H.264, HEVC, VP9, AV1 into MP4) |
| Output | MP3 (LAME), WAV, MP4 (AAC audio), raw PCM |

Changing what Voxi does with ffmpeg (a new filter, codec or output format)
means adding it to `components.sh` and rebuilding.

## License

The slim core is built **without** `--enable-gpl` and without GPL libraries
(x264, x265, ...), so it is LGPL-2.1-or-later (FFmpeg) plus LGPL (LAME). This
directory is the complete, pinned recipe to rebuild it from source, which is
what the LGPL asks of anyone distributing the binary. Keep it in the repository.
