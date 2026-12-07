import React from 'react';
import { AudioLines, BookOpen, Feather, MessageSquare, Mic, Music } from 'lucide-react';
import { ErrorexLogoMark, LivePenMotion } from '../components/ErrorexLogo';
import { useErrorex } from '../context/ErrorexContext';

const VOICE_FEATURES = [
  {
    id: 'personas',
    title: 'Human Voices & Auto Mode',
    meta: 'Female · Male · Child Girl · Child Boy',
    description:
      'Switch anytime between Female, Male, Child Girl, and Child Boy voices with automatic Urdu, English, Punjabi, Hindi, and emotional adaptation.',
    icon: Mic,
  },
  {
    id: 'singing',
    title: 'Songs, Naats, Ghazals & Poetry',
    meta: 'Singing · Music Bed · Background Player',
    description:
      'Ask for any song, Naat Sharif, ghazal, or emotional shayari to hear expressive vocal delivery and play original background tracks.',
    icon: Music,
  },
  {
    id: 'novels',
    title: 'Novels & Complete Storytelling',
    meta: 'Urdu · English · Full Chapters',
    description:
      'Listen to complete novel stories, moral tales, and dramatic narration with expressive pacing and dialogue.',
    icon: Feather,
  },
  {
    id: 'books',
    title: 'Classical Books & Real Reference Photos',
    meta: 'Right & Wrong Guidance · Archival Covers',
    description:
      'Explore all 8 classical spiritual and Amaliyat books with authentic archival reference photos and clear right-versus-wrong warnings.',
    icon: BookOpen,
  },
];

export const AIVoicePage: React.FC = () => {
  const { setVoiceModeOpen, navigate, bgTrack, bgTrackPlaying, setBgTrackPlaying } = useErrorex();

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 md:px-8 md:py-10">
      {/* Main Voice Hero Surface */}
      <section
        className="rounded-2xl border p-6 sm:p-8"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
          boxShadow: 'var(--surface-shadow)',
        }}
      >
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2.5 text-xs font-medium">
              <ErrorexLogoMark size={24} />
              <span className="font-semibold tracking-wider" style={{ color: 'var(--text-primary)' }}>
                ERROREX AI VOICE
              </span>
              <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
                ·
              </span>
              <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
                <LivePenMotion size="sm" />
                <span>Live Voice Studio</span>
              </span>
            </div>

            <p className="mt-3.5 text-sm sm:text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              The same complete voice system from Home: Female, Male, Child Girl, and Child Boy personas, Auto language &amp;
              emotions, live songs &amp; Naats with music, novel narration, and classical book photos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setVoiceModeOpen(true)}
              className="shine-btn inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold whitespace-nowrap shrink-0 accent-ring-focus"
              aria-label="Open ERROREX Voice Mode"
            >
              <AudioLines className="h-4 w-4 shrink-0" />
              <span>Voice</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('home')}
              className="inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors hover:border-[var(--accent)] accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <MessageSquare className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
              <span>AI Chat</span>
            </button>
          </div>
        </div>

        {bgTrack && (
          <div
            className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
          >
            <span>
              Now playing: <strong style={{ color: 'var(--text-primary)' }}>{bgTrack.title}</strong>
            </span>

            <button
              type="button"
              onClick={() => setBgTrackPlaying(!bgTrackPlaying)}
              className="rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors hover:border-[var(--accent)] accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--accent)',
              }}
            >
              {bgTrackPlaying ? 'Pause Track' : 'Resume Track'}
            </button>
          </div>
        )}
      </section>

      {/* Capabilities Grid */}
      <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2" aria-label="AI Voice capabilities">
        {VOICE_FEATURES.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setVoiceModeOpen(true)}
              className="group flex flex-col justify-between rounded-2xl border p-5 text-left transition-colors duration-150 hover:border-[var(--accent)] accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                boxShadow: 'var(--surface-shadow)',
              }}
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    {item.title}
                  </h2>
                  <Icon className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                </div>

                <p className="mt-1 text-xs font-medium" style={{ color: 'var(--accent)' }}>
                  {item.meta}
                </p>

                <p className="mt-2.5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {item.description}
                </p>
              </div>

              <div
                className="mt-4 flex items-center gap-1.5 text-xs font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                <AudioLines className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <span>Launch Voice</span>
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
};
