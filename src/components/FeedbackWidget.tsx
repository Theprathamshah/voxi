import { useState } from 'react';
import { AlertCircle, CheckCircle, MessageSquare, RefreshCw, X } from 'lucide-react';
import { authFetch } from '@/lib/auth/client';

type FeedbackType = 'bug' | 'idea' | 'other';

/**
 * Floating feedback button and popup form.
 * Give it a `key` per user so the email field resets when the user changes.
 */
export function FeedbackWidget({ defaultEmail }: { defaultEmail: string }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<FeedbackType>('bug');
  const [email, setEmail] = useState(defaultEmail);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetStatus = () => {
    setSuccess(false);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    resetStatus();

    try {
      const res = await authFetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, type, message }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit feedback');

      setSuccess(true);
      setMessage('');
      setTimeout(() => {
        setOpen(false);
        setSuccess(false);
      }, 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-3">
      {open && (
        <div className="w-80 bg-zinc-900/95 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl p-5 backdrop-blur-md flex flex-col gap-4 animate-in slide-in-from-bottom-5 duration-250 bg-gradient-to-b from-zinc-900 to-zinc-950">
          <div className="flex items-center justify-between border-b border-zinc-850 pb-2">
            <h4 className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
              Send Feedback
            </h4>
            <button
              onClick={() => {
                setOpen(false);
                resetStatus();
              }}
              className="text-zinc-500 hover:text-zinc-350 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {success ? (
            <div className="py-6 text-center flex flex-col items-center justify-center gap-2">
              <CheckCircle className="w-10 h-10 text-emerald-400 animate-bounce" />
              <p className="text-xs font-bold text-zinc-200">Thank you for your feedback!</p>
              <p className="text-[10px] text-zinc-500">We appreciate your support.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              {error && (
                <div className="p-2 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-[10px] flex items-start gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Type Selection */}
              <div className="flex flex-col gap-1">
                <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">Feedback Type</label>
                <div className="grid grid-cols-3 gap-1.5 mt-1">
                  {(['bug', 'idea', 'other'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      className={`py-1 rounded-lg border text-[10px] font-bold transition capitalize ${
                        type === t
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-400'
                          : 'border-zinc-800 hover:border-zinc-700 text-zinc-400'
                      }`}
                    >
                      {t === 'bug' ? '🐛 Bug' : t === 'idea' ? '💡 Idea' : '💬 Other'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Email */}
              <div className="flex flex-col gap-1">
                <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl py-2 px-3 text-xs text-zinc-200 mt-1 focus:border-emerald-500 focus:outline-none transition"
                />
              </div>

              {/* Message */}
              <div className="flex flex-col gap-1">
                <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">Message</label>
                <textarea
                  required
                  rows={3}
                  maxLength={2000}
                  placeholder={type === 'bug' ? 'What broke? Describe the error...' : 'Your suggestions or thoughts...'}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl py-2 px-3 text-xs text-zinc-200 mt-1 focus:border-emerald-500 focus:outline-none transition resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-emerald-500 to-teal-400 text-zinc-950 font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 hover:opacity-95 transition active:scale-[0.98] mt-1"
              >
                {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <>Send Message</>}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Floating Button */}
      <button
        onClick={() => {
          setOpen(!open);
          resetStatus();
        }}
        className={`flex items-center gap-2 px-4 py-3 rounded-full font-bold text-xs shadow-xl transition-all duration-300 active:scale-[0.95] group hover:-translate-y-0.5 border ${
          open
            ? 'bg-zinc-800 border-zinc-700 text-zinc-200'
            : 'bg-zinc-900 hover:bg-zinc-850 border-zinc-800/80 text-emerald-400 hover:text-emerald-300'
        }`}
      >
        <MessageSquare className="w-4 h-4 group-hover:scale-110 transition duration-200" />
        <span>Feedback</span>
      </button>
    </div>
  );
}
