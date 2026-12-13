import { Clock, Lock, Sliders } from 'lucide-react';
import { FREE_MAX_SECONDS } from '@/lib/plans';

interface TrimmerProps {
  duration: number;
  startTime: number;
  endTime: number;
  disabled: boolean;
  isPro: boolean;
  /** Return true if the value was accepted, so the video can seek to it. */
  onStartChange: (value: number) => boolean;
  onEndChange: (value: number) => boolean;
  onSeek: (time: number) => void;
}

export function Trimmer({ duration, startTime, endTime, disabled, isPro, onStartChange, onEndChange, onSeek }: TrimmerProps) {
  return (
    <div className="bg-zinc-950/60 border border-zinc-850 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between text-xs font-semibold text-zinc-400">
        <div className="flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5 text-emerald-400" />
          Select Range
        </div>
        <div className="flex items-center gap-3 font-mono">
          <div>Start: <span className="text-emerald-400 font-bold">{startTime.toFixed(1)}s</span></div>
          <div>End: <span className="text-emerald-400 font-bold">{endTime.toFixed(1)}s</span></div>
        </div>
      </div>

      {/* Dual Sliders */}
      <div className="flex flex-col gap-4 py-2">
        <div className="flex flex-col gap-1.5">
          <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">Start Position</label>
          <input
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={startTime}
            onChange={(e) => {
              const value = parseFloat(e.target.value);
              if (onStartChange(value)) onSeek(value);
            }}
            className="w-full accent-emerald-500 bg-zinc-800 rounded-lg cursor-pointer h-1.5"
            disabled={disabled}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">End Position</label>
          <input
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={endTime}
            onChange={(e) => {
              const value = parseFloat(e.target.value);
              if (onEndChange(value)) onSeek(value);
            }}
            className="w-full accent-emerald-500 bg-zinc-800 rounded-lg cursor-pointer h-1.5"
            disabled={disabled}
          />
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-zinc-500 bg-zinc-900/60 p-2.5 rounded-lg border border-zinc-850">
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-zinc-400" />
          Extraction length: <span className="text-zinc-300 font-bold">{(endTime - startTime).toFixed(1)} seconds</span>.
        </div>
        {!isPro && (
          <div className="flex items-center gap-1 text-zinc-400 font-semibold">
            <Lock className="w-3 h-3 text-amber-500" />
            Free Limit: {FREE_MAX_SECONDS}s
          </div>
        )}
      </div>
    </div>
  );
}
