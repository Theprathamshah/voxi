#!/bin/bash
# Builds Voxi's slim, single-thread ffmpeg.wasm core.
#
# Runs inside the emscripten/emsdk:3.1.40 image (see Dockerfile). Same
# toolchain, FFmpeg version and JS bindings as the official @ffmpeg/core 0.12.6,
# so it is a drop-in replacement for @ffmpeg/ffmpeg 0.12.x. Only the component
# list (components.sh) and the libraries linked are different.
#
# Inputs (env): FFMPEG_SRC, LAME_SRC, FFWASM_SRC (source checkouts), OUT_DIR,
#               optional PREFIX (where lame is installed; default /opt/voxi).
# Also runs on macOS/Linux with a local emsdk 3.1.40 activated.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/components.sh"

PREFIX="${PREFIX:-/opt/voxi}"
JOBS="$(nproc 2>/dev/null || sysctl -n hw.ncpu)"
sha256() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
OPT_FLAGS="-O3 -msimd128"          # same as upstream's production build
export CFLAGS="-I$PREFIX/include $OPT_FLAGS"
export CXXFLAGS="$CFLAGS"
export LDFLAGS="-L$PREFIX/lib $OPT_FLAGS"
export EM_PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig"
export PKG_CONFIG_PATH="$EM_PKG_CONFIG_PATH"

# 1. lame (MP3 encoder, LGPL). Flags from upstream build/lame.sh.
cd "$LAME_SRC"
emconfigure ./configure \
  --prefix="$PREFIX" --host=i686-linux --disable-shared --disable-frontend \
  --disable-analyzer-hooks --disable-dependency-tracking --disable-gtktest
emmake make install -j"$JOBS"

# 2. FFmpeg libraries. Base flags from upstream build/ffmpeg.sh (single-thread),
#    but no --enable-gpl: nothing here needs it, so the build stays LGPL.
cd "$FFMPEG_SRC"
emconfigure ./configure \
  --target-os=none --arch=x86_32 --enable-cross-compile \
  --disable-asm --disable-stripping --disable-programs --disable-doc \
  --disable-debug --disable-runtime-cpudetect --disable-autodetect \
  --disable-pthreads --disable-w32threads --disable-os2threads \
  --nm=emnm --ar=emar --ranlib=emranlib --cc=emcc --cxx=em++ --objcc=emcc --dep-cc=emcc \
  --extra-cflags="$CFLAGS" --extra-cxxflags="$CXXFLAGS" \
  "${FFMPEG_COMPONENTS[@]}"
emmake make -j"$JOBS"

# 3. Link the ffmpeg CLI + ffmpeg.wasm bindings into ffmpeg-core.{js,wasm}.
#    Mirrors upstream build/ffmpeg-wasm.sh, minus the libraries we disabled
#    (avdevice, postproc, swscale) and the codec libraries we don't use.
cp -r "$FFWASM_SRC/src/fftools" "$FFWASM_SRC/src/bind" "$FFMPEG_SRC/"
link() {
  emcc \
    -I. -I./fftools -I"$PREFIX/include" -L"$PREFIX/lib" \
    -Llibavcodec -Llibavfilter -Llibavformat -Llibavutil -Llibswresample \
    -lavfilter -lavformat -lavcodec -lswresample -lavutil -lmp3lame \
    -Wno-deprecated-declarations $LDFLAGS \
    -sWASM_BIGINT -sMODULARIZE \
    -sINITIAL_MEMORY=32MB -sALLOW_MEMORY_GROWTH \
    -sEXPORT_NAME=createFFmpegCore \
    -sEXPORTED_FUNCTIONS="$(node bind/ffmpeg/export.js)" \
    -sEXPORTED_RUNTIME_METHODS="$(node bind/ffmpeg/export-runtime.js)" \
    -lworkerfs.js \
    --pre-js bind/ffmpeg/bind.js \
    fftools/cmdutils.c fftools/ffmpeg.c fftools/ffmpeg_filter.c fftools/ffmpeg_hw.c \
    fftools/ffmpeg_mux.c fftools/ffmpeg_opt.c fftools/opt_common.c \
    "$@"
}
# Only the ES module build: that is what @ffmpeg/ffmpeg loads in the app.
mkdir -p "$OUT_DIR/esm"
link -sEXPORT_ES6 -o "$OUT_DIR/esm/ffmpeg-core.js"

# 4. Record what was built.
cd "$OUT_DIR"
{
  echo "ffmpeg   $(git -C "$FFMPEG_SRC" rev-parse HEAD) (n5.1.4)"
  echo "lame     $(git -C "$LAME_SRC" rev-parse HEAD)"
  echo "ffmpeg.wasm $(git -C "$FFWASM_SRC" rev-parse HEAD) (v0.12.10 = @ffmpeg/core 0.12.6)"
  echo "emscripten $(emcc --version | head -1)"
  echo "license  LGPL-2.1-or-later (no --enable-gpl)"
} > BUILD_INFO
sha256 esm/* > SHA256SUMS
cat BUILD_INFO SHA256SUMS
ls -l esm
