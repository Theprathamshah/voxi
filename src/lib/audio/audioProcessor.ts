import type { FFmpeg } from '@ffmpeg/ffmpeg';
import { RNNOISE_SAMPLE_RATE, DenoiseEngine } from './denoise';

export type { DenoiseEngine };

/**
 * Media pipeline, entirely in the browser.
 *
 * Memory design (a 250 MB video must not crash mobile browsers):
 * - The input File is mounted with WORKERFS: ffmpeg reads it lazily from disk,
 *   it is never copied into JS or WASM memory.
 * - Audio is extracted as raw 32-bit float PCM, so no WAV decode step and no
 *   AudioContext are needed.
 * - Noise removal runs in a Web Worker, in place, with transferred buffers
 *   (no copies between threads).
 * - Intermediate files are deleted from ffmpeg's FS as soon as they are used.
 *
 * ffmpeg.wasm is served from our own origin (/vendor/ffmpeg, copied from
 * node_modules by scripts/copy-ffmpeg.js), not from a third-party CDN.
 */

const VENDOR_BASE = '/vendor/ffmpeg';
const INPUT_DIR = '/input';

let ffmpegPromise: Promise<FFmpeg> | null = null;

async function loadFFmpeg(): Promise<FFmpeg> {
  const origin = window.location.origin;
  // Plain runtime import of a static file; the bundler must not touch it.
  const mod = await import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ `${origin}${VENDOR_BASE}/ffmpeg/index.js`
  );
  const ffmpeg: FFmpeg = new mod.FFmpeg();

  ffmpeg.on('log', ({ message }) => console.log(`[Engine Log] ${message}`));

  await ffmpeg.load({
    coreURL: `${origin}${VENDOR_BASE}/core/ffmpeg-core.js`,
    wasmURL: `${origin}${VENDOR_BASE}/core/ffmpeg-core.wasm`,
  });
  return ffmpeg;
}

/** Returns the shared FFmpeg instance, loading it once. */
export function initFFmpeg(): Promise<FFmpeg> {
  if (!ffmpegPromise) {
    ffmpegPromise = loadFFmpeg().catch((err) => {
      ffmpegPromise = null; // allow a retry after a failed load
      throw err;
    });
  }
  return ffmpegPromise;
}

async function run(ffmpeg: FFmpeg, args: string[], step: string): Promise<void> {
  const code = await ffmpeg.exec(args);
  if (code !== 0) {
    throw new Error(`${step} failed (ffmpeg exit code ${code}). The file may have no audio track or be unsupported.`);
  }
}

async function safeDelete(ffmpeg: FFmpeg, path: string) {
  try {
    await ffmpeg.deleteFile(path);
  } catch {
    // file may not exist
  }
}

/** Runs noise removal in a Web Worker; resolves with the denoised samples. */
function denoiseInWorker(
  engine: DenoiseEngine,
  samples: Float32Array,
  onPercent: (percent: number) => void,
  onStatus: (message: string) => void
): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./denoise.worker.ts', import.meta.url), { type: 'module' });

    worker.onmessage = (event) => {
      const msg = event.data;
      if (msg.type === 'progress') {
        onPercent(msg.percent);
      } else if (msg.type === 'status') {
        onStatus(msg.message);
      } else if (msg.type === 'done') {
        worker.terminate();
        resolve(msg.samples);
      } else if (msg.type === 'error') {
        worker.terminate();
        reject(new Error(`Noise removal failed: ${msg.message}`));
      }
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(`Noise removal worker failed: ${event.message || 'unknown error'}`));
    };

    const assetBase = `${window.location.origin}/vendor/deepfilternet`;
    worker.postMessage({ engine, samples, assetBase }, [samples.buffer]);
  });
}

/**
 * Kept for API compatibility with the page: RNNoise now lives in a
 * short-lived worker that is terminated after each run, so there is nothing
 * to release on the main thread.
 */
export function destroyRnnoise() {}

export interface PipelineOptions {
  startTime: number;
  endTime: number;
  denoise: boolean;
  bitrate: '128k' | '192k' | '320k' | 'wav';
  outputFormat: 'audio' | 'video';
  /** Noise-removal model: 'rnnoise' (fast) or 'deepfilter' (HD). Default rnnoise. */
  engine?: DenoiseEngine;
}

/**
 * Runs the full pipeline:
 * 1. Load ffmpeg (once) and mount the input file.
 * 2. Extract the trimmed audio as mono 48 kHz float PCM.
 * 3. Optionally remove background noise (RNNoise, in a worker).
 * 4. Encode to MP3 / WAV, or mux the clean audio back into the video.
 * Returns a Blob URL for playback/download.
 */
export async function processVideoPipeline(
  videoFile: File,
  options: PipelineOptions,
  onStatus: (message: string) => void
): Promise<{ url: string; duration: number }> {
  const { startTime, endTime, denoise, bitrate, outputFormat, engine = 'rnnoise' } = options;
  const sampleRate = RNNOISE_SAMPLE_RATE;
  const rawInputArgs = ['-f', 'f32le', '-ar', String(sampleRate), '-ac', '1'];

  const extractedRaw = 'extracted.raw';
  const cleanRaw = 'clean.raw';
  const inputPath = `${INPUT_DIR}/${videoFile.name}`;
  const trimArgs = ['-ss', String(startTime), '-to', String(endTime)];

  onStatus('Initializing processing engine...');
  const ffmpeg = await initFFmpeg();

  let mounted = false;
  let outputName = '';

  try {
    onStatus('Reading video stream...');
    await ffmpeg.createDir(INPUT_DIR).catch(() => {}); // may already exist
    await ffmpeg.mount('WORKERFS' as Parameters<FFmpeg['mount']>[0], { files: [videoFile] }, INPUT_DIR);
    mounted = true;

    onStatus(`Extracting audio segment from ${startTime}s to ${endTime}s...`);
    await run(
      ffmpeg,
      [...trimArgs, '-i', inputPath, '-vn', '-ac', '1', '-ar', String(sampleRate), '-f', 'f32le', '-acodec', 'pcm_f32le', extractedRaw],
      'Audio extraction'
    );

    const extracted = (await ffmpeg.readFile(extractedRaw)) as Uint8Array;
    await safeDelete(ffmpeg, extractedRaw);
    let samples = new Float32Array(extracted.buffer, extracted.byteOffset, extracted.byteLength / 4);
    const duration = samples.length / sampleRate;

    if (denoise) {
      onStatus('Applying voice isolation filters...');
      samples = await denoiseInWorker(
        engine,
        samples,
        (percent) => onStatus(`Enhancing speech clarity... ${percent}%`),
        onStatus
      );
      onStatus('Background noise suppression finished.');
    } else {
      onStatus('Voice isolation disabled. Passing unprocessed audio...');
    }

    onStatus('Finalizing audio compile...');
    // writeFile transfers the buffer to ffmpeg's worker (no copy kept here).
    await ffmpeg.writeFile(cleanRaw, new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength));

    let mimeType: string;
    if (outputFormat === 'video') {
      onStatus('Muxing clean audio with video track (stream copy)...');
      outputName = 'output.mp4';
      mimeType = 'video/mp4';
      await run(
        ffmpeg,
        [
          ...trimArgs, '-i', inputPath,
          ...rawInputArgs, '-i', cleanRaw,
          '-map', '0:v:0', '-map', '1:a:0',
          '-c:v', 'copy', '-c:a', 'aac',
          '-shortest', outputName,
        ],
        'Video export'
      );
    } else if (bitrate === 'wav') {
      onStatus('Generating WAV output stream...');
      outputName = 'output.wav';
      mimeType = 'audio/wav';
      await run(ffmpeg, [...rawInputArgs, '-i', cleanRaw, '-c:a', 'pcm_s16le', outputName], 'WAV export');
    } else {
      const quality = bitrate === '128k' ? 'standard' : bitrate === '192k' ? 'high' : 'ultra';
      onStatus(`Exporting file to MP3 (${quality})...`);
      outputName = 'output.mp3';
      mimeType = 'audio/mpeg';
      await run(ffmpeg, [...rawInputArgs, '-i', cleanRaw, '-c:a', 'libmp3lame', '-b:a', bitrate, outputName], 'MP3 export');
    }

    onStatus('Generating output stream...');
    const output = (await ffmpeg.readFile(outputName)) as Uint8Array;
    const url = URL.createObjectURL(new Blob([output as BlobPart], { type: mimeType }));

    onStatus('Export completed successfully.');
    return { url, duration };
  } catch (error) {
    console.error('Processing pipeline failure:', error);
    const message = error instanceof Error ? error.message : String(error);
    onStatus(`Error: ${message || 'Unknown pipeline failure'}`);
    throw error;
  } finally {
    // Free WASM memory: remove intermediates and release the input file.
    await safeDelete(ffmpeg, extractedRaw);
    await safeDelete(ffmpeg, cleanRaw);
    if (outputName) await safeDelete(ffmpeg, outputName);
    if (mounted) {
      try {
        await ffmpeg.unmount(INPUT_DIR);
      } catch {
        // ignore
      }
    }
  }
}
