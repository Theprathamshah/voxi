/** Sample rate RNNoise is trained for (480-sample frames = 10 ms). */
export const RNNOISE_SAMPLE_RATE = 48000;

interface FrameProcessor {
  getSampleLength(): number;
  processAudioFrame(frame: Float32Array, shouldDenoise?: boolean): number;
}

/**
 * Denoises mono 48 kHz PCM in place, one RNNoise frame at a time.
 * Kept free of worker/DOM APIs so it can be unit-tested in Node.
 */
export function denoiseInPlace(
  processor: FrameProcessor,
  samples: Float32Array,
  onProgress?: (percent: number) => void
): void {
  const frameLength = processor.getSampleLength();
  const padded = new Float32Array(frameLength);
  let lastPercent = -1;

  for (let i = 0; i < samples.length; i += frameLength) {
    const frame = samples.subarray(i, i + frameLength);

    if (frame.length === frameLength) {
      processor.processAudioFrame(frame, true); // writes back into `samples`
    } else {
      // Final partial frame: pad with silence, then copy the valid part back.
      padded.fill(0);
      padded.set(frame);
      processor.processAudioFrame(padded, true);
      frame.set(padded.subarray(0, frame.length));
    }

    const percent = Math.floor((i / samples.length) * 100);
    if (onProgress && percent !== lastPercent) {
      lastPercent = percent;
      onProgress(percent);
    }
  }
  onProgress?.(100);
}
