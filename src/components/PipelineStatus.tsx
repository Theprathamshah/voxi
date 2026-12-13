import type { Bitrate, OutputFormat, PipelineStep } from '@/hooks/usePipeline';

interface PipelineStatusProps {
  currentStep: PipelineStep;
  statusText: string;
  outputFormat: OutputFormat;
  bitrate: Bitrate;
}

const STEP_ORDER: PipelineStep[] = ['ffmpeg_init', 'extracting', 'denoising', 'encoding'];

export function PipelineStatus({ currentStep, statusText, outputFormat, bitrate }: PipelineStatusProps) {
  const steps = [
    { key: 'ffmpeg_init', label: '1. Load Audio Processor', desc: 'Prepares local processor' },
    { key: 'extracting', label: '2. Extract Selected Segment', desc: 'Isolates target media slice' },
    { key: 'denoising', label: '3. Apply AI Audio Filters', desc: 'Removes background ambient noise' },
    {
      key: 'encoding',
      label: outputFormat === 'video'
        ? '4. Mux Cleaned Audio to Video'
        : bitrate === 'wav'
          ? '4. Compile Lossless WAV'
          : '4. Compile MP3 Format',
      desc: outputFormat === 'video'
        ? 'Combines isolated audio back with video track'
        : bitrate === 'wav'
          ? 'Finalizes and saves uncompressed audio file'
          : 'Finalizes and compresses audio file',
    },
  ];
  const activeIndex = STEP_ORDER.indexOf(currentStep);

  return (
    <div className="flex flex-col gap-3 mt-2 bg-zinc-950/40 border border-zinc-850 p-4 rounded-xl">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase">Status Tracker</span>
        <span className="text-[10px] text-amber-400 font-medium truncate max-w-[150px]">{statusText}</span>
      </div>
      <div className="flex flex-col gap-3">
        {steps.map((step, idx) => {
          const isDone = currentStep === 'done' || (activeIndex >= 0 && idx < activeIndex);
          const isActive = currentStep === step.key;
          const isFailed = currentStep === 'error';

          return (
            <div key={step.key} className="flex items-start gap-3">
              <div className="flex flex-col items-center">
                <div className={`w-4 h-4 rounded-full flex items-center justify-center border text-[9px] font-bold ${
                  isDone
                    ? 'bg-emerald-500 border-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/20'
                    : isActive
                      ? 'bg-amber-500/20 border-amber-400 text-amber-400 animate-pulse'
                      : isFailed && currentStep === step.key
                        ? 'bg-red-500/20 border-red-500 text-red-400'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                }`}>
                  {isDone ? '✓' : idx + 1}
                </div>
                {idx < 3 && <div className={`w-[1px] h-3.5 mt-1 ${isDone ? 'bg-emerald-500' : 'bg-zinc-800'}`} />}
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-xs font-bold leading-none ${isDone ? 'text-zinc-300' : isActive ? 'text-amber-400' : 'text-zinc-500'}`}>
                  {step.label}
                </p>
                <p className="text-[10px] text-zinc-500 leading-normal mt-0.5">{step.desc}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
