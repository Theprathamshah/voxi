"use client";

import React, { useState, useEffect } from 'react';
import { processVideoPipeline, destroyRnnoise } from '@/lib/audio/audioProcessor';
import { FileVideo, Play, CheckCircle, RefreshCw, Trash2 } from 'lucide-react';

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [processing, setProcessing] = useState<boolean>(false);
  const [status, setStatus] = useState<string>('Idle. Select a video file to begin.');
  const [logs, setLogs] = useState<string[]>([]);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);

  // Clean up WebAssembly memory allocations when the component is unmounted
  useEffect(() => {
    return () => {
      destroyRnnoise();
    };
  }, []);

  const addLog = (message: string) => {
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${message}`]);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selectedFile = e.target.files[0];
      if (selectedFile.type !== 'video/mp4' && !selectedFile.name.endsWith('.mp4')) {
        alert('Please select an MP4 video file.');
        return;
      }
      setFile(selectedFile);
      setOutputUrl(null);
      setDuration(null);
      setLogs([]);
      setStatus(`Loaded file: ${selectedFile.name} (${(selectedFile.size / 1024 / 1024).toFixed(2)} MB)`);
      addLog(`File loaded: ${selectedFile.name}`);
    }
  };

  const startPipeline = async () => {
    if (!file) return;

    setProcessing(true);
    setOutputUrl(null);
    setDuration(null);
    setLogs([]);
    addLog('Starting video-to-audio extraction and noise reduction pipeline...');

    try {
      const result = await processVideoPipeline(file, (msg) => {
        setStatus(msg);
        addLog(msg);
      });

      setOutputUrl(result.mp3Url);
      setDuration(result.duration);
      setStatus('Success! Cleaned MP3 is ready.');
      addLog(`Pipeline complete. Output MP3 duration: ${Math.round(result.duration)}s`);
    } catch (error: any) {
      setStatus(`Failed: ${error?.message || error || 'Unknown error'}`);
      addLog(`Pipeline error: ${error?.message || error || 'Unknown error'}`);
    } finally {
      setProcessing(false);
    }
  };

  const handleClear = () => {
    setFile(null);
    setOutputUrl(null);
    setDuration(null);
    setLogs([]);
    setStatus('Idle. Select a video file to begin.');
    destroyRnnoise();
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans">
      <header className="border-b border-zinc-800 p-6">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-emerald-500 text-zinc-950 p-2 rounded-lg font-bold tracking-tight">
              CM
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">ClearMic</h1>
              <p className="text-xs text-zinc-400">Zero-Cost Client-Side Audio Denoising</p>
            </div>
          </div>
          <div className="text-xs text-zinc-500 bg-zinc-900 border border-zinc-800 px-3 py-1.5 rounded">
            WebAssembly Pipeline (ffmpeg.wasm + rnnoise-wasm)
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto p-6 flex flex-col gap-6">
        {/* Upload Card */}
        <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 flex flex-col gap-4">
          <h2 className="text-lg font-medium text-zinc-200">1. Upload MP4 Video</h2>
          <div className="border-2 border-dashed border-zinc-800 hover:border-zinc-700 transition rounded-lg p-8 flex flex-col items-center justify-center gap-4 bg-zinc-950/50">
            <FileVideo className="w-12 h-12 text-zinc-500" />
            <div className="text-center">
              <label htmlFor="video-upload" className="cursor-pointer bg-zinc-800 hover:bg-zinc-700 text-zinc-200 px-4 py-2 rounded font-medium text-sm transition inline-block">
                Choose MP4 File
              </label>
              <input 
                id="video-upload" 
                type="file" 
                accept="video/mp4" 
                onChange={handleFileChange} 
                className="hidden" 
                disabled={processing}
              />
              <p className="text-xs text-zinc-500 mt-2">Maximum recommended file size: 50MB (to prevent WebAssembly memory issues)</p>
            </div>
          </div>

          {file && (
            <div className="flex items-center justify-between bg-zinc-950 p-4 border border-zinc-800 rounded-lg">
              <div className="flex items-center gap-3">
                <div className="bg-zinc-900 p-2 rounded">
                  <FileVideo className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <p className="text-sm font-medium text-zinc-300 truncate max-w-md">{file.name}</p>
                  <p className="text-xs text-zinc-500">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                </div>
              </div>
              <button 
                onClick={handleClear} 
                className="text-zinc-400 hover:text-red-400 p-2 rounded hover:bg-zinc-900 transition"
                disabled={processing}
                title="Clear selected file and free WASM memory"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </section>

        {/* Processing Actions */}
        {file && (
          <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 flex flex-col gap-4">
            <h2 className="text-lg font-medium text-zinc-200">2. Run Suppression Pipeline</h2>
            <div className="flex items-center gap-4">
              <button
                onClick={startPipeline}
                disabled={processing}
                className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 px-6 py-3 rounded-lg font-semibold transition"
              >
                {processing ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5" />
                    Clean Audio Now
                  </>
                )}
              </button>

              <div className="text-sm">
                <span className="text-zinc-400">Status: </span>
                <span className={`font-semibold ${processing ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {status}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Output Audio Card */}
        {outputUrl && (
          <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 flex flex-col gap-4">
            <h2 className="text-lg font-medium text-zinc-200 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-emerald-400" />
              3. Play Denoised Audio
            </h2>
            <div className="bg-zinc-950 p-6 border border-zinc-800 rounded-lg flex flex-col gap-4">
              <div className="flex items-center justify-between text-sm">
                <div>
                  <p className="font-semibold text-zinc-300">Cleaned Audio Output</p>
                  <p className="text-xs text-zinc-500">Format: MP3 (128kbps) {duration && `• Duration: ${Math.round(duration)}s`}</p>
                </div>
                <a
                  href={outputUrl}
                  download={`cleaned-${file?.name.replace('.mp4', '') || 'audio'}.mp3`}
                  className="bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold px-4 py-2 rounded text-xs transition"
                >
                  Download MP3
                </a>
              </div>
              <audio 
                src={outputUrl} 
                controls 
                className="w-full bg-zinc-900 text-zinc-100 rounded-lg"
              />
            </div>
          </section>
        )}

        {/* Logs Console */}
        <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 flex flex-col gap-4 flex-1">
          <h2 className="text-lg font-medium text-zinc-200">System Logs</h2>
          <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-4 font-mono text-xs text-zinc-400 h-64 overflow-y-auto flex flex-col gap-1 select-all font-semibold">
            {logs.length === 0 ? (
              <span className="text-zinc-600">No logs yet. Select a file and process it to see pipeline steps...</span>
            ) : (
              logs.map((log, idx) => (
                <div key={idx} className="whitespace-pre-wrap">
                  {log}
                </div>
              ))
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-800 p-6 text-center text-xs text-zinc-600">
        <p>© 2026 ClearMic. Running entirely inside your browser sandbox.</p>
      </footer>
    </div>
  );
}
