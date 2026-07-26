"use client";

import React, { useState, useEffect, useRef } from 'react';
import posthog from 'posthog-js';
import { processVideoPipeline, destroyRnnoise } from '@/lib/audio/audioProcessor';
import { supabase } from '@/lib/supabase';
import { User } from '@supabase/supabase-js';
import { 
  FileVideo, 
  Play, 
  CheckCircle, 
  RefreshCw, 
  Trash2, 
  Settings, 
  Download, 
  Sliders, 
  Music, 
  Sparkles,
  Clock,
  Lock,
  Unlock,
  LogIn,
  LogOut,
  User as UserIcon,
  Mail,
  Key,
  X,
  ShieldCheck,
  AlertCircle,
  ArrowRight,
  MessageSquare,
  Sun,
  Moon
} from 'lucide-react';

type PipelineStep = 'idle' | 'ffmpeg_init' | 'extracting' | 'denoising' | 'encoding' | 'done' | 'error';
type SubscriptionData = {
  plan_type: 'free' | 'pro';
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  credits_used?: number;
  exports_today?: number;
  last_export_date?: string;
};

const FREE_LIMIT_SECONDS = 60;

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [startTime, setStartTime] = useState<number>(0);
  const [endTime, setEndTime] = useState<number>(0);
  
  // Pipeline Settings
  const [denoise, setDenoise] = useState<boolean>(true);
  const [bitrate, setBitrate] = useState<'128k' | '192k' | '320k' | 'wav'>('128k');
  const [outputFormat, setOutputFormat] = useState<'audio' | 'video'>('audio');

  // Process States
  const [processing, setProcessing] = useState<boolean>(false);
  const [currentStep, setCurrentStep] = useState<PipelineStep>('idle');
  const [statusText, setStatusText] = useState<string>('Ready');
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [cleanedDuration, setCleanedDuration] = useState<number | null>(null);
  const [isPlayingCleaned, setIsPlayingCleaned] = useState<boolean>(false);

  // Auth & Subscription States
  const [user, setUser] = useState<User | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionData | null>(null);
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [showPaywallModal, setShowPaywallModal] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authEmail, setAuthEmail] = useState<string>('');
  const [authPassword, setAuthPassword] = useState<string>('');
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  
  // Upgrade / Stripe State
  const [checkoutLoading, setCheckoutLoading] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);

  // Theme State
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  // Feedback State
  const [showFeedbackPopup, setShowFeedbackPopup] = useState<boolean>(false);
  const [feedbackType, setFeedbackType] = useState<'bug' | 'idea' | 'other'>('bug');
  const [feedbackEmail, setFeedbackEmail] = useState<string>('');
  const [feedbackMessage, setFeedbackMessage] = useState<string>('');
  const [feedbackLoading, setFeedbackLoading] = useState<boolean>(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState<boolean>(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cleanAudioRef = useRef<HTMLAudioElement | null>(null);
  const notifiedProRef = useRef<string | null>(null);

  // Load Theme Preference on Mount
  useEffect(() => {
    const savedTheme = localStorage.getItem('theme') as 'light' | 'dark' | null;
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const initialTheme = savedTheme || (systemPrefersDark ? 'dark' : 'light');
    
    setTheme(initialTheme);
    if (initialTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    localStorage.setItem('theme', nextTheme);
    if (nextTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  // Clean up memory allocations on unmount
  useEffect(() => {
    return () => {
      destroyRnnoise();
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Load Auth State
  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then((res: any) => {
      const session = res?.data?.session;
      setUser(session?.user ?? null);
    });

    // Listen for auth changes
    const authRes: any = supabase.auth.onAuthStateChange((_event: string, session: any) => {
      setUser(session?.user ?? null);
    });
    const authSubscription = authRes?.data?.subscription;

    // Check for stripe redirect query params
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('checkout') === 'success') {
        setNotification({
          type: 'success',
          message: 'Payment completed successfully! We are upgrading your account...'
        });
        // Clear params from URL
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (urlParams.get('checkout') === 'cancelled') {
        setNotification({
          type: 'info',
          message: 'Checkout cancelled. No charges were made.'
        });
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    return () => {
      authSubscription.unsubscribe();
    };
  }, []);

  // Fetch subscription info when user changes
  useEffect(() => {
    if (user) {
      setFeedbackEmail(user.email || '');
    } else {
      setFeedbackEmail('');
      setSubscription(null);
      return;
    }

    const fetchSubscription = async () => {
      try {
        const res = await fetch(`/api/usage?userId=${user.id}`);
        if (res.ok) {
          const data = await res.json();
          setSubscription({
            plan_type: data.plan,
            exports_today: data.exportsToday,
          });
          if (data.plan === 'pro') {
            setNotification(null);
            // Already pro, mark as notified so we don't flash on mount
            notifiedProRef.current = user.id;
          } else {
            notifiedProRef.current = null;
          }
        } else {
          setSubscription({ plan_type: 'free', exports_today: 0 });
          notifiedProRef.current = null;
        }
      } catch (err) {
        console.error('Fetch subscription error:', err);
        setSubscription({ plan_type: 'free', exports_today: 0 });
        notifiedProRef.current = null;
      }
    };

    fetchSubscription();

    // Listen to real-time updates on subscription table for this user
    const channel = supabase
      .channel(`subscription-updates-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'subscriptions',
          filter: `user_id=eq.${user.id}`,
        },
        (payload: any) => {
          console.log('Real-time subscription update received:', payload.new);
          const newSub = payload.new as SubscriptionData;
          setSubscription(newSub);
          
          if (newSub.plan_type === 'pro') {
            // Only flash the congratulations notification if they were not already notified
            if (notifiedProRef.current !== user.id) {
              notifiedProRef.current = user.id;
              setNotification({
                type: 'success',
                message: '🎉 Congratulations! Your account has been upgraded to PRO!'
              });
              setShowPaywallModal(false);
              // Hide notification after 5 seconds
              setTimeout(() => setNotification(null), 5000);
            }
          } else {
            // Reset if downgraded
            notifiedProRef.current = null;
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  // Auth Operations
  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);

    try {
      if (authMode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password: authPassword,
        });
        if (error) throw error;
        setShowAuthModal(false);
      } else {
        const { error, data } = await supabase.auth.signUp({
          email: authEmail,
          password: authPassword,
        });
        if (error) throw error;
        
        // Instruct user to check email or log in (depending on Supabase config, it might auto-sign in or need confirm)
        if (data.session) {
          setShowAuthModal(false);
        } else {
          setAuthMessage("Account created! Please check your email for confirmation or try signing in.");
          setAuthMode('login');
        }
      }
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setFile(null);
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
      setVideoUrl(null);
    }
    setOutputUrl(null);
    setCleanedDuration(null);
    setCurrentStep('idle');
    setStatusText('Ready');
    setNotification({
      type: 'info',
      message: 'Logged out successfully.'
    });
    setTimeout(() => setNotification(null), 3000);
  };

  const handleUpgrade = async () => {
    if (!user) {
      setAuthMessage("Please log in or sign up to upgrade to PRO.");
      setAuthMode('login');
      setShowAuthModal(true);
      return;
    }

    setCheckoutLoading(true);
    setCheckoutError(null);

    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: user.id,
          email: user.email,
        }),
      });

      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error(data.error || 'Failed to initialize checkout');
      }
    } catch (err: any) {
      console.error('Upgrade session error:', err);
      setCheckoutError(err.message || 'Failed to direct to Stripe checkout.');
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackLoading(true);
    setFeedbackError(null);
    setFeedbackSuccess(false);

    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: user?.id,
          email: feedbackEmail,
          type: feedbackType,
          message: feedbackMessage,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setFeedbackSuccess(true);
        setFeedbackMessage('');
        // Hide popup after 3 seconds
        setTimeout(() => {
          setShowFeedbackPopup(false);
          setFeedbackSuccess(false);
        }, 3000);
      } else {
        throw new Error(data.error || 'Failed to submit feedback');
      }
    } catch (err: any) {
      setFeedbackError(err.message || 'Something went wrong');
    } finally {
      setFeedbackLoading(false);
    }
  };

  const triggerFileDownload = () => {
    if (!outputUrl || !file) return;
    const a = document.createElement('a');
    a.href = outputUrl;
    const ext = outputFormat === 'video' ? 'mp4' : (bitrate === 'wav' ? 'wav' : 'mp3');
    a.download = `cleaned-${file.name.replace('.mp4', '') || 'media'}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    posthog.capture('cleaned_audio_downloaded', {
      duration_seconds: cleanedDuration ? Number(cleanedDuration.toFixed(2)) : null,
      denoise_enabled: denoise,
      bitrate: bitrate,
      output_format: outputFormat
    });
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.preventDefault();

    if (!user) {
      setAuthMessage("Audio cleaned successfully! Create a free account to download your file and get 3 free exports every day.");
      setAuthMode('signup');
      setShowAuthModal(true);
      return;
    }

    const isPro = subscription?.plan_type === 'pro';
    if (isPro) {
      triggerFileDownload();
      return;
    }

    // Free user usage tracking
    setProcessing(true);
    try {
      const res = await fetch('/api/usage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id })
      });
      const data = await res.json();

      if (res.ok) {
        triggerFileDownload();
        // Fetch updated subscription status to refresh the remaining exports badge in header
        const usageRes = await fetch(`/api/usage?userId=${user.id}`);
        if (usageRes.ok) {
          const usageData = await usageRes.json();
          setSubscription({
            plan_type: usageData.plan,
            exports_today: usageData.exportsToday,
          });
        }
      } else if (data.error === 'limit_reached') {
        setShowPaywallModal(true);
      } else {
        alert(data.error || 'Failed to verify usage limits.');
      }
    } catch (err: any) {
      console.error(err);
      alert(err?.message || 'Error tracking usage.');
    } finally {
      setProcessing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selectedFile = e.target.files[0];
      if (selectedFile.type !== 'video/mp4' && !selectedFile.name.endsWith('.mp4')) {
        alert('Please select an MP4 video file.');
        return;
      }

      const fileSizeMB = selectedFile.size / (1024 * 1024);
      if (fileSizeMB > 250) {
        alert('File size exceeds the maximum stability limit of 250MB. Please upload a smaller video.');
        return;
      }

      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }

      const url = URL.createObjectURL(selectedFile);
      setFile(selectedFile);
      setVideoUrl(url);
      setOutputUrl(null);
      setCleanedDuration(null);
      setCurrentStep('idle');
      setStatusText('Video loaded');

      posthog.capture('video_uploaded', {
        file_name: selectedFile.name,
        file_size_mb: Number((selectedFile.size / (1024 * 1024)).toFixed(2)),
      });
      
      const tempVideo = document.createElement('video');
      tempVideo.src = url;
      tempVideo.onloadedmetadata = () => {
        const dur = tempVideo.duration;
        setVideoDuration(dur);
        setStartTime(0);
        setEndTime(dur);

        posthog.capture('video_duration_loaded', {
          duration_seconds: Number(dur.toFixed(2)),
          file_size_mb: Number((selectedFile.size / (1024 * 1024)).toFixed(2)),
        });
      };
    }
  };

  const handleStartSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    if (val < endTime - 0.5) {
      setStartTime(val);
      if (videoRef.current) {
        videoRef.current.currentTime = val;
      }
    }
  };

  const handleEndSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    if (val > startTime + 0.5) {
      setEndTime(val);
      if (videoRef.current) {
        videoRef.current.currentTime = val;
      }
    }
  };

  const startPipeline = async () => {
    if (!file) return;

    const trimDuration = endTime - startTime;
    const isPro = subscription?.plan_type === 'pro';
    const fileSizeMB = file.size / (1024 * 1024);

    // Hard WASM stability bounds
    if (fileSizeMB > 250) {
      alert("ClearMic supports files up to 250MB to ensure browser stability (WASM safety limit).");
      return;
    }

    if (trimDuration > 600) {
      alert("ClearMic supports trimmed ranges up to 10 minutes (600 seconds) long.");
      return;
    }

    // Free tier bounds check (Requires Premium)
    if ((trimDuration > 60 || fileSizeMB > 100 || outputFormat === 'video') && !isPro) {
      setShowPaywallModal(true);
      return;
    }

    if (typeof window !== 'undefined' && !window.crossOriginIsolated) {
      alert("Notice: Cross-Origin Isolation is not active in this browser tab. If you are using Brave, please disable Brave Shields for this site (click the orange lion icon in the address bar and toggle it off) to allow offline audio processing, or make sure you are running on localhost with proper COOP/COEP headers.");
    }

    setProcessing(true);
    setOutputUrl(null);
    setCleanedDuration(null);
    setCurrentStep('ffmpeg_init');

    posthog.capture('pipeline_started', {
      video_duration: Number(videoDuration.toFixed(2)),
      trim_duration: Number(trimDuration.toFixed(2)),
      denoise_enabled: denoise,
      bitrate: bitrate,
      output_format: outputFormat
    });

    try {
      const result = await processVideoPipeline(
        file,
        {
          startTime,
          endTime,
          denoise,
          bitrate,
          outputFormat
        },
        (msg) => {
          setStatusText(msg);
          
          let nextStep: PipelineStep | null = null;
          if (msg.includes('Initializing')) {
            nextStep = 'ffmpeg_init';
          } else if (msg.includes('Extracting')) {
            nextStep = 'extracting';
          } else if (msg.includes('Applying') || msg.includes('Voice')) {
            nextStep = 'denoising';
          } else if (msg.includes('Finalizing') || msg.includes('Exporting')) {
            nextStep = 'encoding';
          }

          if (nextStep && nextStep !== currentStep) {
            setCurrentStep(nextStep);
            posthog.capture('pipeline_step_changed', {
              step: nextStep,
              status_message: msg
            });
          }
        }
      );

      setOutputUrl(result.url);
      setCleanedDuration(result.duration);
      setCurrentStep('done');
      setStatusText(outputFormat === 'video' ? 'Cleaned video output is ready!' : 'Cleaned audio output is ready!');
      
      posthog.capture('pipeline_completed', {
        trim_duration: Number(trimDuration.toFixed(2)),
        denoise_enabled: denoise,
        bitrate: bitrate,
        output_format: outputFormat,
        output_duration: Number(result.duration.toFixed(2))
      });
    } catch (error: any) {
      setCurrentStep('error');
      setStatusText(`Pipeline failed: ${error?.message || error}`);
      
      posthog.capture('pipeline_failed', {
        step_where_failed: currentStep,
        error_message: error?.message || String(error)
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleClear = () => {
    posthog.capture('pipeline_cleared');
    setFile(null);
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
      setVideoUrl(null);
    }
    setOutputUrl(null);
    setCleanedDuration(null);
    setCurrentStep('idle');
    setStatusText('Ready');
    destroyRnnoise();
  };

  // Sync animation state with cleaned audio player
  useEffect(() => {
    const audio = cleanAudioRef.current;
    if (!audio) return;

    const onPlay = () => setIsPlayingCleaned(true);
    const onPause = () => setIsPlayingCleaned(false);

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onPause);

    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onPause);
    };
  }, [outputUrl]);

  const isPro = subscription?.plan_type === 'pro';

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-emerald-500/20 selection:text-emerald-400">
      {/* Background gradients */}
      <div className="absolute top-0 left-0 w-full h-[600px] bg-gradient-to-b from-indigo-500/10 via-purple-500/5 to-transparent pointer-events-none" />
      <div className="absolute top-[20%] right-[-10%] w-[500px] h-[500px] bg-emerald-500/5 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[10%] left-[-15%] w-[600px] h-[600px] bg-indigo-500/5 rounded-full blur-[140px] pointer-events-none" />

      {/* Alert Notifications */}
      {notification && (
        <div className={`fixed top-4 right-4 z-55 max-w-sm w-full p-4 rounded-xl border shadow-xl flex items-start gap-3 backdrop-blur-md animate-in slide-in-from-top-5 duration-350 ${
          notification.type === 'success' 
            ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300' 
            : notification.type === 'error'
              ? 'bg-red-950/80 border-red-500/50 text-red-300'
              : 'bg-zinc-900/90 border-zinc-800 text-zinc-300'
        }`}>
          {notification.type === 'success' ? (
            <CheckCircle className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
          )}
          <div className="flex-1">
            <p className="text-xs font-semibold leading-relaxed">{notification.message}</p>
          </div>
          <button onClick={() => setNotification(null)} className="text-zinc-500 hover:text-zinc-300 transition">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <header className="relative z-10 border-b border-zinc-800 bg-zinc-950/60 backdrop-blur-md p-5 px-6">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-to-tr from-emerald-500 to-teal-400 text-zinc-950 p-2 rounded-xl shadow-lg shadow-emerald-500/20 font-black tracking-tight">
              <Sparkles className="w-5 h-5 text-zinc-950" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-black tracking-tight bg-gradient-to-r from-emerald-400 to-teal-200 bg-clip-text text-transparent">
                  ClearMic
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
              onClick={toggleTheme}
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
                    {!isPro && subscription && (
                      <span className="text-zinc-400 ml-1.5 font-semibold normal-case">
                        ({Math.max(0, 3 - ((subscription as any).exports_today || 0))} left today)
                      </span>
                    )}
                  </span>
                </div>
                {!isPro && (
                  <button 
                    onClick={() => setShowPaywallModal(true)}
                    className="bg-gradient-to-r from-emerald-500 to-teal-400 hover:opacity-95 text-zinc-950 text-xs font-bold px-3.5 py-1.5 rounded-xl transition duration-250 active:scale-[0.97]"
                  >
                    Upgrade
                  </button>
                )}
                <button
                  onClick={handleLogout}
                  className="p-2 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 rounded-xl transition"
                  title="Sign Out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  setAuthError(null);
                  setAuthMessage(null);
                  setShowAuthModal(true);
                }}
                className="bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 text-zinc-200 text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 transition active:scale-[0.97]"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Grid */}
      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
        
        {/* Left Side: Upload, Video Trimmer, Settings */}
        <div className="md:col-span-7 flex flex-col gap-6">
          
          {/* Upload and Video Section */}
          <section className="bg-zinc-900/40 backdrop-blur-xl border border-zinc-800/80 rounded-2xl p-6 shadow-xl flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-zinc-800/60 pb-3">
              <h2 className="text-sm font-bold tracking-tight text-zinc-200 flex items-center gap-2">
                <span className="flex items-center justify-center w-5 h-5 rounded-lg bg-emerald-500/10 text-emerald-400 text-xs font-bold">
                  1
                </span>
                Source Video
              </h2>
              {file && (
                <button 
                  onClick={handleClear} 
                  className="text-xs text-zinc-400 hover:text-red-400 flex items-center gap-1.5 transition px-2 py-1 rounded-md hover:bg-zinc-800/50"
                  disabled={processing}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear File
                </button>
              )}
            </div>

            {!file ? (
              <div className="border-2 border-dashed border-zinc-800 hover:border-zinc-700/80 transition rounded-xl p-10 flex flex-col items-center justify-center gap-4 bg-zinc-950/40 hover:bg-zinc-950/70 cursor-pointer relative group">
                <input 
                  id="video-upload" 
                  type="file" 
                  accept="video/mp4" 
                  onChange={handleFileChange} 
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  disabled={processing}
                />
                <div className="p-4 bg-zinc-900 border border-zinc-800 rounded-2xl group-hover:scale-105 transition duration-300 shadow-md">
                  <FileVideo className="w-8 h-8 text-zinc-400 group-hover:text-emerald-400 transition" />
                </div>
                <div className="text-center max-w-sm">
                  <p className="font-semibold text-sm text-zinc-200 group-hover:text-emerald-400 transition">Drag & drop or click to upload video</p>
                  <p className="text-xs text-zinc-500 mt-1.5">Supports MP4 format. Denoising, conversion, and exporting happen instantly inside your browser.</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {videoUrl && (
                  <div className="aspect-video w-full rounded-xl overflow-hidden border border-zinc-850 shadow-inner bg-zinc-950 relative">
                    <video 
                      ref={videoRef}
                      src={videoUrl} 
                      controls 
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}
                
                {/* Trimming Panel */}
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
                        max={videoDuration} 
                        step={0.1}
                        value={startTime} 
                        onChange={handleStartSliderChange}
                        className="w-full accent-emerald-500 bg-zinc-800 rounded-lg cursor-pointer h-1.5"
                        disabled={processing}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">End Position</label>
                      <input 
                        type="range" 
                        min={0} 
                        max={videoDuration} 
                        step={0.1}
                        value={endTime} 
                        onChange={handleEndSliderChange}
                        className="w-full accent-emerald-500 bg-zinc-800 rounded-lg cursor-pointer h-1.5"
                        disabled={processing}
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
                        Free Limit: {FREE_LIMIT_SECONDS}s
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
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
                    onClick={() => {
                      if (!isPro) {
                        setShowPaywallModal(true);
                      } else {
                        setOutputFormat('video');
                      }
                    }}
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
                  <p className="text-[10px] text-zinc-500 leading-normal mt-1">
                    Isolates human speech and suppresses background noise.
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
                        {(['128k', '192k', '320k', 'wav'] as const).map((rate) => {
                          const isLocked = !isPro && rate !== '128k';
                          return (
                            <button
                              key={rate}
                              onClick={() => {
                                if (isLocked) {
                                  setShowPaywallModal(true);
                                } else {
                                  setBitrate(rate);
                                }
                              }}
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

        </div>

        {/* Right Side: Visual Pipeline, Results */}
        <div className="md:col-span-5 flex flex-col gap-6">

          {/* Action Trigger Card */}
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
              onClick={startPipeline}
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
                  {file && (endTime - startTime) > FREE_LIMIT_SECONDS && !isPro && (
                    <span className="absolute top-2 right-2 bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[9px] px-1.5 py-0.5 rounded font-bold flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> PRO
                    </span>
                  )}
                </>
              )}
            </button>

            {/* Step flow */}
            {file && (
              <div className="flex flex-col gap-3 mt-2 bg-zinc-950/40 border border-zinc-850 p-4 rounded-xl">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase">Status Tracker</span>
                  <span className="text-[10px] text-amber-400 font-medium truncate max-w-[150px]">{statusText}</span>
                </div>
                <div className="flex flex-col gap-3">
                  {[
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
                          : 'Finalizes and compresses audio file'
                    }
                  ].map((step, idx) => {
                    const isDone = 
                      currentStep === 'done' || 
                      (currentStep === 'encoding' && idx < 3) ||
                      (currentStep === 'denoising' && idx < 2) ||
                      (currentStep === 'extracting' && idx < 1);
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
            )}
          </section>

          {/* Results Card */}
          {outputUrl && (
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
                    <p className="text-[10px] text-zinc-500">Duration: {cleanedDuration && `${Math.round(cleanedDuration)} seconds`}</p>
                  </div>
                </div>
                <button
                  onClick={handleDownload}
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
                      ref={cleanAudioRef}
                      src={outputUrl} 
                      controls 
                      className="w-full text-zinc-100 bg-zinc-900/60 rounded-xl"
                    />

                    {/* Animated wave */}
                    <div className="flex items-center justify-center gap-1 h-8 mt-1 border-t border-zinc-900/60 pt-3">
                      {Array.from({ length: 24 }).map((_, i) => {
                        const animationDelay = `${(i * 0.08).toFixed(2)}s`;
                        const animationDuration = `${(0.4 + Math.random() * 0.6).toFixed(2)}s`;
                        return (
                          <div 
                            key={i} 
                            className={`w-1 bg-emerald-500 rounded-full transition-all ${
                              isPlayingCleaned ? 'h-full animate-bounce' : 'h-1.5'
                            }`} 
                            style={{
                              animationDelay,
                              animationDuration,
                              opacity: isPlayingCleaned ? 0.8 : 0.2
                            }}
                          />
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </section>
          )}

        </div>
        
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-800 bg-zinc-950/40 backdrop-blur-sm p-6 text-center text-xs text-zinc-600 relative z-10 mt-auto">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© 2026 ClearMic. Processed securely offline.</p>
        </div>
      </footer>

      {/* ======================================================== */}
      {/* AUTHENTICATION MODAL */}
      {/* ======================================================== */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl p-6 flex flex-col gap-5 animate-in zoom-in-95 duration-200">
            <button 
              onClick={() => {
                setShowAuthModal(false);
                setAuthError(null);
                setAuthMessage(null);
              }}
              className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-200 transition"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-col gap-1 text-center mt-2">
              <h3 className="text-lg font-bold text-zinc-100 flex items-center justify-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-400" />
                {authMode === 'login' ? 'Welcome Back' : 'Create Account'}
              </h3>
              <p className="text-xs text-zinc-400">
                {authMode === 'login' ? 'Sign in to access your subscriptions' : 'Register to save your custom limits'}
              </p>
            </div>

            {authMessage && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-xl text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{authMessage}</span>
              </div>
            )}

            {authError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleAuth} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input 
                    type="email" 
                    required 
                    placeholder="name@example.com" 
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl py-2 px-10 text-sm focus:border-emerald-500 focus:outline-none transition"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400">Password</label>
                <div className="relative">
                  <Key className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input 
                    type="password" 
                    required 
                    placeholder="••••••••" 
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl py-2 px-10 text-sm focus:border-emerald-500 focus:outline-none transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full mt-2 bg-gradient-to-r from-emerald-500 to-teal-400 text-zinc-950 font-bold py-2.5 rounded-xl text-sm flex items-center justify-center gap-2 hover:opacity-95 transition active:scale-[0.98]"
              >
                {authLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    {authMode === 'login' ? 'Sign In' : 'Register Now'}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="text-center text-xs text-zinc-400 border-t border-zinc-800/60 pt-4">
              {authMode === 'login' ? (
                <p>
                  Don't have an account?{' '}
                  <button 
                    onClick={() => { setAuthMode('signup'); setAuthError(null); }}
                    className="text-emerald-400 font-semibold hover:underline"
                  >
                    Sign Up
                  </button>
                </p>
              ) : (
                <p>
                  Already have an account?{' '}
                  <button 
                    onClick={() => { setAuthMode('login'); setAuthError(null); }}
                    className="text-emerald-400 font-semibold hover:underline"
                  >
                    Sign In
                  </button>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PAYWALL / UPGRADE MODAL */}
      {/* ======================================================== */}
      {showPaywallModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl p-6 flex flex-col gap-6 animate-in zoom-in-95 duration-200 bg-gradient-to-b from-zinc-900 to-zinc-950">
            <button 
              onClick={() => {
                setShowPaywallModal(false);
                setCheckoutError(null);
              }}
              className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-200 transition"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-col gap-2 text-center mt-2">
              <div className="mx-auto bg-emerald-500/10 p-3 rounded-full w-fit border border-emerald-500/30">
                <Lock className="w-6 h-6 text-emerald-400" />
              </div>
              <h3 className="text-lg font-black tracking-tight text-zinc-100 mt-2">
                Upgrade to ClearMic PRO
              </h3>
              <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                You are trying to process a video that exceeds the <span className="font-bold text-amber-400">{FREE_LIMIT_SECONDS} second free limit</span>. Upgrade to unlock full access.
              </p>
            </div>

            {checkoutError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{checkoutError}</span>
              </div>
            )}

            <div className="bg-zinc-950/60 border border-zinc-850/80 rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs font-bold text-zinc-300 border-b border-zinc-900 pb-2">
                <span>PRO PLAN BENEFITS</span>
                <span className="text-emerald-400 font-mono text-sm">$9.00 / mo</span>
              </div>
              <ul className="text-xs text-zinc-400 flex flex-col gap-2.5">
                <li className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span>Unlimited video/audio file durations</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span>Ultra-high bitrate exporting (up to 320k)</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span>Priority offline local WASM processing speed</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span>Help support independent development!</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3">
              <button
                onClick={handleUpgrade}
                disabled={checkoutLoading}
                className="w-full bg-gradient-to-r from-emerald-500 to-teal-400 text-zinc-950 font-bold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 hover:opacity-95 transition active:scale-[0.98]"
              >
                {checkoutLoading ? (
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
      )}

      {/* ======================================================== */}
      {/* FLOATING FEEDBACK POPUP */}
      {/* ======================================================== */}
      <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-3">
        {showFeedbackPopup && (
          <div className="w-80 bg-zinc-900/95 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl p-5 backdrop-blur-md flex flex-col gap-4 animate-in slide-in-from-bottom-5 duration-250 bg-gradient-to-b from-zinc-900 to-zinc-950">
            <div className="flex items-center justify-between border-b border-zinc-850 pb-2">
              <h4 className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                Send Feedback
              </h4>
              <button 
                onClick={() => {
                  setShowFeedbackPopup(false);
                  setFeedbackSuccess(false);
                  setFeedbackError(null);
                }}
                className="text-zinc-500 hover:text-zinc-350 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {feedbackSuccess ? (
              <div className="py-6 text-center flex flex-col items-center justify-center gap-2">
                <CheckCircle className="w-10 h-10 text-emerald-400 animate-bounce" />
                <p className="text-xs font-bold text-zinc-200">Thank you for your feedback!</p>
                <p className="text-[10px] text-zinc-500">We appreciate your support.</p>
              </div>
            ) : (
              <form onSubmit={handleFeedbackSubmit} className="flex flex-col gap-3">
                {feedbackError && (
                  <div className="p-2 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-[10px] flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                    <span>{feedbackError}</span>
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
                        onClick={() => setFeedbackType(t)}
                        className={`py-1 rounded-lg border text-[10px] font-bold transition capitalize ${
                          feedbackType === t 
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
                    value={feedbackEmail}
                    onChange={(e) => setFeedbackEmail(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl py-2 px-3 text-xs text-zinc-200 mt-1 focus:border-emerald-500 focus:outline-none transition"
                  />
                </div>

                {/* Message */}
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">Message</label>
                  <textarea 
                    required 
                    rows={3}
                    placeholder={feedbackType === 'bug' ? "What broke? Describe the error..." : "Your suggestions or thoughts..."}
                    value={feedbackMessage}
                    onChange={(e) => setFeedbackMessage(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl py-2 px-3 text-xs text-zinc-200 mt-1 focus:border-emerald-500 focus:outline-none transition resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={feedbackLoading}
                  className="w-full bg-gradient-to-r from-emerald-500 to-teal-400 text-zinc-950 font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 hover:opacity-95 transition active:scale-[0.98] mt-1"
                >
                  {feedbackLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      Send Message
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Floating Button */}
        <button
          onClick={() => {
            setShowFeedbackPopup(!showFeedbackPopup);
            setFeedbackSuccess(false);
            setFeedbackError(null);
          }}
          className={`flex items-center gap-2 px-4 py-3 rounded-full font-bold text-xs shadow-xl transition-all duration-300 active:scale-[0.95] group hover:-translate-y-0.5 border ${
            showFeedbackPopup
              ? 'bg-zinc-800 border-zinc-700 text-zinc-200'
              : 'bg-zinc-900 hover:bg-zinc-850 border-zinc-800/80 text-emerald-400 hover:text-emerald-300'
          }`}
        >
          <MessageSquare className="w-4 h-4 group-hover:scale-110 transition duration-200" />
          <span>Feedback</span>
        </button>
      </div>
    </div>
  );
}
