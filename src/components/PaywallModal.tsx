import { AlertCircle, CheckCircle, Lock, RefreshCw, Unlock, X } from 'lucide-react';
import { FREE_MAX_SECONDS } from '@/lib/plans';

interface PaywallModalProps {
  loading: boolean;
  error: string | null;
  onUpgrade: () => void;
  onClose: () => void;
}

const BENEFITS = [
  'Unlimited video/audio file durations',
  'Ultra-high bitrate exporting (up to 320k)',
  'Priority offline local WASM processing speed',
  'Help support independent development!',
];

export function PaywallModal({ loading, error, onUpgrade, onClose }: PaywallModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl p-6 flex flex-col gap-6 animate-in zoom-in-95 duration-200 bg-gradient-to-b from-zinc-900 to-zinc-950">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-200 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex flex-col gap-2 text-center mt-2">
          <div className="mx-auto bg-emerald-500/10 p-3 rounded-full w-fit border border-emerald-500/30">
            <Lock className="w-6 h-6 text-emerald-400" />
          </div>
          <h3 className="text-lg font-black tracking-tight text-zinc-100 mt-2">
            Upgrade to Voxi PRO
          </h3>
          <p className="text-xs text-zinc-400 max-w-sm mx-auto">
            You are trying to process a video that exceeds the <span className="font-bold text-amber-400">{FREE_MAX_SECONDS} second free limit</span>. Upgrade to unlock full access.
          </p>
        </div>

        {error && (
          <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="bg-zinc-950/60 border border-zinc-850/80 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-300 border-b border-zinc-900 pb-2">
            <span>PRO PLAN BENEFITS</span>
            <span className="text-emerald-400 font-mono text-sm">$9.00 / mo</span>
          </div>
          <ul className="text-xs text-zinc-400 flex flex-col gap-2.5">
            {BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-3">
          <button
            onClick={onUpgrade}
            disabled={loading}
            className="w-full bg-gradient-to-r from-emerald-500 to-teal-400 text-zinc-950 font-bold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 hover:opacity-95 transition active:scale-[0.98]"
          >
            {loading ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <Unlock className="w-4 h-4" />
                Unlock PRO Instantly
              </>
            )}
          </button>

          <div className="bg-zinc-950/40 border border-zinc-800 rounded-lg p-3 text-[10px] text-zinc-500 text-center leading-normal">
            🔒 Safe & secure payments via Stripe checkout. For Stripe test mode, you can use credit card number <span className="font-mono text-zinc-400 font-bold select-all">4242 4242 4242 4242</span>.
          </div>
        </div>
      </div>
    </div>
  );
}
