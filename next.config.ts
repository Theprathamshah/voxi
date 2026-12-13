import type { NextConfig } from "next";

// No COOP/COEP headers: the single-threaded ffmpeg.wasm core and RNNoise do
// not use SharedArrayBuffer, so cross-origin isolation is not required.
// (If you switch to @ffmpeg/core-mt, add them back.)
const nextConfig: NextConfig = {
  reactCompiler: true,
};

export default nextConfig;
