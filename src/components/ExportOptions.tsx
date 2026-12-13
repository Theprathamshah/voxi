import { Lock, Settings, Sparkles } from 'lucide-react';
import type { Pipeline } from '@/hooks/usePipeline';

interface ExportOptionsProps {
  pipeline: Pipeline;
  isPro: boolean;
  onLockedClick: () => void;
}

const BITRATES = ['128k', '192k', '320k', 'wav'] as const;
const ENGINES = [
  { id: 'rnnoise', label: 'Standard' },
  { id: 'deepfilter', label: 'HD' },
] as const;

export function ExportOptions({ pipeline, isPro, onLockedClick }: ExportOptionsProps) {
  const { processing, outputFormat, setOutputFormat, denoise, setDenoise, engine, setEngine, bitrate, setBitrate } = pipeline;

  return (
    <section className="bg-zinc-900/40 backdrop-blur-xl border border-zinc-800/80 rounded-2xl p-6 shadow-xl flex flex-col gap-4">
      <h2 className="text-sm font-bold tracking-tight text-zinc-200 flex items-center gap-2 border-b border-zinc-800/60 pb-3">
        <Settings className="w-4 h-4 text-emerald-400" />
        Extraction Options
      </h2>

      <div className="flex flex-col gap-5">

        {/* Output Format */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-zinc-400 font-medium">Export Format</span>
          <div className="flex items-center gap-2 mt-1">
            <button
              onClick={() => setOutputFormat('audio')}
              disabled={processing}
              className={`flex-1 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                outputFormat === 'audio'
                  ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400'
                  : 'border-zinc-800 text-zinc-500 hover:border-zinc-700 hover:text-zinc-400'
              }`}
            >
              Audio (MP3/WAV)
            </button>
            <button
              onClick={() => (isPro ? setOutputFormat('video') : onLockedClick())}
              disabled={processing}
              className={`flex-1 py-2 rounded-xl border text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                outputFormat === 'video'
                  ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400'
                  : 'border-zinc-800 text-zinc-500 hover:border-zinc-700 hover:text-zinc-400'
              }`}
            >
              <span>Ready-to-Post Video (MP4)</span>
              {!isPro && <Lock className="w-3 h-3 text-amber-500 flex-shrink-0" />}
            </button>
          </div>
          <p className="text-[10px] text-zinc-500 leading-normal mt-0.5">
            {outputFormat === 'video'
              ? 'Export the MP4 video with background noise completely removed. (Premium feature)'
              : 'Export the clean, isolated audio track.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 border-t border-zinc-800/40">
          {/* Denoise toggle */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-zinc-400 font-medium">Audio Enhancement</span>
            <div className="flex items-center gap-3 mt-1.5">
              <button
                onClick={() => setDenoise(true)}
                disabled={processing}
                className={`flex-1 py-2 px-3 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                  denoise
                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400'
                    : 'border-zinc-800 text-zinc-500 hover:border-zinc-700 hover:text-zinc-400'
                }`}
              >
                Clean Voice (AI)
              </button>
              <button
                onClick={() => setDenoise(false)}
                disabled={processing}
                className={`flex-1 py-2 px-3 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                  !denoise
                    ? 'bg-zinc-850 border-zinc-700 text-zinc-300'
                    : 'border-zinc-800 text-zinc-500 hover:border-zinc-700 hover:text-zinc-400'
                }`}
              >
                Original Audio
              </button>
            </div>
            {denoise && (
              <div className="flex items-center gap-2 mt-1" role="radiogroup" aria-label="Noise removal model">
                {ENGINES.map(({ id, label }) => (
                  <button
                    key={id}
                    role="radio"
                    aria-checked={engine === id}
                    onClick={() => setEngine(id)}
                    disabled={processing}
                    className={`flex-1 py-1.5 rounded-lg border text-[10px] font-semibold transition cursor-pointer ${
                      engine === id
                        ? 'bg-emerald-500/10 border-emerald-500/70 text-emerald-400'
                        : 'border-zinc-800 text-zinc-500 hover:border-zinc-700 hover:text-zinc-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <p className="text-[10px] text-zinc-500 leading-normal mt-1">
              {!denoise
                ? 'Keeps the original audio untouched.'
                : engine === 'deepfilter'
                  ? 'Deeper AI cleanup for fans, AC, hiss, music and crowds. One-time 17 MB download.'
                  : 'Fast cleanup. Best for clicks, mains hum and low rumble.'}
            </p>
          </div>

          {/* Bitrate / Output Quality Selector */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-zinc-400 font-medium">Output Quality</span>
            {outputFormat === 'video' ? (
              <div className="bg-zinc-950/40 border border-zinc-850 p-2.5 rounded-xl text-[10px] text-zinc-500 leading-normal mt-1.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                Automatic high-quality AAC audio encoding for MP4 video container.
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2 mt-1.5">
                  {BITRATES.map((rate) => {
                    const isLocked = !isPro && rate !== '128k';
                    return (
                      <button
                        key={rate}
                        onClick={() => (isLocked ? onLockedClick() : setBitrate(rate))}
                        disabled={processing}
                        className={`flex-1 py-2 rounded-xl border text-[10px] font-semibold transition flex items-center justify-center gap-0.5 cursor-pointer ${
                          bitrate === rate
                            ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400'
                            : 'border-zinc-800 text-zinc-500 hover:border-zinc-700 hover:text-zinc-400'
                        }`}
                      >
                        <span>{rate === 'wav' ? 'WAV' : rate.replace('k', 'K')}</span>
                        {isLocked && <Lock className="w-2.5 h-2.5 text-amber-500 flex-shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-zinc-500 leading-normal mt-1">
                  {bitrate === 'wav'
                    ? 'Lossless uncompressed WAV format. (Premium feature)'
                    : 'MP3 compression format. Higher settings produce clearer outputs.'}
                </p>
              </>
            )}
          </div>
        </div>

      </div>
    </section>
  );
}
