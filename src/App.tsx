/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { AuthModal } from './components/AuthModal';
import { BackgroundSongPlayer } from './components/BackgroundSongPlayer';
import { ErrorexLogoMark } from './components/ErrorexLogo';
import { SearchModal } from './components/SearchModal';
import { VoiceModeOverlay } from './components/VoiceModeOverlay';
import { ErrorexProvider, useErrorex } from './context/ErrorexContext';
import { Sidebar } from './layouts/Sidebar';
import { TopBar } from './layouts/TopBar';
import { AIVoicePage } from './pages/AIVoicePage';
import { ChatWorkspacePage } from './pages/ChatWorkspacePage';
import { DraftsPage, FavoritesPage, HistoryPage } from './pages/MySpacePages';
import {
  CartoonPromotePage,
  DramaEpisodePage,
  FilmPromotePage,
} from './pages/EntertainmentStudioPages';
import {
  ContentIdeasPage,
  HashtagsPage,
  ImagePromptPage,
  RewriterPage,
  SocialMediaStudioPage,
  VideoPromptPage,
} from './pages/StructuredStudioPages';
import { SettingsPage } from './pages/SystemPages';
import {
  AIWriterPage,
  GhazalStudioPage,
  NaatStudioPage,
  NovelsStudioPage,
  PoetryStudioPage,
  ScriptStudioPage,
  SongStudioPage,
  StoriesStudioPage,
} from './pages/TextStudioPages';

const WorkspaceRouter: React.FC = () => {
  const { route, toast, authReady, isAuthenticated } = useErrorex();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  if (!authReady) {
    return (
      <div
        className="flex min-h-screen w-full items-center justify-center"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      >
        <div className="flex flex-col items-center gap-3">
          <ErrorexLogoMark size={40} />
          <p className="text-xs font-medium tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Loading ERROREX AI...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <AuthGate />
        {toast && (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className="fixed top-5 right-5 z-[70] rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-xl"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--accent)',
              color: 'var(--text-primary)',
              boxShadow: '0 0 28px -4px var(--accent-glow)',
            }}
          >
            <span style={{ color: 'var(--accent)' }}>● </span>
            {toast.message}
          </div>
        )}
      </>
    );
  }

  const renderPage = () => {
    switch (route) {
      case 'home':
      case 'chat':
        return <ChatWorkspacePage isHome />;
      case 'voice':
        return <AIVoicePage />;
      case 'writer':
        return <AIWriterPage />;
      case 'social':
        return <SocialMediaStudioPage />;
      case 'poetry':
        return <PoetryStudioPage />;
      case 'ghazal':
        return <GhazalStudioPage />;
      case 'songs':
        return <SongStudioPage />;
      case 'naat':
        return <NaatStudioPage />;
      case 'stories':
        return <StoriesStudioPage />;
      case 'novels':
        return <NovelsStudioPage />;
      case 'scripts':
        return <ScriptStudioPage />;
      case 'ideas':
        return <ContentIdeasPage />;
      case 'hashtags':
        return <HashtagsPage />;
      case 'rewriter':
        return <RewriterPage />;
      case 'image-prompt':
        return <ImagePromptPage />;
      case 'video-prompt':
        return <VideoPromptPage />;
      case 'drama-episode':
        return <DramaEpisodePage />;
      case 'film-promote':
        return <FilmPromotePage />;
      case 'cartoon-promote':
        return <CartoonPromotePage />;
      case 'history':
        return <HistoryPage />;
      case 'favorites':
        return <FavoritesPage />;
      case 'drafts':
        return <DraftsPage />;
      case 'settings':
        return <SettingsPage initialTab="preferences" />;
      case 'help':
        return <SettingsPage initialTab="help" />;
      case 'about':
        return <SettingsPage initialTab="about" />;
      default:
        return <ChatWorkspacePage isHome />;
    }
  };

  return (
    <div
      className="relative flex min-h-screen w-full"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Radiant neon ambient light spread driven by active theme color */}
      <div
        className="pointer-events-none fixed inset-0 z-0"
        style={{ backgroundImage: 'var(--accent-aura)', transform: 'translateZ(0)' }}
        aria-hidden="true"
      />

      <Sidebar collapsed={sidebarCollapsed} />

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <TopBar sidebarCollapsed={sidebarCollapsed} onToggleCollapse={() => setSidebarCollapsed((p) => !p)} />
        <main className="flex-1 min-w-0">{renderPage()}</main>
      </div>

      <SearchModal />
      <AuthModal />
      <VoiceModeOverlay />
      <BackgroundSongPlayer />

      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className="fixed top-16 right-5 z-[70] rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-xl"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--accent)',
            color: 'var(--text-primary)',
            boxShadow: '0 0 28px -4px var(--accent-glow)',
          }}
        >
          <span style={{ color: 'var(--accent)' }}>● </span>
          {toast.message}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorexProvider>
      <WorkspaceRouter />
    </ErrorexProvider>
  );
}
