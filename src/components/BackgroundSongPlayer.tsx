import React, { useEffect, useRef, useState } from 'react';
import { Disc3, Music2, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import { useErrorex } from '../context/ErrorexContext';

export const BackgroundSongPlayer: React.FC = () => {
  const { bgTrack, bgTrackPlaying, setBgTrackPlaying, clearBackgroundTrack, isVoiceModeOpen } = useErrorex();
  const [sourceMode, setSourceMode] = useState<'youtube' | 'audio'>('youtube');
  const [isMuted, setIsMuted] = useState(false);
  const [showMiniVideo, setShowMiniVideo] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!bgTrack) return;
    if (bgTrack.youtubeId) {
      setSourceMode('youtube');
    } else if (bgTrack.previewAudioUrl) {
      setSourceMode('audio');
    }
  }, [bgTrack]);

  // Listen for YouTube embed blocking errors (101/150) and fall back to direct audio stream automatically
  useEffect(() => {
    if (!bgTrack || sourceMode !== 'youtube') return;
    const onMessage = (evt: MessageEvent) => {
      if (typeof evt.data !== 'string') return;
      try {
        const parsed = JSON.parse(evt.data) as { event?: string; info?: number };
        if (parsed.event === 'onError' && bgTrack.previewAudioUrl) {
          setSourceMode('audio');
        }
      } catch {
        // Ignore non-JSON postMessages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [bgTrack, sourceMode]);

  // Sync play/pause & mute with YouTube iframe via postMessage API
  useEffect(() => {
    if (!bgTrack || sourceMode !== 'youtube' || !iframeRef.current?.contentWindow) return;
    const post = (func: string) => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args: [] }),
        '*'
      );
    };
    post(bgTrackPlaying ? 'playVideo' : 'pauseVideo');
    post(isMuted ? 'mute' : 'unMute');
  }, [bgTrack, bgTrackPlaying, isMuted, sourceMode]);

  // Sync play/pause & mute with HTML5 audio fallback
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || sourceMode !== 'audio' || !bgTrack?.previewAudioUrl) return;
    audio.muted = isMuted;
    if (bgTrackPlaying) {
      void audio.play().catch(() => {
        setBgTrackPlaying(false);
      });
    } else {
      audio.pause();
    }
  }, [bgTrack, bgTrackPlaying, isMuted, setBgTrackPlaying, sourceMode]);

  if (!bgTrack) return null;

  const ytOrigin = typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : '';

  return (
    <div
      className={`fixed z-[60] transition-all ${
        isVoiceModeOpen
          ? 'bottom-24 left-1/2 -translate-x-1/2 w-[min(92vw,440px)]'
          : 'bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:w-[380px]'
      }`}
    >
      <div
        className="rounded-2xl border p-2.5 shadow-2xl backdrop-blur-xl"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-elevated) 92%, transparent)',
          borderColor: 'color-mix(in srgb, var(--accent) 45%, var(--border-strong))',
          boxShadow: '0 10px 36px -8px var(--accent-glow)',
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            {bgTrack.artworkUrl ? (
              <img
                src={bgTrack.artworkUrl}
                alt={bgTrack.title}
                className={`h-full w-full object-cover ${bgTrackPlaying ? 'animate-pulse' : ''}`}
              />
            ) : (
              <Disc3
                className={`h-5 w-5 ${bgTrackPlaying ? 'animate-spin' : ''}`}
                style={{ color: 'var(--accent)', animationDuration: '4s' }}
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <Music2 className="h-3 w-3 shrink-0" style={{ color: 'var(--accent)' }} />
              <p className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                {bgTrack.title}
              </p>
            </div>
            <p className="truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {bgTrack.artist} • {sourceMode === 'youtube' ? 'Full Track' : 'Audio Stream'}
            </p>
          </div>

          <div className="flex items-center gap-1">
            {bgTrack.youtubeId && bgTrack.previewAudioUrl && (
              <button
                type="button"
                onClick={() => setSourceMode((m) => (m === 'youtube' ? 'audio' : 'youtube'))}
                className="rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
                title="Switch player source"
              >
                {sourceMode === 'youtube' ? 'Audio' : 'Full'}
              </button>
            )}

            {sourceMode === 'youtube' && bgTrack.youtubeId && (
              <button
                type="button"
                onClick={() => setShowMiniVideo((v) => !v)}
                className="rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer"
                style={{
                  backgroundColor: showMiniVideo ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: showMiniVideo ? 'var(--accent)' : 'var(--border-hairline)',
                  color: showMiniVideo ? 'var(--accent)' : 'var(--text-secondary)',
                }}
                title="Toggle mini player view"
              >
                {showMiniVideo ? 'Hide' : 'View'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setBgTrackPlaying(!bgTrackPlaying)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl transition-transform hover:scale-105 cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              aria-label={bgTrackPlaying ? 'Pause song' : 'Play song'}
              title={bgTrackPlaying ? 'Pause' : 'Play'}
            >
              {bgTrackPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
              aria-label={isMuted ? 'Unmute song' : 'Mute song'}
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={clearBackgroundTrack}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
              aria-label="Close song player"
              title="Stop & close"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Hidden or expandable YouTube Full Track iframe */}
        {sourceMode === 'youtube' && bgTrack.youtubeId && (
          <div
            className={
              showMiniVideo
                ? 'mt-2.5 overflow-hidden rounded-xl border aspect-video w-full'
                : 'pointer-events-none h-0 w-0 overflow-hidden opacity-0'
            }
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <iframe
              ref={iframeRef}
              key={bgTrack.youtubeId}
              src={`https://www.youtube.com/embed/${encodeURIComponent(
                bgTrack.youtubeId
              )}?autoplay=1&enablejsapi=1&playsinline=1&rel=0${ytOrigin ? `&origin=${ytOrigin}` : ''}`}
              title={bgTrack.title}
              allow="autoplay; encrypted-media; picture-in-picture"
              className="h-full w-full border-0"
              onLoad={() => {
                const win = iframeRef.current?.contentWindow;
                if (!win) return;
                win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
                win.postMessage(
                  JSON.stringify({ event: 'command', func: bgTrackPlaying ? 'playVideo' : 'pauseVideo', args: [] }),
                  '*'
                );
                win.postMessage(
                  JSON.stringify({ event: 'command', func: isMuted ? 'mute' : 'unMute', args: [] }),
                  '*'
                );
              }}
            />
          </div>
        )}

        {/* HTML5 Direct Audio fallback player */}
        {sourceMode === 'audio' && bgTrack.previewAudioUrl && (
          <audio
            ref={audioRef}
            key={bgTrack.previewAudioUrl}
            src={bgTrack.previewAudioUrl}
            autoPlay
            loop
            onEnded={() => setBgTrackPlaying(false)}
            onError={() => setBgTrackPlaying(false)}
          />
        )}
      </div>
    </div>
  );
};
