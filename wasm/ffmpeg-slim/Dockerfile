# Reproducible build of Voxi's slim ffmpeg.wasm core.
#
#   docker buildx build -o wasm/ffmpeg-slim/dist wasm/ffmpeg-slim
#
# or run the "Build slim ffmpeg.wasm" GitHub Actions workflow (free, no local
# toolchain needed). All sources are pinned to exact commits.
FROM emscripten/emsdk:3.1.40 AS build

RUN apt-get update && apt-get install -y --no-install-recommends autoconf automake libtool pkg-config && rm -rf /var/lib/apt/lists/*

# FFmpeg n5.1.4, the version @ffmpeg/core 0.12.6 is built from.
ARG FFMPEG_COMMIT=4729204c17f756e186d622060088371d10b34f7e
# lame, from the fork upstream ffmpeg.wasm builds.
ARG LAME_COMMIT=2badea1974ae36cb8312afe99cff1e6b3b5decee
# ffmpeg.wasm v0.12.10 (released @ffmpeg/core 0.12.6): JS bindings + patched fftools.
ARG FFWASM_COMMIT=c3a763857c5e615ae8674715ad5e4f63ff469e9d

RUN fetch() { mkdir -p "$2" && cd "$2" && git init -q && git remote add origin "$1" \
      && git fetch -q --depth 1 origin "$3" && git checkout -q FETCH_HEAD; } \
 && fetch https://github.com/FFmpeg/FFmpeg.git      /src/ffmpeg "$FFMPEG_COMMIT" \
 && fetch https://github.com/ffmpegwasm/lame.git    /src/lame   "$LAME_COMMIT" \
 && fetch https://github.com/ffmpegwasm/ffmpeg.wasm.git /src/ffwasm "$FFWASM_COMMIT"

COPY components.sh build.sh /recipe/
RUN FFMPEG_SRC=/src/ffmpeg LAME_SRC=/src/lame FFWASM_SRC=/src/ffwasm OUT_DIR=/dist \
    bash -x /recipe/build.sh

FROM scratch
COPY --from=build /dist /
