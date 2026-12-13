/// <reference lib="webworker" />
/**
 * Runs RNNoise off the main thread so the page stays responsive.
 *
 * In:  { samples: Float32Array }   (mono PCM at RNNOISE_SAMPLE_RATE, transferred)
 * Out: { type: 'progress', percent }  ...then
 *      { type: 'done', samples }       (denoised in place, transferred back)
 *   or { type: 'error', message }
 */
import createRNNWasmModuleSync from './rnnoise/rnnoise-sync';
import RnnoiseProcessor, { IRnnoiseModule } from './rnnoise/RnnoiseProcessor';
import { denoiseInPlace } from './denoise';

// Note: we deliberately never call processor.destroy(). After long inputs the
// upstream RNNoise WASM build's free() crashes ("memory access out of
// bounds"); the denoised audio itself is unaffected. The main thread
// terminates this worker after every run, which releases all of its memory.
self.onmessage = (event: MessageEvent<{ samples: Float32Array }>) => {
  const { samples } = event.data;

  try {
    const processor = new RnnoiseProcessor(createRNNWasmModuleSync() as IRnnoiseModule);
    denoiseInPlace(processor, samples, (percent) => {
      self.postMessage({ type: 'progress', percent });
    });
    self.postMessage({ type: 'done', samples }, [samples.buffer]);
  } catch (err) {
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
