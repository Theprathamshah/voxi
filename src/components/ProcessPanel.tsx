import { Lock, Play, RefreshCw } from 'lucide-react';
import type { Pipeline } from '@/hooks/usePipeline';
import { FREE_MAX_SECONDS } from '@/lib/plans';
import { PipelineStatus } from './PipelineStatus';

interface ProcessPanelProps {
  pipeline: Pipeline;
  isPro: boolean;
  onStart: () => void;
}

export function ProcessPanel({ pipeline, isPro, onStart }: ProcessPanelProps) {
  const { file, processing, outputFormat, bitrate, startTime, endTime } = pipeline;

  return (
    <section className="bg-zinc-900/40 backdrop-blur-xl border border-zinc-800/80 rounded-2xl p-6 shadow-xl flex flex-col gap-5 justify-between">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-bold tracking-tight text-zinc-200">
          {outputFormat === 'video' ? 'Process Video' : 'Process Audio'}
        </h2>
        <p className="text-xs text-zinc-500">
          {outputFormat === 'video' ? 'Run transcode and video muxing instantly' : 'Run transcode and audio cleanup instantly'}
        </p>
      </div>

      <button
        onClick={onStart}
        disabled={processing || !file}
        className={`w-full py-4 px-6 rounded-2xl font-bold flex items-center justify-center gap-3 transition shadow-lg relative overflow-hidden ${
          !file
            ? 'bg-zinc-800/40 border border-zinc-800/60 text-zinc-500 cursor-not-allowed'
            : processing
              ? 'bg-amber-500/10 border border-amber-500/40 text-amber-400'
              : 'bg-gradient-to-r from-emerald-500 to-teal-400 text-zinc-950 hover:opacity-95 shadow-emerald-500/10 cursor-pointer active:scale-[0.98]'
        }`}
      >
        {processing ? (
          <>
            <RefreshCw className="w-5 h-5 animate-spin" />
            Isolating Voice...
          </>
        ) : (
          <>
            <Play className="w-5 h-5 fill-current" />
            Clean & Export {outputFormat === 'video' ? 'Video' : 'Audio'}
            {file && (endTime - startTime) > FREE_MAX_SECONDS && !isPro && (
              <span className="absolute top-2 right-2 bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[9px] px-1.5 py-0.5 rounded font-bold flex items-center gap-1">
                <Lock className="w-2.5 h-2.5" /> PRO
              </span>
            )}
          </>
        )}
      </button>

      {file && (
        <PipelineStatus
          currentStep={pipeline.currentStep}
          statusText={pipeline.statusText}
          outputFormat={outputFormat}
          bitrate={bitrate}
        />
      )}
    </section>
  );
}
