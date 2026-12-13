import type { User } from '@supabase/supabase-js';
import { LogIn, LogOut, Moon, Sparkles, Sun } from 'lucide-react';
import type { Theme } from '@/hooks/useTheme';

interface HeaderProps {
  theme: Theme;
  onToggleTheme: () => void;
  user: User | null;
  isPro: boolean;
  /** Free exports left today, or null when unknown. */
  exportsLeft: number | null;
  onUpgradeClick: () => void;
  onSignInClick: () => void;
  onLogout: () => void;
}

export function Header({ theme, onToggleTheme, user, isPro, exportsLeft, onUpgradeClick, onSignInClick, onLogout }: HeaderProps) {
  return (
    <header className="relative z-10 border-b border-zinc-800 bg-zinc-950/60 backdrop-blur-md p-5 px-6">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-tr from-emerald-500 to-teal-400 text-zinc-950 p-2 rounded-xl shadow-lg shadow-emerald-500/20 font-black tracking-tight">
            <Sparkles className="w-5 h-5 text-zinc-950" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-black tracking-tight bg-gradient-to-r from-emerald-400 to-teal-200 bg-clip-text text-transparent">
                Voxi
              </span>
              <span className={`text-[10px] border px-2 py-0.5 rounded-full font-bold transition-all duration-300 ${
                isPro
                  ? 'bg-gradient-to-r from-emerald-500/10 to-teal-400/10 border-emerald-500/30 text-emerald-400'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
              }`}>
                {isPro ? 'PRO' : 'FREE TIER'}
              </span>
            </div>
            <p className="text-xs text-zinc-400 font-medium">Professional Background Noise Cancellation</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button
            onClick={onToggleTheme}
            className="p-2 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-850 rounded-xl transition border border-zinc-800 flex items-center justify-center cursor-pointer"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-500" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-450" />
            )}
          </button>
          {user ? (
            <div className="flex items-center gap-3">
              <div className="hidden sm:flex flex-col items-end">
                <span className="text-xs text-zinc-300 font-medium max-w-[150px] truncate">{user.email}</span>
                <span className="text-[10px] text-zinc-500 font-semibold uppercase tracking-wider">
                  Plan: <span className={isPro ? 'text-emerald-400' : 'text-zinc-400'}>{isPro ? 'Pro' : 'Free'}</span>
                  {!isPro && exportsLeft !== null && (
                    <span className="text-zinc-400 ml-1.5 font-semibold normal-case">
                      ({exportsLeft} left today)
                    </span>
                  )}
                </span>
              </div>
              {!isPro && (
                <button
                  onClick={onUpgradeClick}
                  className="bg-gradient-to-r from-emerald-500 to-teal-400 hover:opacity-95 text-zinc-950 text-xs font-bold px-3.5 py-1.5 rounded-xl transition duration-250 active:scale-[0.97]"
                >
                  Upgrade
                </button>
              )}
              <button
                onClick={onLogout}
                className="p-2 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 rounded-xl transition"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={onSignInClick}
              className="bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 text-zinc-200 text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 transition active:scale-[0.97]"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
