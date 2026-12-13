/** Noise-removal model: RNNoise (fast, small) or DeepFilterNet3 (HD). */
export type DenoiseEngine = 'rnnoise' | 'deepfilter';

/** Sample rate both models run at (480-sample frames = 10 ms). */
export const RNNOISE_SAMPLE_RATE = 48000;

/**
 * RNNoise output lags its input by 960 samples (20 ms: one frame of buffering
 * plus one frame of lookahead). Measured by cross-correlation in Node and in
 * the browser pipeline.
 */
export const RNNOISE_DELAY_SAMPLES = 960;

interface FrameProcessor {
  getSampleLength(): number;
  processAudioFrame(frame: Float32Array, shouldDenoise?: boolean): number;
}

interface DeepFilterLike {
  frameLength: number;
  processFrame(input: Float32Array): Float32Array;
}

/**
 * Feeds mono PCM through a streaming model frame by frame, in place, and
 * removes the model's algorithmic delay so output sample i lines up with input
 * sample i (keeps audio in sync when muxed back into video).
 *
 * In-place is safe: frame i is copied out before anything is written, and
 * writes (at index - delay) never reach samples that are still unread.
 * Kept free of worker/DOM APIs so it can be unit-tested in Node.
 */
export function processFramesInPlace(
  frameLength: number,
  processFrame: (frame: Float32Array) => Float32Array,
  samples: Float32Array,
  delay: number,
  onProgress?: (percent: number) => void
): void {
  const total = samples.length;
  const frame = new Float32Array(frameLength);
  let lastPercent = -1;

  // Run `delay` extra samples of silence through to flush out the tail.
  for (let i = 0; i < total + delay; i += frameLength) {
    frame.fill(0);
    if (i < total) frame.set(samples.subarray(i, Math.min(i + frameLength, total)));

    const out = processFrame(frame);

    for (let k = 0; k < frameLength; k++) {
      const target = i + k - delay;
      if (target >= 0 && target < total) samples[target] = out[k];
    }

    const percent = Math.min(100, Math.floor((i / (total + delay)) * 100));
    if (onProgress && percent !== lastPercent) {
      lastPercent = percent;
      onProgress(percent);
    }
  }
  onProgress?.(100);
}

/** Denoises mono 48 kHz PCM in place with RNNoise, delay-compensated. */
export function denoiseInPlace(
  processor: FrameProcessor,
  samples: Float32Array,
  onProgress?: (percent: number) => void
): void {
  processFramesInPlace(
    processor.getSampleLength(),
    (frame) => {
      processor.processAudioFrame(frame, true); // denoises `frame` in place
      return frame;
    },
    samples,
    RNNOISE_DELAY_SAMPLES,
    onProgress
  );
}

/** Denoises mono 48 kHz PCM in place with DeepFilterNet, delay-compensated. */
export function deepFilterInPlace(
  df: DeepFilterLike,
  samples: Float32Array,
  delay: number,
  onProgress?: (percent: number) => void
): void {
  processFramesInPlace(df.frameLength, (frame) => df.processFrame(frame), samples, delay, onProgress);
}
