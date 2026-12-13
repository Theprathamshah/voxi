'use client';

import { useEffect, useRef, useState } from 'react';
import posthog from 'posthog-js';
import { processVideoPipeline, PipelineOptions } from '@/lib/audio/audioProcessor';

export type PipelineStep = 'idle' | 'ffmpeg_init' | 'extracting' | 'denoising' | 'encoding' | 'done' | 'error';
export type Bitrate = PipelineOptions['bitrate'];
export type OutputFormat = PipelineOptions['outputFormat'];
export type Engine = NonNullable<PipelineOptions['engine']>;

const MIN_TRIM_GAP = 0.5;

/** Maps a pipeline status message to the step shown in the tracker. */
function stepForMessage(msg: string): PipelineStep | null {
  if (msg.includes('Initializing')) return 'ffmpeg_init';
  if (msg.includes('Reading') || msg.includes('Extracting')) return 'extracting';
  if (msg.includes('Applying') || msg.includes('Enhancing') || msg.includes('Voice') || msg.includes('voice model')) {
    return 'denoising';
  }
  if (msg.includes('Finalizing') || msg.includes('Exporting') || msg.includes('Muxing') || msg.includes('Generating')) {
    return 'encoding';
  }
  return null;
}

const sizeMb = (file: File) => Number((file.size / (1024 * 1024)).toFixed(2));

/**
 * Source video, trim range, export settings and the processing run.
 * Owns every Blob URL it creates and revokes them when replaced or unmounted.
 */
export function usePipeline() {
  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState(0);
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(0);

  const [denoise, setDenoise] = useState(true);
  const [bitrate, setBitrate] = useState<Bitrate>('128k');
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('audio');
  const [engine, setEngine] = useState<Engine>('rnnoise');

  const [processing, setProcessing] = useState(false);
  const [currentStep, setCurrentStep] = useState<PipelineStep>('idle');
  const [statusText, setStatusText] = useState('Ready');
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [cleanedDuration, setCleanedDuration] = useState<number | null>(null);

  // Latest step, readable inside async callbacks without stale closures.
  const stepRef = useRef<PipelineStep>('idle');
  const updateStep = (step: PipelineStep) => {
    stepRef.current = step;
    setCurrentStep(step);
  };

  // Revoke Blob URLs when they are replaced or the page unmounts.
  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl); }, [videoUrl]);
  useEffect(() => () => { if (outputUrl) URL.revokeObjectURL(outputUrl); }, [outputUrl]);

  const resetOutput = () => {
    setOutputUrl(null);
    setCleanedDuration(null);
  };

  const loadFile = (selected: File) => {
    const url = URL.createObjectURL(selected);
    setFile(selected);
    setVideoUrl(url);
    resetOutput();
    updateStep('idle');
    setStatusText('Video loaded');

    posthog.capture('video_uploaded', { file_name: selected.name, file_size_mb: sizeMb(selected) });

    const probe = document.createElement('video');
    probe.src = url;
    probe.onloadedmetadata = () => {
      const duration = probe.duration;
      setVideoDuration(duration);
      setStartTime(0);
      setEndTime(duration);
      posthog.capture('video_duration_loaded', {
        duration_seconds: Number(duration.toFixed(2)),
        file_size_mb: sizeMb(selected),
      });
    };
  };

  const clear = () => {
    setFile(null);
    setVideoUrl(null);
    resetOutput();
    updateStep('idle');
    setStatusText('Ready');
  };

  /** Returns true if the value was accepted (keeps a minimum gap between handles). */
  const changeStart = (value: number) => {
    if (value >= endTime - MIN_TRIM_GAP) return false;
    setStartTime(value);
    return true;
  };
  const changeEnd = (value: number) => {
    if (value <= startTime + MIN_TRIM_GAP) return false;
    setEndTime(value);
    return true;
  };

  const run = async () => {
    if (!file) return;
    const trimDuration = endTime - startTime;

    setProcessing(true);
    resetOutput();
    updateStep('ffmpeg_init');

    posthog.capture('pipeline_started', {
      video_duration: Number(videoDuration.toFixed(2)),
      trim_duration: Number(trimDuration.toFixed(2)),
      denoise_enabled: denoise,
      engine,
      bitrate,
      output_format: outputFormat,
    });

    try {
      const result = await processVideoPipeline(
        file,
        { startTime, endTime, denoise, bitrate, outputFormat, engine },
        (msg) => {
          setStatusText(msg);
          const next = stepForMessage(msg);
          if (next && next !== stepRef.current) {
            updateStep(next);
            posthog.capture('pipeline_step_changed', { step: next, status_message: msg });
          }
        }
      );

      setOutputUrl(result.url);
      setCleanedDuration(result.duration);
      updateStep('done');
      setStatusText(outputFormat === 'video' ? 'Cleaned video output is ready!' : 'Cleaned audio output is ready!');

      posthog.capture('pipeline_completed', {
        trim_duration: Number(trimDuration.toFixed(2)),
        denoise_enabled: denoise,
        engine,
        bitrate,
        output_format: outputFormat,
        output_duration: Number(result.duration.toFixed(2)),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      posthog.capture('pipeline_failed', { step_where_failed: stepRef.current, error_message: message });
      updateStep('error');
      setStatusText(`Pipeline failed: ${message}`);
    } finally {
      setProcessing(false);
    }
  };

  return {
    file, videoUrl, videoDuration, startTime, endTime,
    denoise, setDenoise, engine, setEngine, bitrate, setBitrate, outputFormat, setOutputFormat,
    processing, setProcessing, currentStep, statusText, outputUrl, cleanedDuration,
    loadFile, clear, changeStart, changeEnd, run,
  };
}

export type Pipeline = ReturnType<typeof usePipeline>;
