import { useEffect, useRef, useState } from 'react';
import { CheckCircle, Download, Music } from 'lucide-react';
import type { Bitrate, OutputFormat } from '@/hooks/usePipeline';

interface ResultCardProps {
  outputUrl: string;
  outputFormat: OutputFormat;
  bitrate: Bitrate;
  duration: number | null;
  onDownload: (e: React.MouseEvent) => void;
}

const WAVE_BARS = 24;

export function ResultCard({ outputUrl, outputFormat, bitrate, duration, onDownload }: ResultCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  // Random bar speeds, chosen once so they don't change on every render.
  const [barDurations] = useState(() =>
    Array.from({ length: WAVE_BARS }, () => `${(0.4 + Math.random() * 0.6).toFixed(2)}s`)
  );

  // Animate the wave while the cleaned audio plays.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onPause);
    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onPause);
    };
  }, [outputUrl, outputFormat]);

  return (
    <section className="bg-zinc-900/40 backdrop-blur-xl border border-emerald-500/20 rounded-2xl p-6 shadow-xl flex flex-col gap-5 bg-gradient-to-br from-emerald-500/5 to-zinc-900/40">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="bg-emerald-500/20 p-2 rounded-xl">
            <CheckCircle className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-tight text-zinc-100">
              {outputFormat === 'video' ? 'Cleaned Video' : 'Cleaned Audio'}
            </h2>
            <p className="text-[10px] text-zinc-500">Duration: {duration && `${Math.round(duration)} seconds`}</p>
          </div>
        </div>
        <button
          onClick={onDownload}
          className="bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition active:scale-[0.97] cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download {outputFormat === 'video' ? 'Video (MP4)' : (bitrate === 'wav' ? 'WAV' : 'MP3')}
        </button>
      </div>

      <div className="bg-zinc-950/80 border border-zinc-850 p-4 rounded-xl flex flex-col gap-4">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <div className="flex items-center gap-1.5 font-medium">
            <Music className="w-3.5 h-3.5 text-emerald-400" />
            {outputFormat === 'video' ? 'Video Output' : 'Audio Output'}
          </div>
        </div>

        {outputFormat === 'video' ? (
          <video
            src={outputUrl}
            controls
            className="w-full rounded-xl border border-zinc-850 bg-zinc-950 max-h-[300px]"
          />
        ) : (
          <>
            <audio
              ref={audioRef}
              src={outputUrl}
              controls
              className="w-full text-zinc-100 bg-zinc-900/60 rounded-xl"
            />

            {/* Animated wave */}
            <div className="flex items-center justify-center gap-1 h-8 mt-1 border-t border-zinc-900/60 pt-3">
              {barDurations.map((animationDuration, i) => (
                <div
                  key={i}
                  className={`w-1 bg-emerald-500 rounded-full transition-all ${
                    isPlaying ? 'h-full animate-bounce' : 'h-1.5'
                  }`}
                  style={{
                    animationDelay: `${(i * 0.08).toFixed(2)}s`,
                    animationDuration,
                    opacity: isPlaying ? 0.8 : 0.2,
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
