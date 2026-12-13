import { AlertCircle, CheckCircle, X } from 'lucide-react';

export type ToastData = { type: 'success' | 'info' | 'error'; message: string };

export function Toast({ toast, onClose }: { toast: ToastData; onClose: () => void }) {
  return (
    <div className={`fixed top-4 right-4 z-55 max-w-sm w-full p-4 rounded-xl border shadow-xl flex items-start gap-3 backdrop-blur-md animate-in slide-in-from-top-5 duration-350 ${
      toast.type === 'success'
        ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
        : toast.type === 'error'
          ? 'bg-red-950/80 border-red-500/50 text-red-300'
          : 'bg-zinc-900/90 border-zinc-800 text-zinc-300'
    }`}>
      {toast.type === 'success' ? (
        <CheckCircle className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
      ) : (
        <AlertCircle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
      )}
      <div className="flex-1">
        <p className="text-xs font-semibold leading-relaxed">{toast.message}</p>
      </div>
      <button onClick={onClose} className="text-zinc-500 hover:text-zinc-300 transition">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
