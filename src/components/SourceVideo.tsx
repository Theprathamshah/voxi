import { useRef } from 'react';
import { Trash2 } from 'lucide-react';
import type { Pipeline } from '@/hooks/usePipeline';
import { Dropzone } from './Dropzone';
import { Trimmer } from './Trimmer';

interface SourceVideoProps {
  pipeline: Pipeline;
  isPro: boolean;
  onFileSelected: (file: File) => void;
  onClear: () => void;
}

export function SourceVideo({ pipeline, isPro, onFileSelected, onClear }: SourceVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { file, videoUrl, processing } = pipeline;

  return (
    <section className="bg-zinc-900/40 backdrop-blur-xl border border-zinc-800/80 rounded-2xl p-6 shadow-xl flex flex-col gap-5">
      <div className="flex items-center justify-between border-b border-zinc-800/60 pb-3">
        <h2 className="text-sm font-bold tracking-tight text-zinc-200 flex items-center gap-2">
          <span className="flex items-center justify-center w-5 h-5 rounded-lg bg-emerald-500/10 text-emerald-400 text-xs font-bold">
            1
          </span>
          Source Video
        </h2>
        {file && (
          <button
            onClick={onClear}
            className="text-xs text-zinc-400 hover:text-red-400 flex items-center gap-1.5 transition px-2 py-1 rounded-md hover:bg-zinc-800/50"
            disabled={processing}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear File
          </button>
        )}
      </div>

      {!file ? (
        <Dropzone disabled={processing} onFileSelected={onFileSelected} />
      ) : (
        <div className="flex flex-col gap-4">
          {videoUrl && (
            <div className="aspect-video w-full rounded-xl overflow-hidden border border-zinc-850 shadow-inner bg-zinc-950 relative">
              <video
                ref={videoRef}
                src={videoUrl}
                controls
                className="w-full h-full object-contain"
              />
            </div>
          )}

          <Trimmer
            duration={pipeline.videoDuration}
            startTime={pipeline.startTime}
            endTime={pipeline.endTime}
            disabled={processing}
            isPro={isPro}
            onStartChange={pipeline.changeStart}
            onEndChange={pipeline.changeEnd}
            onSeek={(time) => {
              if (videoRef.current) videoRef.current.currentTime = time;
            }}
          />
        </div>
      )}
    </section>
  );
}
