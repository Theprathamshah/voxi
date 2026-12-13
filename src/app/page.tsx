"use client";

import { useCallback, useEffect, useState } from 'react';
import posthog from 'posthog-js';
import { supabase } from '@/lib/supabase';
import { authFetch } from '@/lib/auth/client';
import {
  FREE_DAILY_EXPORTS,
  FREE_MAX_FILE_MB,
  FREE_MAX_SECONDS,
  MAX_FILE_MB,
  MAX_TRIM_SECONDS,
} from '@/lib/plans';
import { useTheme } from '@/hooks/useTheme';
import { useAuthUser } from '@/hooks/useAuthUser';
import { useSubscription } from '@/hooks/useSubscription';
import { usePipeline } from '@/hooks/usePipeline';
import { Header } from '@/components/Header';
import { Toast, ToastData } from '@/components/Toast';
import { SourceVideo } from '@/components/SourceVideo';
import { ExportOptions } from '@/components/ExportOptions';
import { ProcessPanel } from '@/components/ProcessPanel';
import { ResultCard } from '@/components/ResultCard';
import { AuthModal, AuthMode } from '@/components/AuthModal';
import { PaywallModal } from '@/components/PaywallModal';
import { FeedbackWidget } from '@/components/FeedbackWidget';

const fileSizeMb = (file: File) => file.size / (1024 * 1024);

export default function Home() {
  const { theme, toggleTheme } = useTheme();
  const user = useAuthUser();
  const pipeline = usePipeline();

  const [toast, setToast] = useState<ToastData | null>(null);
  const [authModal, setAuthModal] = useState<{ mode: AuthMode; message: string | null } | null>(null);
  const [showPaywall, setShowPaywall] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const showToast = useCallback((next: ToastData, hideAfterMs?: number) => {
    setToast(next);
    if (hideAfterMs) setTimeout(() => setToast(null), hideAfterMs);
  }, []);

  const handleUpgraded = useCallback(() => {
    setShowPaywall(false);
    showToast({ type: 'success', message: '🎉 Congratulations! Your account has been upgraded to PRO!' }, 5000);
  }, [showToast]);

  const { subscription, refresh: refreshSubscription, isPro } = useSubscription(user, handleUpgraded);

  // Messages after returning from checkout. Reads the URL (browser-only) once
  // after mount; the timeout keeps the state update out of the effect body.
  useEffect(() => {
    const checkout = new URLSearchParams(window.location.search).get('checkout');
    if (!checkout) return;
    window.history.replaceState({}, document.title, window.location.pathname);
    const timer = setTimeout(() => {
      if (checkout === 'success') {
        showToast({ type: 'success', message: 'Payment completed successfully! We are upgrading your account...' });
      } else if (checkout === 'cancelled') {
        showToast({ type: 'info', message: 'Checkout cancelled. No charges were made.' });
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [showToast]);

  const openAuth = (mode: AuthMode, message: string | null = null) => setAuthModal({ mode, message });

  const handleLogout = async () => {
    await supabase.auth.signOut();
    pipeline.clear();
    showToast({ type: 'info', message: 'Logged out successfully.' }, 3000);
  };

  const handleUpgrade = async () => {
    if (!user) {
      openAuth('login', 'Please log in or sign up to upgrade to PRO.');
      return;
    }

    setCheckoutLoading(true);
    setCheckoutError(null);
    try {
      // The server identifies the user from the auth token; email is only
      // used as a fallback in local mock mode.
      const res = await authFetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email }),
      });
      const data = await res.json();
      if (!data.url) throw new Error(data.error || 'Failed to initialize checkout');
      window.location.href = data.url;
    } catch (err) {
      console.error('Upgrade session error:', err);
      setCheckoutError(err instanceof Error ? err.message : 'Failed to direct to checkout.');
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handleFileSelected = (selected: File) => {
    if (selected.type !== 'video/mp4' && !selected.name.endsWith('.mp4')) {
      alert('Please select an MP4 video file.');
      return;
    }
    if (fileSizeMb(selected) > MAX_FILE_MB) {
      alert(`File size exceeds the maximum stability limit of ${MAX_FILE_MB}MB. Please upload a smaller video.`);
      return;
    }
    pipeline.loadFile(selected);
  };

  const handleClear = () => {
    posthog.capture('pipeline_cleared');
    pipeline.clear();
  };

  const startPipeline = () => {
    const { file, startTime, endTime, outputFormat } = pipeline;
    if (!file) return;
    const trimDuration = endTime - startTime;

    if (fileSizeMb(file) > MAX_FILE_MB) {
      alert(`Voxi supports files up to ${MAX_FILE_MB}MB to ensure browser stability.`);
      return;
    }
    if (trimDuration > MAX_TRIM_SECONDS) {
      alert(`Voxi supports trimmed ranges up to ${MAX_TRIM_SECONDS / 60} minutes (${MAX_TRIM_SECONDS} seconds) long.`);
      return;
    }
    // Free tier bounds (soft paywall: processing is client-side).
    if (!isPro && (trimDuration > FREE_MAX_SECONDS || fileSizeMb(file) > FREE_MAX_FILE_MB || outputFormat === 'video')) {
      setShowPaywall(true);
      return;
    }

    pipeline.run();
  };

  const triggerFileDownload = () => {
    const { outputUrl, file, outputFormat, bitrate, denoise, cleanedDuration } = pipeline;
    if (!outputUrl || !file) return;

    const ext = outputFormat === 'video' ? 'mp4' : bitrate === 'wav' ? 'wav' : 'mp3';
    const a = document.createElement('a');
    a.href = outputUrl;
    a.download = `cleaned-${file.name.replace(/\.mp4$/i, '') || 'media'}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    posthog.capture('cleaned_audio_downloaded', {
      duration_seconds: cleanedDuration ? Number(cleanedDuration.toFixed(2)) : null,
      denoise_enabled: denoise,
      bitrate,
      output_format: outputFormat,
    });
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.preventDefault();

    if (!user) {
      openAuth('signup', `Audio cleaned successfully! Create a free account to download your file and get ${FREE_DAILY_EXPORTS} free exports every day.`);
      return;
    }
    if (isPro) {
      triggerFileDownload();
      return;
    }

    // Free users: consume one of today's exports first.
    pipeline.setProcessing(true);
    try {
      const res = await authFetch('/api/usage', { method: 'POST' });
      const data = await res.json();

      if (res.ok) {
        triggerFileDownload();
        await refreshSubscription();
      } else if (data.error === 'limit_reached') {
        setShowPaywall(true);
      } else {
        alert(data.error || 'Failed to verify usage limits.');
      }
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : 'Error tracking usage.');
    } finally {
      pipeline.setProcessing(false);
    }
  };

  const exportsLeft = subscription
    ? Math.max(0, FREE_DAILY_EXPORTS - (subscription.exports_today || 0))
    : null;

  return (
    <div className="relative overflow-x-clip min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-emerald-500/20 selection:text-emerald-400">
      {/* Background gradients (clipped by overflow-x-clip above so they never widen the page) */}
      <div className="absolute top-0 left-0 w-full h-[600px] bg-gradient-to-b from-indigo-500/10 via-purple-500/5 to-transparent pointer-events-none" />
      <div className="absolute top-[20%] right-[-10%] w-[500px] h-[500px] bg-emerald-500/5 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[10%] left-[-15%] w-[600px] h-[600px] bg-indigo-500/5 rounded-full blur-[140px] pointer-events-none" />

      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <Header
        theme={theme}
        onToggleTheme={toggleTheme}
        user={user}
        isPro={isPro}
        exportsLeft={exportsLeft}
        onUpgradeClick={() => setShowPaywall(true)}
        onSignInClick={() => openAuth('login')}
        onLogout={handleLogout}
      />

      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
        {/* Left: upload, trimmer, settings */}
        <div className="md:col-span-7 flex flex-col gap-6">
          <SourceVideo pipeline={pipeline} isPro={isPro} onFileSelected={handleFileSelected} onClear={handleClear} />
          <ExportOptions pipeline={pipeline} isPro={isPro} onLockedClick={() => setShowPaywall(true)} />
        </div>

        {/* Right: run + results */}
        <div className="md:col-span-5 flex flex-col gap-6">
          <ProcessPanel pipeline={pipeline} isPro={isPro} onStart={startPipeline} />
          {pipeline.outputUrl && (
            <ResultCard
              outputUrl={pipeline.outputUrl}
              outputFormat={pipeline.outputFormat}
              bitrate={pipeline.bitrate}
              duration={pipeline.cleanedDuration}
              onDownload={handleDownload}
            />
          )}
        </div>
      </main>

      <footer className="border-t border-zinc-800 bg-zinc-950/40 backdrop-blur-sm p-6 text-center text-xs text-zinc-600 relative z-10 mt-auto">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© 2026 Voxi. Processed securely offline.</p>
        </div>
      </footer>

      {authModal && (
        <AuthModal
          initialMode={authModal.mode}
          initialMessage={authModal.message}
          onClose={() => setAuthModal(null)}
        />
      )}

      {showPaywall && (
        <PaywallModal
          loading={checkoutLoading}
          error={checkoutError}
          onUpgrade={handleUpgrade}
          onClose={() => {
            setShowPaywall(false);
            setCheckoutError(null);
          }}
        />
      )}

      <FeedbackWidget key={user?.id ?? 'anonymous'} defaultEmail={user?.email || ''} />
    </div>
  );
}
