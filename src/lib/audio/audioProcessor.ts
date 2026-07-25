import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';

let ffmpegInstance: FFmpeg | null = null;
let rnnoiseInstance: any = null;

/**
 * Initializes and returns the FFmpeg singleton instance.
 * Uses unpkg CDN to load the FFmpeg WebAssembly binaries.
 */
export async function initFFmpeg(onLog?: (message: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance) {
    return ffmpegInstance;
  }

  const ffmpeg = new FFmpeg();

  ffmpeg.on('log', ({ message }) => {
    if (onLog) onLog(`[FFmpeg] ${message}`);
    console.log(`[FFmpeg] ${message}`);
  });

  ffmpeg.on('progress', ({ progress }) => {
    if (onLog) onLog(`[FFmpeg Progress] ${Math.round(progress * 100)}%`);
    console.log(`[FFmpeg Progress] ${progress}`);
  });

  const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
  
  await ffmpeg.load({
    coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/octet-stream'),
  });

  ffmpegInstance = ffmpeg;
  return ffmpeg;
}

/**
 * Initializes and returns the RNNoise processor.
 * Performs dynamic imports to prevent Server-Side Rendering (SSR) issues in Next.js.
 */
export async function initRnnoise(): Promise<any> {
  if (rnnoiseInstance) {
    return rnnoiseInstance;
  }

  if (typeof window === 'undefined') {
    throw new Error('RNNoise can only be initialized in the browser.');
  }

  // Dynamically import to ensure modules are only loaded in the client browser
  const { default: createRNNWasmModuleSync } = await import(
    // @ts-ignore
    '@timephy/rnnoise-wasm/dist/generated/rnnoise-sync'
  );
  const { default: RnnoiseProcessor } = await import(
    // @ts-ignore
    '@timephy/rnnoise-wasm/dist/RnnoiseProcessor'
  );

  // createRNNWasmModuleSync loads and compiles the WASM binary synchronously
  // using an inlined Base64 string.
  const wasmModule = createRNNWasmModuleSync();
  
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
    console.log('[RNNoise] Destroying RNNoise WASM processor and releasing memory buffers...');
    rnnoiseInstance.destroy();
    rnnoiseInstance = null;
  }
}

/**
 * Runs the full end-to-end audio processing pipeline:
 * 1. Initializes FFmpeg.wasm and RNNoise WASM engines.
 * 2. Extracts mono PCM audio from video at the rate required by RNNoise.
 * 3. Decodes the extracted audio via Web Audio API.
 * 4. Runs RNNoise frame-by-frame (with WebAssembly memory recycling).
 * 5. Re-encodes the clean PCM frames to WAV.
 * 6. Converts the WAV to MP3 format using FFmpeg.wasm.
 * 7. Returns a local play-back Blob URL.
 */
export async function processVideoPipeline(
  videoFile: File,
  onStatus: (message: string) => void
): Promise<{ mp3Url: string; duration: number }> {
  let audioCtx: AudioContext | null = null;
  
  const inputFileName = 'input.mp4';
  const extWavName = 'extracted.wav';
  const cleanWavName = 'cleaned.wav';
  const outputMp3Name = 'output.mp3';

  try {
    onStatus('Initializing FFmpeg.wasm engine...');
    const ffmpeg = await initFFmpeg(onStatus);

    onStatus('Initializing RNNoise WASM suppressor...');
    const rnnoise = await initRnnoise();
    const expectedSampleRate = rnnoise.getRequiredPCMFrequency(); // Typically 44100Hz for this build

    onStatus('Reading video file buffer...');
    const fileData = new Uint8Array(await videoFile.arrayBuffer());

    onStatus('Writing video file to virtual filesystem...');
    await ffmpeg.writeFile(inputFileName, fileData);

    onStatus(`Extracting audio stream (mono PCM, ${expectedSampleRate}Hz)...`);
    // -vn: omit video
    // -acodec pcm_s16le: 16-bit little-endian PCM
    // -ar: sets sample rate to match RNNoise requirement
    // -ac 1: mono channel
    await ffmpeg.exec([
      '-i', inputFileName,
      '-vn',
      '-acodec', 'pcm_s16le',
      '-ar', expectedSampleRate.toString(),
      '-ac', '1',
      extWavName
    ]);

    onStatus('Reading extracted WAV from virtual filesystem...');
    const extractedWavData = (await ffmpeg.readFile(extWavName)) as Uint8Array;

    onStatus('Decoding audio track using Web Audio API...');
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    
    // decodeAudioData consumes the buffer, slice it to keep the original safe
    const decodedBuffer = await audioCtx.decodeAudioData(extractedWavData.buffer.slice(0));
    const channelData = decodedBuffer.getChannelData(0);
    const duration = decodedBuffer.duration;

    onStatus(`Denoising ${Math.round(duration)}s of audio via RNNoise WASM...`);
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

      // rnnoise processAudioFrame works in-place on the WASM memory buffer,
      // modifying the Float32Array values directly.
      rnnoise.processAudioFrame(paddedChunk, true);

      // Copy back the denoised output
      cleanedSamples.set(paddedChunk.subarray(0, chunk.length), i);

      // Throttled logging to prevent UI stutter
      if (Date.now() - lastProgressTime > 800) {
        const percent = Math.round((i / channelData.length) * 100);
        onStatus(`Denoising progress: ${percent}%`);
        lastProgressTime = Date.now();
      }
    }
    onStatus('Denoising process complete.');

    onStatus('Encoding cleaned PCM buffer to WAV file structure...');
    const cleanWavBuffer = encodeWav(cleanedSamples, expectedSampleRate);

    onStatus('Writing cleaned WAV to virtual filesystem...');
    await ffmpeg.writeFile(cleanWavName, new Uint8Array(cleanWavBuffer));

    onStatus('Encoding cleaned audio to MP3 using FFmpeg (128kbps)...');
    await ffmpeg.exec([
      '-i', cleanWavName,
      '-codec:a', 'libmp3lame',
      '-b:a', '128k',
      outputMp3Name
    ]);

    onStatus('Reading final MP3 track...');
    const mp3Data = (await ffmpeg.readFile(outputMp3Name)) as Uint8Array;
    
    onStatus('Creating playback URL...');
    const mp3Blob = new Blob([mp3Data], { type: 'audio/mp3' });
    const mp3Url = URL.createObjectURL(mp3Blob);

    // Clean up temporary files on virtual FS to free browser/WASM memory
    onStatus('Cleaning up virtual files...');
    try {
      await ffmpeg.deleteFile(inputFileName);
      await ffmpeg.deleteFile(extWavName);
      await ffmpeg.deleteFile(cleanWavName);
      await ffmpeg.deleteFile(outputMp3Name);
    } catch (e) {
      console.warn('Virtual FS file cleanup warning:', e);
    }

    onStatus('Processing finished successfully.');
    return { mp3Url, duration };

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
