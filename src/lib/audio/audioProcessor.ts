import createRNNWasmModuleSync from './rnnoise/rnnoise-sync';
import RnnoiseProcessor from './rnnoise/RnnoiseProcessor';

let ffmpegInstance: any = null;
let rnnoiseInstance: any = null;

let FFmpegClass: any = null;
let toBlobURLFn: any = null;

let workerIntercepted = false;

/**
 * Overrides the browser's global Worker constructor.
 * Since the browser Same-Origin Policy blocks loading Web Workers from a CDN URL
 * (like jsdelivr or unpkg), this interceptor wraps any cross-origin worker script
 * inside a local same-origin Blob URL worker that fetches the code via importScripts.
 */
function interceptWorker() {
  if (typeof window === 'undefined' || workerIntercepted) return;
  
  const OriginalWorker = window.Worker;
  
  window.Worker = function (scriptURL: string | URL, options?: WorkerOptions) {
    const urlStr = scriptURL.toString();
    
    // Redirect cross-origin workers to a local blob wrapper
    if (urlStr.startsWith('https://') || urlStr.startsWith('http://')) {
      try {
        const parsedUrl = new URL(urlStr);
        if (parsedUrl.origin !== window.location.origin) {
          const isModule = options?.type === 'module';
          console.log(`[Worker Interceptor] Redirecting cross-origin worker: ${urlStr} (module: ${isModule})`);
          
          const blobCode = isModule 
            ? `import ${JSON.stringify(urlStr)};`
            : `importScripts(${JSON.stringify(urlStr)});`;
            
          const blob = new Blob([blobCode], { type: 'application/javascript' });
          const blobURL = URL.createObjectURL(blob);
          return new OriginalWorker(blobURL, options);
        }
      } catch (e) {
        console.error('[Worker Interceptor] Failed to parse URL:', e);
      }
    }
    
    return new OriginalWorker(scriptURL, options);
  } as any;
  
  workerIntercepted = true;
}

/**
 * Loads the FFmpeg and util helper modules directly from CDN at runtime.
 * By using eval-based dynamic import(), we completely bypass Next.js/Turbopack
 * compile-time resolution, ensuring the bundler never traces or fails on
 * internal dynamic imports within these packages.
 */
async function loadFFmpegModules() {
  if (FFmpegClass && toBlobURLFn) return;
  
  interceptWorker();

  const fUrl = ['https:', '', 'cdn.jsdelivr.net', 'npm', '@ffmpeg', 'ffmpeg@0.12.15', '+esm'].join('/');
  const uUrl = ['https:', '', 'cdn.jsdelivr.net', 'npm', '@ffmpeg', 'util@0.12.1', '+esm'].join('/');
  
  const ffmpegMod = await eval(`import("${fUrl}")`);
  const utilMod = await eval(`import("${uUrl}")`);
  
  FFmpegClass = ffmpegMod.FFmpeg;
  toBlobURLFn = utilMod.toBlobURL;
}

/**
 * Initializes and returns the FFmpeg singleton instance.
 * Uses unpkg CDN to load the FFmpeg WebAssembly binaries.
 */
export async function initFFmpeg(onLog?: (message: string) => void): Promise<any> {
  await loadFFmpegModules();

  if (ffmpegInstance) {
    return ffmpegInstance;
  }

  const ffmpeg = new FFmpegClass();

  ffmpeg.on('log', ({ message }: any) => {
    // Only console.log for debugging, do not propagate raw shell commands to user interface
    console.log(`[Engine Log] ${message}`);
  });

  ffmpeg.on('progress', ({ progress }: any) => {
    if (onLog) onLog(`Isolating audio track... ${Math.round(progress * 100)}%`);
    console.log(`[Engine Progress] ${progress}`);
  });

  const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
  
  await ffmpeg.load({
    coreURL: await toBlobURLFn(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURLFn(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
  });

  ffmpegInstance = ffmpeg;
  return ffmpeg;
}

/**
 * Initializes and returns the RNNoise processor.
 */
export async function initRnnoise(): Promise<any> {
  if (rnnoiseInstance) {
    return rnnoiseInstance;
  }

  if (typeof window === 'undefined') {
    throw new Error('Audio processor can only be initialized in the browser.');
  }

  // createRNNWasmModuleSync loads and compiles the WASM binary synchronously
  // using an inlined Base64 string.
  const wasmModule = createRNNWasmModuleSync() as any;
  
  // Instantiate RnnoiseProcessor, which internally calls wasmModule._malloc
  // to allocate in-memory buffers for RNNoise state and PCM audio samples.
  rnnoiseInstance = new RnnoiseProcessor(wasmModule);
  
  return rnnoiseInstance;
}

/**
 * Helper function to encode raw Float32 PCM samples into a mono WAV ArrayBuffer.
 */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  // Write RIFF Header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true); // Total file length minus 8 bytes
  writeString(view, 8, 'WAVE');

  // Format Chunk
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 = PCM)
  view.setUint16(22, 1, true); // NumChannels (1 = Mono)
  view.setUint32(24, sampleRate, true); // SampleRate
  view.setUint32(28, sampleRate * 2, true); // ByteRate (SampleRate * NumChannels * BitsPerSample/8)
  view.setUint16(32, 2, true); // BlockAlign (NumChannels * BitsPerSample/8)
  view.setUint16(34, 16, true); // BitsPerSample

  // Data Chunk
  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true); // Chunk size

  // Write 16-bit PCM integer samples (clipping range from -1.0 to 1.0)
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }

  return buffer;
}

function writeString(view: DataView, offset: number, string: string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

/**
 * Destroys the current RNNoise instance to free up allocated WebAssembly memory.
 * This should be called when cleanup is needed to prevent browser memory leaks.
 */
export function destroyRnnoise() {
  if (rnnoiseInstance) {
    console.log('[Processor] Releasing core memory buffers...');
    rnnoiseInstance.destroy();
    rnnoiseInstance = null;
  }
}

export interface PipelineOptions {
  startTime: number;
  endTime: number;
  denoise: boolean;
  bitrate: '128k' | '192k' | '320k' | 'wav';
  outputFormat: 'audio' | 'video';
}

/**
 * Runs the full end-to-end media processing pipeline:
 * 1. Initializes media engines.
 * 2. Extracts mono audio from video slice [startTime, endTime].
 * 3. Decodes the extracted audio.
 * 4. Option: Runs audio cleanup filter (RNNoise).
 * 5. Re-encodes the clean frames to WAV.
 * 6. Converts the WAV to requested output format (MP3, WAV, or Muxed MP4 video).
 * 7. Returns a local play-back Blob URL.
 */
export async function processVideoPipeline(
  videoFile: File,
  options: PipelineOptions,
  onStatus: (message: string) => void
): Promise<{ url: string; duration: number }> {
  let audioCtx: AudioContext | null = null;
  
  const inputFileName = 'input.mp4';
  const extWavName = 'extracted.wav';
  const cleanWavName = 'cleaned.wav';
  const outputMp3Name = 'output.mp3';
  const finalVideoName = 'final_output.mp4';

  const { startTime, endTime, denoise, bitrate, outputFormat } = options;

  try {
    onStatus('Initializing processing engine...');
    const ffmpeg = await initFFmpeg(onStatus);

    let expectedSampleRate = 44100; // default fallback
    let rnnoise: any = null;

    if (denoise) {
      onStatus('Loading AI enhancement model...');
      rnnoise = await initRnnoise();
      expectedSampleRate = rnnoise.getRequiredPCMFrequency(); // Typically 44100Hz
    }

    onStatus('Reading video stream...');
    const fileData = new Uint8Array(await videoFile.arrayBuffer());

    onStatus('Loading video data into cache memory...');
    await ffmpeg.writeFile(inputFileName, fileData);

    onStatus(`Extracting audio segment from ${startTime}s to ${endTime}s...`);
    // -ss [start] -to [end] trims the video during audio extraction
    await ffmpeg.exec([
      '-ss', startTime.toString(),
      '-to', endTime.toString(),
      '-i', inputFileName,
      '-vn',
      '-acodec', 'pcm_s16le',
      '-ar', expectedSampleRate.toString(),
      '-ac', '1',
      extWavName
    ]);

    onStatus('Decompressing audio track...');
    const extractedWavData = (await ffmpeg.readFile(extWavName)) as Uint8Array;

    onStatus('Decoding audio buffer...');
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    
    // decodeAudioData consumes the buffer, slice it to keep the original safe
    const decodedBuffer = await audioCtx.decodeAudioData(extractedWavData.buffer.slice(0) as ArrayBuffer);
    const channelData = decodedBuffer.getChannelData(0);
    const duration = decodedBuffer.duration;

    let finalSamples = channelData;

    if (denoise && rnnoise) {
      onStatus(`Applying voice isolation filters...`);
      const sampleLength = rnnoise.getSampleLength(); // 480
      const cleanedSamples = new Float32Array(channelData.length);

      let lastProgressTime = Date.now();
      for (let i = 0; i < channelData.length; i += sampleLength) {
        const chunk = channelData.subarray(i, i + sampleLength);
        
        // Ensure we always feed exactly 480 samples to RNNoise (pad with zeros if needed)
        let paddedChunk = chunk;
        if (chunk.length < sampleLength) {
          paddedChunk = new Float32Array(sampleLength);
          paddedChunk.set(chunk);
        }

        // processAudioFrame works in-place on the WASM memory buffer
        rnnoise.processAudioFrame(paddedChunk, true);

        // Copy back the denoised output
        cleanedSamples.set(paddedChunk.subarray(0, chunk.length), i);

        // Throttled logging to prevent UI stutter
        if (Date.now() - lastProgressTime > 800) {
          const percent = Math.round((i / channelData.length) * 100);
          onStatus(`Enhancing speech clarity... ${percent}%`);
          lastProgressTime = Date.now();
        }
      }
      onStatus('Background noise suppression finished.');
      finalSamples = cleanedSamples;
    } else {
      onStatus('Voice isolation disabled. Passing unprocessed audio...');
    }

    onStatus('Rendering clean audio structure...');
    const cleanWavBuffer = encodeWav(finalSamples, expectedSampleRate);

    onStatus('Finalizing audio compile...');
    await ffmpeg.writeFile(cleanWavName, new Uint8Array(cleanWavBuffer));

    let finalUrl = '';

    if (outputFormat === 'video') {
      onStatus('Muxing clean audio with video track (stream copy)...');
      // Copy video stream, encode audio to AAC
      await ffmpeg.exec([
        '-ss', startTime.toString(),
        '-to', endTime.toString(),
        '-i', inputFileName,
        '-i', cleanWavName,
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-map', '0:v:0',
        '-map', '1:a:0',
        '-shortest',
        finalVideoName
      ]);

      onStatus('Generating output video stream...');
      const videoData = (await ffmpeg.readFile(finalVideoName)) as Uint8Array;
      const videoBlob = new Blob([videoData as any], { type: 'video/mp4' });
      finalUrl = URL.createObjectURL(videoBlob);

      try {
        await ffmpeg.deleteFile(finalVideoName);
      } catch (e) {}
    } else {
      // Audio export format
      if (bitrate === 'wav') {
        onStatus('Generating WAV output stream...');
        const wavData = (await ffmpeg.readFile(cleanWavName)) as Uint8Array;
        const wavBlob = new Blob([wavData as any], { type: 'audio/wav' });
        finalUrl = URL.createObjectURL(wavBlob);
      } else {
        onStatus(`Exporting file to MP3 (${bitrate === '128k' ? 'standard' : bitrate === '192k' ? 'high' : 'ultra'})...`);
        await ffmpeg.exec([
          '-i', cleanWavName,
          '-codec:a', 'libmp3lame',
          '-b:a', bitrate,
          outputMp3Name
        ]);

        onStatus('Generating output audio stream...');
        const mp3Data = (await ffmpeg.readFile(outputMp3Name)) as Uint8Array;
        const mp3Blob = new Blob([mp3Data as any], { type: 'audio/mp3' });
        finalUrl = URL.createObjectURL(mp3Blob);

        try {
          await ffmpeg.deleteFile(outputMp3Name);
        } catch (e) {}
      }
    }

    // Clean up temporary files on virtual FS to free browser/WASM memory
    onStatus('Clearing temporary buffers...');
    try {
      await ffmpeg.deleteFile(inputFileName);
      await ffmpeg.deleteFile(extWavName);
      await ffmpeg.deleteFile(cleanWavName);
    } catch (e) {
      console.warn('Cache clear warning:', e);
    }

    onStatus('Export completed successfully.');
    return { url: finalUrl, duration };

  } catch (error: any) {
    console.error('Processing pipeline failure:', error);
    onStatus(`Error: ${error?.message || error || 'Unknown pipeline failure'}`);
    throw error;
  } finally {
    if (audioCtx) {
      await audioCtx.close();
    }
  }
}
