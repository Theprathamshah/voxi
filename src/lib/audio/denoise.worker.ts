/// <reference lib="webworker" />
/**
 * Runs noise removal off the main thread so the page stays responsive.
 *
 * In:  { engine, samples, assetBase }   (mono 48 kHz PCM, transferred)
 * Out: { type: 'status', message }    (e.g. model download)
 *      { type: 'progress', percent }  ...then
 *      { type: 'done', samples }      (denoised, transferred back)
 *   or { type: 'error', message }
 */
import createRNNWasmModuleSync from './rnnoise/rnnoise-sync';
import RnnoiseProcessor, { IRnnoiseModule } from './rnnoise/RnnoiseProcessor';
import { createDeepFilter, DEEPFILTER_DELAY_SAMPLES } from './deepfilter/deepfilter';
import { denoiseInPlace, deepFilterInPlace, DenoiseEngine } from './denoise';

interface DenoiseRequest {
  engine: DenoiseEngine;
  samples: Float32Array;
  /** Absolute URL of /vendor/deepfilternet (same origin). */
  assetBase: string;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  // Normal HTTP caching applies, so the model downloads once per browser.
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url.split('/').pop()} (HTTP ${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

const progress = (percent: number) => self.postMessage({ type: 'progress', percent });

async function run({ engine, samples, assetBase }: DenoiseRequest) {
  if (engine === 'deepfilter') {
    self.postMessage({ type: 'status', message: 'Loading HD voice model (first time only)...' });
    const [wasm, model] = await Promise.all([
      fetchBytes(`${assetBase}/df_bg.wasm`),
      fetchBytes(`${assetBase}/DeepFilterNet3_onnx.tar.gz`),
    ]);
    const df = await createDeepFilter(wasm as BufferSource, model);
    deepFilterInPlace(df, samples, DEEPFILTER_DELAY_SAMPLES, progress);
  } else {
    // We deliberately never call processor.destroy(): after long inputs the
    // upstream RNNoise build's free() crashes ("memory access out of bounds");
    // the audio is unaffected. The main thread terminates this worker after
    // every run, which releases all of its memory.
    const processor = new RnnoiseProcessor(createRNNWasmModuleSync() as IRnnoiseModule);
    denoiseInPlace(processor, samples, progress);
  }
  self.postMessage({ type: 'done', samples }, [samples.buffer]);
}

self.onmessage = (event: MessageEvent<DenoiseRequest>) => {
  run(event.data).catch((err) => {
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  });
};
