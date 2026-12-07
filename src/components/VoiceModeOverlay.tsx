import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Captions,
  ExternalLink,
  Image as ImageIcon,
  Keyboard,
  Mic,
  MicOff,
  Music,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { ErrorexLogoMark, LivePenMotion } from './ErrorexLogo';
import { useErrorex, type BackgroundTrackInfo } from '../context/ErrorexContext';
import {
  aiService,
  type BookPhotoItem,
  type ChatEmotionMode,
  type VoiceNameOption,
  type VoicePersonaOption,
} from '../services/aiService';
import type { ChatMessage } from '../types/errorex';
import { PitchShifter24k } from '../utils/pitchShift';
import { VoiceMusicBed, type MusicBedMood, type MusicBedStyle } from '../utils/musicBed';

type VoicePhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'paused';
type VoiceLangOption = 'Auto' | 'Urdu' | 'English' | 'Punjabi' | 'Hindi';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const VOICE_PERSONAS: Array<{
  id: VoicePersonaOption;
  label: string;
  emoji: string;
  geminiVoice: VoiceNameOption;
}> = [
  { id: 'female', label: 'Female', emoji: '👩', geminiVoice: 'Kore' },
  { id: 'male', label: 'Male', emoji: '👨', geminiVoice: 'Charon' },
  { id: 'child_girl', label: 'Child Girl', emoji: '👧', geminiVoice: 'Zephyr' },
  { id: 'child_boy', label: 'Child Boy', emoji: '👦', geminiVoice: 'Puck' },
];

const VOICE_EMOTIONS: Array<{ id: ChatEmotionMode; emoji: string; label: string }> = [
  { id: 'auto', emoji: '✨', label: 'Auto' },
  { id: 'happy', emoji: '😄', label: 'Happy' },
  { id: 'funny', emoji: '😂', label: 'Funny' },
  { id: 'caring', emoji: '🥺', label: 'Caring' },
  { id: 'gussa', emoji: '😠', label: 'Gussa' },
  { id: 'naraz', emoji: '😒', label: 'Naraz' },
  { id: 'daant', emoji: '😤', label: 'Daant' },
  { id: 'sad', emoji: '😔', label: 'Sad' },
];

const VOICE_LANGUAGES: Array<{ id: VoiceLangOption; label: string; bcp47: string }> = [
  { id: 'Auto', label: 'Auto (UR / EN / PA)', bcp47: 'en-IN' },
  { id: 'Urdu', label: 'Urdu / اردو', bcp47: 'ur-PK' },
  { id: 'English', label: 'English', bcp47: 'en-US' },
  { id: 'Punjabi', label: 'Punjabi / پنجابی', bcp47: 'pa-IN' },
  { id: 'Hindi', label: 'Hindi / हिन्दी', bcp47: 'hi-IN' },
];

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function downsampleFloat32ToInt16Base6416k(input: Float32Array, inputSampleRate: number): string {
  const targetRate = 16000;
  let int16: Int16Array;

  if (inputSampleRate <= targetRate) {
    int16 = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
  } else {
    const ratio = inputSampleRate / targetRate;
    const outLen = Math.floor(input.length / ratio);
    int16 = new Int16Array(outLen);
    let offsetResult = 0;
    let offsetBuffer = 0;
    while (offsetResult < outLen) {
      const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
      let accum = 0;
      let count = 0;
      for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i++) {
        accum += input[i];
        count++;
      }
      const avg = count > 0 ? accum / count : 0;
      const s = Math.max(-1, Math.min(1, avg));
      int16[offsetResult] = s < 0 ? s * 0x8000 : s * 0x7fff;
      offsetResult++;
      offsetBuffer = nextOffsetBuffer;
    }
  }

  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export const VoiceModeOverlay: React.FC = () => {
  const {
    isVoiceModeOpen,
    setVoiceModeOpen,
    activeThread,
    upsertThreadMessages,
    addHistoryEntry,
    showToast,
    playBackgroundTrack,
  } = useErrorex();

  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [voicePersona, setVoicePersona] = useState<VoicePersonaOption>('female');
  const [voiceName, setVoiceName] = useState<VoiceNameOption>('Kore');
  const [voiceLang, setVoiceLang] = useState<VoiceLangOption>('Auto');
  const [emotion, setEmotion] = useState<ChatEmotionMode>('auto');
  const [showCaptions, setShowCaptions] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [liveUserLine, setLiveUserLine] = useState('');
  const [liveAiLine, setLiveAiLine] = useState('Bol kar baat karein — main sun raha hoon.');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [showTypedBar, setShowTypedBar] = useState(false);
  const [typedFallback, setTypedFallback] = useState('');
  const [energy, setEnergy] = useState(0);
  const [recentTurns, setRecentTurns] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const [bookPhotos, setBookPhotos] = useState<BookPhotoItem[]>([]);

  const phaseRef = useRef<VoicePhase>('idle');
  const isMutedRef = useRef(false);
  const musicEnabledRef = useRef(true);
  const isOpenRef = useRef(false);
  const sessionVerRef = useRef(0);
  const speechGenRef = useRef(0);
  const speechRecBlockedRef = useRef(false);

  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const playbackAnalyserRef = useRef<AnalyserNode | null>(null);
  const scheduledSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlayTimeRef = useRef<number>(0);
  const trailingPcmByteRef = useRef<number | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const liveWsRef = useRef<WebSocket | null>(null);
  const liveReadyRef = useRef(false);
  const liveDisabledRef = useRef(false);
  const liveModeActiveRef = useRef(false);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const micSilentGainRef = useRef<GainNode | null>(null);
  const liveUserTurnTextRef = useRef('');
  const liveAiTurnTextRef = useRef('');
  const liveTurnPhotosRef = useRef<BookPhotoItem[]>([]);
  const liveTurnEndTimerRef = useRef<number | null>(null);
  const liveAudioQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pitchShifterRef = useRef<PitchShifter24k | null>(null);
  const pitchShifterPersonaRef = useRef<VoicePersonaOption | null>(null);
  const musicBedRef = useRef<VoiceMusicBed | null>(null);

  const rafRef = useRef<number | null>(null);
  const vadIntervalRef = useRef<number | null>(null);
  const fallbackTurnTimerRef = useRef<number | null>(null);
  const speechSettleTimerRef = useRef<number | null>(null);
  const utteranceSafetyTimerRef = useRef<number | null>(null);

  const setPhaseSafe = useCallback((next: VoicePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const ensureAudioContext = useCallback(async (): Promise<AudioContext | null> => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      try {
        audioCtxRef.current = new AudioCtx({ sampleRate: 24000 });
      } catch {
        audioCtxRef.current = new AudioCtx();
      }
    }
    if (audioCtxRef.current.state === 'suspended') {
      try {
        await audioCtxRef.current.resume();
      } catch {
        // Ignore resume failure until next user interaction
      }
    }
    return audioCtxRef.current;
  }, []);

  const stopCaptureOnly = useCallback(() => {
    if (vadIntervalRef.current !== null) {
      window.clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (fallbackTurnTimerRef.current !== null) {
      window.clearTimeout(fallbackTurnTimerRef.current);
      fallbackTurnTimerRef.current = null;
    }
    if (speechSettleTimerRef.current !== null) {
      window.clearTimeout(speechSettleTimerRef.current);
      speechSettleTimerRef.current = null;
    }
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // Ignore abort errors
      }
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    recorderRef.current = null;
  }, []);

  const stopSpeakingOnly = useCallback(() => {
    speechGenRef.current += 1;
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    if (liveTurnEndTimerRef.current !== null) {
      window.clearTimeout(liveTurnEndTimerRef.current);
      liveTurnEndTimerRef.current = null;
    }
    scheduledSourcesRef.current.forEach((src) => {
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore stop errors
      }
    });
    scheduledSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
    trailingPcmByteRef.current = null;
    liveAudioQueueRef.current = Promise.resolve();
    pitchShifterRef.current?.reset();
    musicBedRef.current?.stop();
    if (utteranceSafetyTimerRef.current !== null) {
      window.clearTimeout(utteranceSafetyTimerRef.current);
      utteranceSafetyTimerRef.current = null;
    }
    playbackAnalyserRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // Ignore cancel errors
      }
    }
  }, []);

  const stopLivePipeline = useCallback(() => {
    liveReadyRef.current = false;
    liveModeActiveRef.current = false;
    liveUserTurnTextRef.current = '';
    liveAiTurnTextRef.current = '';
    liveTurnPhotosRef.current = [];
    liveAudioQueueRef.current = Promise.resolve();
    if (liveTurnEndTimerRef.current !== null) {
      window.clearTimeout(liveTurnEndTimerRef.current);
      liveTurnEndTimerRef.current = null;
    }
    if (liveWsRef.current) {
      const ws = liveWsRef.current;
      liveWsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch {
        // Ignore close errors
      }
    }
    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.onaudioprocess = null;
        micProcessorRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      micProcessorRef.current = null;
    }
    if (micSilentGainRef.current) {
      try {
        micSilentGainRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      micSilentGainRef.current = null;
    }
    if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== 'closed') {
      try {
        void inputAudioCtxRef.current.close();
      } catch {
        // Ignore close error
      }
      inputAudioCtxRef.current = null;
    }
  }, []);

  const cleanupAllAudio = useCallback(() => {
    sessionVerRef.current += 1;
    stopLivePipeline();
    stopCaptureOnly();
    stopSpeakingOnly();
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    micAnalyserRef.current = null;
    setBookPhotos([]);
    setEnergy(0);
  }, [stopCaptureOnly, stopLivePipeline, stopSpeakingOnly]);

  const activeThreadRef = useRef(activeThread);
  activeThreadRef.current = activeThread;

  const upsertThreadRef = useRef(upsertThreadMessages);
  upsertThreadRef.current = upsertThreadMessages;

  const addHistoryRef = useRef(addHistoryEntry);
  addHistoryRef.current = addHistoryEntry;

  const appendTurnToChat = useCallback((userText: string, aiText: string, photos?: BookPhotoItem[]) => {
    const currentThread = activeThreadRef.current;
    const existing = currentThread?.messages || [];
    const threadId = currentThread?.id || `thread-${Date.now()}`;
    const threadTitle =
      currentThread?.title && !currentThread.isDemo
        ? currentThread.title
        : userText.slice(0, 52) + (userText.length > 52 ? '...' : '');

    const photoMd =
      photos && photos.length > 0 && !aiText.includes('![')
        ? `\n\n### Real Book Reference Photo${photos.length > 1 ? 's' : ''}\n\n` +
          photos
            .map((p) => {
              const meta = [p.author, p.year, p.source].filter(Boolean).join(' • ');
              const cap = p.infoUrl
                ? `**${p.title}** (${meta}) — [View Edition](${p.infoUrl})`
                : `**${p.title}** (${meta})`;
              return `![${p.title} (${p.source})](${p.imageUrl})\n\n${cap}`;
            })
            .join('\n\n')
        : '';
    const combinedAiText = `${aiText}${photoMd}`;

    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `msg-${now}-vu`,
      role: 'user',
      content: userText,
      createdAt: new Date(now).toISOString(),
    };
    const aiMsg: ChatMessage = {
      id: `msg-${now + 1}-va`,
      role: 'assistant',
      content: combinedAiText,
      createdAt: new Date(now + 1).toISOString(),
    };

    upsertThreadRef.current(threadId, threadTitle, [...existing, userMsg, aiMsg]);
    addHistoryRef.current({
      title: threadTitle,
      preview: aiText.slice(0, 120),
      fullContent: combinedAiText,
      category: 'Chat',
      route: 'home',
      threadId,
    });
  }, []);

  // Audio-reactive logo animation loop (runs only while Voice Mode is open)
  useEffect(() => {
    if (!isVoiceModeOpen) return;

    let frameCounter = 0;
    const dataBuf = new Uint8Array(64);
    let synthPhase = 0;

    const tick = () => {
      frameCounter++;
      if (frameCounter % 3 === 0) {
        let level = 0;
        if (phaseRef.current === 'speaking') {
          if (playbackAnalyserRef.current) {
            playbackAnalyserRef.current.getByteFrequencyData(dataBuf);
            let sum = 0;
            for (let i = 0; i < 24; i++) sum += dataBuf[i];
            level = Math.min(1, sum / (24 * 130));
          } else {
            synthPhase += 0.35;
            level = 0.35 + Math.abs(Math.sin(synthPhase)) * 0.45;
          }
        } else if (phaseRef.current === 'listening' && micAnalyserRef.current) {
          micAnalyserRef.current.getByteTimeDomainData(dataBuf);
          let sumSq = 0;
          for (let i = 0; i < dataBuf.length; i++) {
            const norm = (dataBuf[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / dataBuf.length);
          level = Math.min(1, rms * 5.2);
        } else if (phaseRef.current === 'thinking') {
          synthPhase += 0.16;
          level = 0.2 + Math.abs(Math.sin(synthPhase)) * 0.25;
        }
        setEnergy(level);
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isVoiceModeOpen]);

  const historySnapshot = useMemo(
    () =>
      (activeThread?.messages || [])
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content })),
    [activeThread?.messages]
  );

  const historyRef = useRef(historySnapshot);
  historyRef.current = historySnapshot;

  const voiceLangRef = useRef(voiceLang);
  voiceLangRef.current = voiceLang;

  const voicePersonaRef = useRef(voicePersona);
  voicePersonaRef.current = voicePersona;

  const voiceNameRef = useRef(voiceName);
  voiceNameRef.current = voiceName;

  const emotionRef = useRef(emotion);
  emotionRef.current = emotion;

  const startListeningRef = useRef<() => Promise<void>>(async () => {});

  const queueBrowserSpeechSegment = useCallback(
    (rawText: string, sessionVer: number, onAllDone?: () => void) => {
      const speechText = rawText
        .replace(/[*_`~#|]/g, '')
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (!speechText || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onAllDone?.();
        return;
      }

      const chunks: string[] = [];
      let rem = speechText;
      while (rem.length > 180) {
        const windowStr = rem.slice(0, 180);
        const splitIdx = Math.max(
          windowStr.lastIndexOf('۔'),
          windowStr.lastIndexOf('.'),
          windowStr.lastIndexOf('!'),
          windowStr.lastIndexOf('?'),
          windowStr.lastIndexOf(','),
          windowStr.lastIndexOf(' ')
        );
        const cut = splitIdx > 40 ? splitIdx + 1 : 180;
        chunks.push(rem.slice(0, cut).trim());
        rem = rem.slice(cut).trim();
      }
      if (rem) chunks.push(rem);

      try {
        const voices = window.speechSynthesis.getVoices();
        const hasUrduChars = /[\u0600-\u06FF]/.test(speechText);
        const hasHindiChars = /[\u0900-\u097F]/.test(speechText);
        const hasPunjabiChars = /[\u0A00-\u0A7F]/.test(speechText);
        const looksSouthAsianRoman =
          voiceLangRef.current !== 'English' ||
          /\b(haan|nahi|yaar|kya|ki|haal|ae|hoon|aan|hai|mein|main|tum|tussi|menu|sanu|theek|acha|arre|sachi|shukriya|batao|suna|sunao|kar|raha|rahi|bhai|changa|wadiya)\b/i.test(
            speechText
          );

        const persona = voicePersonaRef.current;
        const isMaleBase = persona === 'male' || persona === 'child_boy';
        const femaleHints = /female|zira|heera|neerja|swara|aria|jenny|samantha|victoria|zoya|asma|uzma|kalpana|lekha|veena|google हिन्दी|google uk english female|microsoft.*natural/i;
        const maleHints = /\bmale\b|david|mark|rishi|prabhat|ravi|asad|daniel|alex|madhur|hemant|guy|ryan|google uk english male/i;

        let pool: SpeechSynthesisVoice[] = [];
        if (hasUrduChars) {
          pool = voices.filter((v) => v.lang.toLowerCase().startsWith('ur'));
        } else if (hasHindiChars) {
          pool = voices.filter((v) => v.lang.toLowerCase().startsWith('hi'));
        } else if (hasPunjabiChars) {
          pool = voices.filter((v) => v.lang.toLowerCase().startsWith('pa'));
        } else if (looksSouthAsianRoman) {
          const southAsianEn = voices.filter(
            (v) =>
              v.lang.toLowerCase().startsWith('en-in') ||
              v.lang.toLowerCase().startsWith('en-pk') ||
              v.name.toLowerCase().includes('india')
          );
          pool = southAsianEn.length > 0 ? southAsianEn : voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
        } else {
          pool = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
        }

        const chosenVoice =
          (isMaleBase
            ? pool.find((v) => maleHints.test(v.name)) || voices.find((v) => maleHints.test(v.name))
            : pool.find((v) => femaleHints.test(v.name)) || voices.find((v) => femaleHints.test(v.name))) ||
          pool[0] ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en'));

        const emotionDelta = emotionRef.current === 'gussa' ? 0.05 : emotionRef.current === 'sad' ? -0.05 : 0;
        const speechGen = speechGenRef.current;

        setPhaseSafe('speaking');
        let finishedAll = false;
        const doneAllOnce = () => {
          if (finishedAll) return;
          finishedAll = true;
          if (utteranceSafetyTimerRef.current !== null) {
            window.clearTimeout(utteranceSafetyTimerRef.current);
            utteranceSafetyTimerRef.current = null;
          }
          if (sessionVerRef.current !== sessionVer || speechGenRef.current !== speechGen || !isOpenRef.current) {
            return;
          }
          onAllDone?.();
        };

        const speakChunkAt = (idx: number) => {
          if (
            idx >= chunks.length ||
            sessionVerRef.current !== sessionVer ||
            speechGenRef.current !== speechGen ||
            !isOpenRef.current
          ) {
            doneAllOnce();
            return;
          }
          const segment = chunks[idx];
          const utterance = new SpeechSynthesisUtterance(segment);
          if (chosenVoice) {
            utterance.voice = chosenVoice;
            utterance.lang = chosenVoice.lang;
          }
          if (persona === 'child_girl') {
            utterance.rate = 0.96;
            utterance.pitch = Math.min(1.95, Math.max(1.42, 1.62 + emotionDelta));
          } else if (persona === 'child_boy') {
            utterance.rate = 0.96;
            utterance.pitch = Math.min(1.85, Math.max(1.32, 1.48 + emotionDelta));
          } else if (persona === 'male') {
            utterance.rate = 0.94;
            utterance.pitch = Math.max(0.65, 0.78 + emotionDelta);
          } else {
            utterance.rate = 0.95;
            utterance.pitch = Math.min(1.3, 1.06 + emotionDelta);
          }

          let chunkDone = false;
          const nextChunk = () => {
            if (chunkDone) return;
            chunkDone = true;
            if (utteranceSafetyTimerRef.current !== null) {
              window.clearTimeout(utteranceSafetyTimerRef.current);
              utteranceSafetyTimerRef.current = null;
            }
            speakChunkAt(idx + 1);
          };

          utterance.onend = nextChunk;
          utterance.onerror = nextChunk;
          utteranceSafetyTimerRef.current = window.setTimeout(
            nextChunk,
            Math.max(4500, segment.length * 115)
          );
          window.speechSynthesis.speak(utterance);
        };

        speakChunkAt(0);
      } catch {
        onAllDone?.();
      }
    },
    [setPhaseSafe]
  );

  const speakWithBrowserFallback = useCallback(
    (speechText: string, sessionVer: number) => {
      const resume = () => {
        if (sessionVerRef.current !== sessionVer || !isOpenRef.current) return;
        if (!isMutedRef.current) {
          void startListeningRef.current();
        } else {
          setPhaseSafe('paused');
        }
      };
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
          window.setTimeout(() => {
            if (sessionVerRef.current === sessionVer && isOpenRef.current) {
              queueBrowserSpeechSegment(speechText, sessionVer, resume);
            }
          }, 25);
          return;
        }
      }
      queueBrowserSpeechSegment(speechText, sessionVer, resume);
    },
    [queueBrowserSpeechSegment, setPhaseSafe]
  );

  const getActivePitchShifter = useCallback((): PitchShifter24k | null => {
    const persona = voicePersonaRef.current;
    const ratio = persona === 'child_girl' ? 1.34 : persona === 'child_boy' ? 1.84 : 1.0;
    if (ratio === 1.0) {
      pitchShifterRef.current = null;
      pitchShifterPersonaRef.current = persona;
      return null;
    }
    if (!pitchShifterRef.current || pitchShifterPersonaRef.current !== persona) {
      pitchShifterRef.current = new PitchShifter24k(ratio);
      pitchShifterPersonaRef.current = persona;
    }
    return pitchShifterRef.current;
  }, []);

  const scheduleFloat32Pcm = useCallback(
    async (samples: Float32Array, sessionVer: number, speechGen: number): Promise<AudioBufferSourceNode | null> => {
      if (
        samples.length === 0 ||
        !isOpenRef.current ||
        sessionVerRef.current !== sessionVer ||
        speechGenRef.current !== speechGen
      ) {
        return null;
      }
      const ctx = await ensureAudioContext();
      if (!ctx || !isOpenRef.current || sessionVerRef.current !== sessionVer || speechGenRef.current !== speechGen) {
        return null;
      }

      const audioBuf = ctx.createBuffer(1, samples.length, 24000);
      const copyBuf = new Float32Array(samples.length);
      copyBuf.set(samples);
      audioBuf.copyToChannel(copyBuf, 0);

      if (!playbackAnalyserRef.current) {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.connect(ctx.destination);
        playbackAnalyserRef.current = analyser;
      }

      const pcmRate =
        voicePersonaRef.current === 'female' ? 0.99 : 0.98;

      const source = ctx.createBufferSource();
      source.buffer = audioBuf;
      source.playbackRate.value = pcmRate;
      source.connect(playbackAnalyserRef.current);

      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.03, nextPlayTimeRef.current);
      nextPlayTimeRef.current = startAt + audioBuf.duration / pcmRate;

      scheduledSourcesRef.current.add(source);
      source.onended = () => {
        scheduledSourcesRef.current.delete(source);
      };
      source.start(startAt);

      if (phaseRef.current !== 'speaking') {
        setPhaseSafe('speaking');
      }
      return source;
    },
    [ensureAudioContext, setPhaseSafe]
  );

  // Progressive 24kHz PCM chunk scheduler for instant gapless speaking
  const schedulePcmChunk = useCallback(
    async (base64Pcm: string, sessionVer: number, speechGen: number): Promise<AudioBufferSourceNode | null> => {
      if (!isOpenRef.current || sessionVerRef.current !== sessionVer || speechGenRef.current !== speechGen) {
        return null;
      }

      let bytes = base64ToUint8Array(base64Pcm);
      if (trailingPcmByteRef.current !== null) {
        const combined = new Uint8Array(bytes.length + 1);
        combined[0] = trailingPcmByteRef.current;
        combined.set(bytes, 1);
        bytes = combined;
        trailingPcmByteRef.current = null;
      }

      if (bytes.length % 2 === 1) {
        trailingPcmByteRef.current = bytes[bytes.length - 1];
        bytes = bytes.subarray(0, bytes.length - 1);
      }

      const sampleCount = bytes.length / 2;
      if (sampleCount === 0) return null;

      const float32 = new Float32Array(sampleCount);
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      for (let i = 0; i < sampleCount; i++) {
        float32[i] = view.getInt16(i * 2, true) / 32768;
      }

      const shifter = getActivePitchShifter();
      if (shifter) {
        const shifted = shifter.process(float32);
        if (shifted.length === 0) return null;
        return scheduleFloat32Pcm(shifted, sessionVer, speechGen);
      }

      return scheduleFloat32Pcm(float32, sessionVer, speechGen);
    },
    [getActivePitchShifter, scheduleFloat32Pcm]
  );

  const flushPitchShifterTail = useCallback(
    async (sessionVer: number, speechGen: number): Promise<AudioBufferSourceNode | null> => {
      if (!pitchShifterRef.current || speechGenRef.current !== speechGen) return null;
      const tail = pitchShifterRef.current.flush();
      if (tail.length === 0) return null;
      return scheduleFloat32Pcm(tail, sessionVer, speechGen);
    },
    [scheduleFloat32Pcm]
  );

  const processVoiceTurn = useCallback(
    async (input: { transcript?: string; audioBase64?: string; audioMimeType?: string }) => {
      const sessionVer = sessionVerRef.current;
      if (!isOpenRef.current) return;

      stopCaptureOnly();
      stopSpeakingOnly();
      setVoiceError(null);
      setPhaseSafe('thinking');
      setLiveUserLine(input.transcript || 'Listening...');
      setLiveAiLine('');

      if (!musicBedRef.current) {
        musicBedRef.current = new VoiceMusicBed();
      }
      const lowerIn = (input.transcript || '').toLowerCase();
      const isNovelOrStory = /\b(novel|noval|story|kahani|kissa|afsaana)\b/i.test(lowerIn);
      const hasPlayVerb = /\b(chalao|chala\s*do|lagao|laga\s*do|play|bajao|background)\b/i.test(lowerIn);
      const hasMediaNoun = /\b(song|gaana|gana|naat|ghazal|music|track)\b/i.test(lowerIn);
      const wantsNamedPlay = hasPlayVerb && (hasMediaNoun || (!isNovelOrStory && !/\bgame\b/i.test(lowerIn)));
      const wantsSingingMode =
        !isNovelOrStory && /\b(song|gaana|gana|gao|gaa|naat|ghazal|poetry|shayari|shair|nazm)\b/i.test(lowerIn);
      if (wantsNamedPlay && input.transcript) {
        const kind: 'song' | 'naat' | 'ghazal' | 'poetry' = lowerIn.includes('naat')
          ? 'naat'
          : lowerIn.includes('ghazal')
          ? 'ghazal'
          : 'song';
        const strippedQuery = input.transcript
          .replace(
            /\b(please|plz|koi|koyi|ek|aik|achhi|achi|achha|accha|pyari|pyara|khubsurat|best|famous|any|mjy|mujhe|mera|meri|play|chalao|chala|lagao|laga|bajao|sunao|suna|kr|kar|karo|do|de|song|gaana|gana|naat|sharif|ghazal|music|track|background|mein|me|par|pe)\b/gi,
            ' '
          )
          .replace(/\s+/g, ' ')
          .trim();
        const cleanedQuery =
          strippedQuery.length >= 2
            ? strippedQuery
            : kind === 'naat'
            ? 'Tajdar e Haram Atif Aslam'
            : kind === 'ghazal'
            ? 'Chupke Chupke Raat Din Ghulam Ali'
            : 'Pasoori Ali Sethi';
        void aiService
          .findSong(cleanedQuery, kind)
          .then((found) => {
            if (found.found && found.track && isOpenRef.current && sessionVerRef.current === sessionVer) {
              playBackgroundTrack(found.track);
              showToast(`Playing: ${found.track.title}`);
            }
          })
          .catch(() => {});
      } else if (wantsSingingMode && musicEnabledRef.current) {
        const bedStyle: MusicBedStyle = lowerIn.includes('naat')
          ? 'naat'
          : lowerIn.includes('ghazal')
          ? 'ghazal'
          : lowerIn.includes('poetry') || lowerIn.includes('shayari') || lowerIn.includes('nazm')
          ? 'poetry'
          : 'song';
        const bedMood: MusicBedMood = lowerIn.includes('naat')
          ? 'devotional'
          : lowerIn.includes('sad') || lowerIn.includes('udaas') || lowerIn.includes('ghazal')
          ? 'sad'
          : lowerIn.includes('happy') || lowerIn.includes('khush')
          ? 'happy'
          : 'romantic';
        musicBedRef.current.start(bedStyle, bedMood, true);
      }

      const abortController = new AbortController();
      streamAbortRef.current = abortController;

      let audioScheduledPromise: Promise<void> = Promise.resolve();
      const tailHolder: { node: AudioBufferSourceNode | null } = { node: null };
      let anyPcmQueued = false;
      let browserFallbackMode = false;
      let spokenOffset = 0;
      let latestPartialText = '';

      const flushBrowserFallbackSentences = (fullSoFar: string, isFinal: boolean) => {
        if (!browserFallbackMode || anyPcmQueued) return;
        const remaining = fullSoFar.slice(spokenOffset);
        if (!remaining) return;

        if (!isFinal) {
          const match = remaining.match(/^([\s\S]{8,}?[.!?۔\n])/);
          if (match) {
            const seg = match[1].trim();
            spokenOffset += match[1].length;
            if (seg) queueBrowserSpeechSegment(seg, sessionVer);
          }
        }
      };

      const turnSpeechGen = speechGenRef.current;
      let turnBookPhotos: BookPhotoItem[] = [];
      try {
        const res = await aiService.voiceTurnStream(
          {
            transcript: input.transcript,
            audioBase64: input.audioBase64,
            audioMimeType: input.audioMimeType,
            language: voiceLangRef.current,
            emotion: emotionRef.current,
            voiceName: voiceNameRef.current,
            voicePersona: voicePersonaRef.current,
            history: historyRef.current,
          },
          {
            signal: abortController.signal,
            onTranscript: (t) => {
              if (sessionVerRef.current === sessionVer) setLiveUserLine(t);
            },
            onBookPhotos: (photos) => {
              if (sessionVerRef.current === sessionVer && photos.length > 0) {
                turnBookPhotos = photos;
                setBookPhotos(photos);
              }
            },
            onTtsFallback: () => {
              if (sessionVerRef.current === sessionVer && !anyPcmQueued) {
                browserFallbackMode = true;
                if (latestPartialText) {
                  flushBrowserFallbackSentences(latestPartialText, false);
                }
              }
            },
            onTextChunk: (partial) => {
              if (sessionVerRef.current !== sessionVer) return;
              latestPartialText = partial;
              setLiveAiLine(partial);
              flushBrowserFallbackSentences(partial, false);
            },
            onAudioPcm: (b64) => {
              if (sessionVerRef.current !== sessionVer || !isOpenRef.current) return;
              anyPcmQueued = true;
              audioScheduledPromise = audioScheduledPromise.then(async () => {
                const src = await schedulePcmChunk(b64, sessionVer, turnSpeechGen);
                if (src) tailHolder.node = src;
              });
            },
          }
        );

        streamAbortRef.current = null;
        if (!isOpenRef.current || sessionVerRef.current !== sessionVer) return;

        if (res.inaudible || !res.replyText) {
          setLiveUserLine('');
          if (!isMutedRef.current) {
            void startListeningRef.current();
          } else {
            setPhaseSafe('paused');
          }
          return;
        }

        setLiveUserLine(res.userTranscript);
        setLiveAiLine(res.replyText);
        setRecentTurns((prev) => [
          ...prev.slice(-6),
          { role: 'user', text: res.userTranscript },
          { role: 'assistant', text: res.replyText },
        ]);
        appendTurnToChat(res.userTranscript, res.replyText, turnBookPhotos);

        await audioScheduledPromise;
        const flushedNode = await flushPitchShifterTail(sessionVer, turnSpeechGen);
        if (flushedNode) tailHolder.node = flushedNode;
        if (!isOpenRef.current || sessionVerRef.current !== sessionVer) return;

        const resumeListening = () => {
          if (!isOpenRef.current || sessionVerRef.current !== sessionVer) return;
          playbackAnalyserRef.current = null;
          musicBedRef.current?.stop();
          if (!isMutedRef.current) {
            void startListeningRef.current();
          } else {
            setPhaseSafe('paused');
          }
        };

        const tailSrc = tailHolder.node;
        if (anyPcmQueued && !res.ttsFallback && audioCtxRef.current) {
          setPhaseSafe('speaking');
          const remainingMs = Math.max(0, (nextPlayTimeRef.current - audioCtxRef.current.currentTime) * 1000);
          if (remainingMs < 35 || !tailSrc || !scheduledSourcesRef.current.has(tailSrc)) {
            resumeListening();
          } else {
            const prevOnEnded = tailSrc.onended;
            tailSrc.onended = (ev: Event) => {
              prevOnEnded?.call(tailSrc, ev);
              scheduledSourcesRef.current.delete(tailSrc);
              if (scheduledSourcesRef.current.size === 0) {
                resumeListening();
              }
            };
          }
        } else {
          const unspokenTail = res.replyText.slice(spokenOffset).trim();
          if (spokenOffset === 0) {
            speakWithBrowserFallback(res.cleanSpeechText || res.replyText, sessionVer);
          } else if (unspokenTail) {
            queueBrowserSpeechSegment(unspokenTail, sessionVer, resumeListening);
          } else if (typeof window !== 'undefined' && 'speechSynthesis' in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
            const waitSynthDone = window.setInterval(() => {
              if (!isOpenRef.current || sessionVerRef.current !== sessionVer) {
                window.clearInterval(waitSynthDone);
                return;
              }
              if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
                window.clearInterval(waitSynthDone);
                resumeListening();
              }
            }, 120);
          } else {
            resumeListening();
          }
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        if (!isOpenRef.current || sessionVerRef.current !== sessionVer) return;
        const msg = err instanceof Error ? err.message : 'Voice connection issue. Please try again.';
        setVoiceError(msg);
        setPhaseSafe('paused');
      }
    },
    [
      appendTurnToChat,
      flushPitchShifterTail,
      playBackgroundTrack,
      queueBrowserSpeechSegment,
      schedulePcmChunk,
      setPhaseSafe,
      showToast,
      speakWithBrowserFallback,
      stopCaptureOnly,
      stopSpeakingOnly,
    ]
  );

  const ensureMicAnalyser = useCallback(async (): Promise<MediaStream | null> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicDenied(true);
      return null;
    }
    try {
      if (!micStreamRef.current || micStreamRef.current.getTracks().every((t) => t.readyState === 'ended')) {
        micStreamRef.current = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      }
      setMicDenied(false);

      const ctx = await ensureAudioContext();
      if (ctx && micStreamRef.current && !micAnalyserRef.current) {
        const source = ctx.createMediaStreamSource(micStreamRef.current);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        micAnalyserRef.current = analyser;
      }
      return micStreamRef.current;
    } catch {
      setMicDenied(true);
      setVoiceError('Microphone access is blocked or unavailable. Allow mic access or type below to talk.');
      return null;
    }
  }, [ensureAudioContext]);

  const startMediaRecorderListening = useCallback(
    async (sessionVer: number) => {
      const stream = await ensureMicAnalyser();
      if (!stream || !isOpenRef.current || sessionVerRef.current !== sessionVer) {
        setPhaseSafe('paused');
        return;
      }

      if (typeof MediaRecorder === 'undefined') {
        setVoiceError('Live audio recording is not supported in this browser. Type below to talk.');
        setPhaseSafe('paused');
        return;
      }

      stopCaptureOnly();
      setPhaseSafe('listening');
      setLiveUserLine('Bolna shuru karein...');

      const mimeType = pickSupportedRecorderMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      const chunks: BlobPart[] = [];
      let speechHeard = false;
      let silenceStartedAt = 0;
      const startedAt = Date.now();
      const rmsBuf = new Uint8Array(64);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        if (vadIntervalRef.current !== null) {
          window.clearInterval(vadIntervalRef.current);
          vadIntervalRef.current = null;
        }
        if (!isOpenRef.current || sessionVerRef.current !== sessionVer) return;
        if (!speechHeard || chunks.length === 0) {
          if (!isMutedRef.current && phaseRef.current !== 'paused') {
            void startListeningRef.current();
          }
          return;
        }
        const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
        if (blob.size < 800) {
          if (!isMutedRef.current) void startListeningRef.current();
          return;
        }
        try {
          const base64 = await blobToBase64(blob);
          await processVoiceTurn({ audioBase64: base64, audioMimeType: mimeType || 'audio/webm' });
        } catch {
          if (!isMutedRef.current) void startListeningRef.current();
        }
      };

      recorder.start(150);

      vadIntervalRef.current = window.setInterval(() => {
        if (!isOpenRef.current || sessionVerRef.current !== sessionVer || recorder.state !== 'recording') {
          return;
        }
        const elapsed = Date.now() - startedAt;
        if (micAnalyserRef.current) {
          micAnalyserRef.current.getByteTimeDomainData(rmsBuf);
          let sumSq = 0;
          for (let i = 0; i < rmsBuf.length; i++) {
            const v = (rmsBuf[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / rmsBuf.length);
          if (rms > 0.024) {
            speechHeard = true;
            silenceStartedAt = 0;
            setLiveUserLine('Sun raha hoon...');
          } else if (speechHeard) {
            if (!silenceStartedAt) silenceStartedAt = Date.now();
            // Balanced 680ms silence trigger so full sentences are heard cleanly without cutting off pauses
            if (Date.now() - silenceStartedAt > 680) {
              recorder.stop();
              return;
            }
          }
        }
        if (!speechHeard && elapsed > 8000) {
          recorder.stop();
        } else if (elapsed > 15000) {
          speechHeard = true;
          recorder.stop();
        }
      }, 60);
    },
    [ensureMicAnalyser, processVoiceTurn, setPhaseSafe, stopCaptureOnly]
  );

  const startListening = useCallback(async () => {
    const sessionVer = sessionVerRef.current;
    if (!isOpenRef.current || isMutedRef.current) {
      setPhaseSafe('paused');
      return;
    }

    stopSpeakingOnly();
    stopCaptureOnly();
    setVoiceError(null);

    const stream = await ensureMicAnalyser();
    if (!stream || !isOpenRef.current || sessionVerRef.current !== sessionVer) {
      setPhaseSafe('paused');
      return;
    }

    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor || speechRecBlockedRef.current) {
      await startMediaRecorderListening(sessionVer);
      return;
    }

    try {
      const rec = new RecognitionCtor();
      recognitionRef.current = rec;
      const langEntry = VOICE_LANGUAGES.find((l) => l.id === voiceLangRef.current);
      rec.lang = langEntry?.bcp47 || 'en-IN';
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let finalCaptured = '';
      let latestInterim = '';
      let handledEnd = false;

      setPhaseSafe('listening');
      setLiveUserLine('');

      const commitSpokenText = (textToSubmit: string) => {
        if (handledEnd || !isOpenRef.current || sessionVerRef.current !== sessionVer) return;
        const clean = textToSubmit.trim();
        if (!clean) return;
        handledEnd = true;
        if (speechSettleTimerRef.current !== null) {
          window.clearTimeout(speechSettleTimerRef.current);
          speechSettleTimerRef.current = null;
        }
        try {
          rec.stop();
        } catch {
          // Ignore stop error
        }
        void processVoiceTurn({ transcript: clean });
      };

      rec.onresult = (event) => {
        if (!isOpenRef.current || sessionVerRef.current !== sessionVer || handledEnd) return;
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i]?.[0]?.transcript || '';
          if (event.results[i]?.isFinal) {
            finalCaptured += (finalCaptured ? ' ' : '') + piece.trim();
          } else {
            interim += piece;
          }
        }
        latestInterim = interim.trim();
        const combined = [finalCaptured, latestInterim].filter(Boolean).join(' ').trim();
        if (combined) setLiveUserLine(combined);

        if (finalCaptured.trim()) {
          commitSpokenText(combined);
          return;
        }

        // 720ms pause commit so natural mid-sentence pauses aren't cut short while staying snappy
        if (combined) {
          if (speechSettleTimerRef.current !== null) {
            window.clearTimeout(speechSettleTimerRef.current);
          }
          speechSettleTimerRef.current = window.setTimeout(() => {
            commitSpokenText(combined);
          }, 720);
        }
      };

      rec.onerror = (evt) => {
        if (!isOpenRef.current || sessionVerRef.current !== sessionVer) return;
        const code = evt?.error || '';
        if (code === 'not-allowed' || code === 'audio-capture') {
          handledEnd = true;
          setMicDenied(true);
          setVoiceError('Microphone access was denied. Allow mic permission or type below.');
          setPhaseSafe('paused');
          return;
        }
        if (code === 'network' || code === 'service-not-allowed' || code === 'language-not-supported') {
          handledEnd = true;
          speechRecBlockedRef.current = true;
          void startMediaRecorderListening(sessionVer);
        }
      };

      rec.onend = () => {
        if (handledEnd || !isOpenRef.current || sessionVerRef.current !== sessionVer) return;
        const combined = [finalCaptured, latestInterim].filter(Boolean).join(' ').trim();
        if (combined) {
          commitSpokenText(combined);
          return;
        }
        if (!isMutedRef.current && phaseRef.current === 'listening') {
          fallbackTurnTimerRef.current = window.setTimeout(() => {
            if (isOpenRef.current && sessionVerRef.current === sessionVer && !isMutedRef.current) {
              void startListeningRef.current();
            }
          }, 160);
        }
      };

      rec.start();
    } catch {
      speechRecBlockedRef.current = true;
      await startMediaRecorderListening(sessionVer);
    }
  }, [
    ensureMicAnalyser,
    processVoiceTurn,
    setPhaseSafe,
    startMediaRecorderListening,
    stopCaptureOnly,
    stopSpeakingOnly,
  ]);

  startListeningRef.current = startListening;

  const startLiveSession = useCallback(async () => {
    const sessionVer = sessionVerRef.current;
    if (!isOpenRef.current || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      void startListeningRef.current();
      return;
    }
    if (liveDisabledRef.current) {
      void startListeningRef.current();
      return;
    }

    stopLivePipeline();
    stopCaptureOnly();
    stopSpeakingOnly();
    setVoiceError(null);
    setPhaseSafe('thinking');
    setLiveAiLine('Connecting live voice...');

    const stream = await ensureMicAnalyser();
    if (!isOpenRef.current || sessionVerRef.current !== sessionVer) return;
    await ensureAudioContext();

    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProto}//${window.location.host}/ws/voice-live?persona=${encodeURIComponent(
      voicePersonaRef.current
    )}&language=${encodeURIComponent(voiceLangRef.current)}&emotion=${encodeURIComponent(emotionRef.current)}`;

    let settledReady = false;
    const ws = new WebSocket(wsUrl);
    liveWsRef.current = ws;
    liveModeActiveRef.current = true;

    const triggerFallbackToSse = () => {
      if (!isOpenRef.current || sessionVerRef.current !== sessionVer) return;
      liveDisabledRef.current = true;
      stopLivePipeline();
      setLiveAiLine('Bol kar baat karein — main sun raha hoon.');
      if (!isMutedRef.current) {
        void startListeningRef.current();
      } else {
        setPhaseSafe('paused');
      }
    };

    const readyWatchdog = window.setTimeout(() => {
      if (!settledReady && sessionVerRef.current === sessionVer && isOpenRef.current) {
        triggerFallbackToSse();
      }
    }, 7500);

    const startMicPcmStreaming = async () => {
      if (!stream || !isOpenRef.current || sessionVerRef.current !== sessionVer) return;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      let inCtx: AudioContext;
      try {
        inCtx = new AudioCtx({ sampleRate: 16000 });
      } catch {
        inCtx = new AudioCtx();
      }
      if (inCtx.state === 'suspended') {
        try {
          await inCtx.resume();
        } catch {
          // Ignore
        }
      }
      inputAudioCtxRef.current = inCtx;

      const source = inCtx.createMediaStreamSource(stream);
      const processor = inCtx.createScriptProcessor(2048, 1, 1);
      const silentGain = inCtx.createGain();
      silentGain.gain.value = 0;

      processor.onaudioprocess = (ev) => {
        if (
          !isOpenRef.current ||
          sessionVerRef.current !== sessionVer ||
          isMutedRef.current ||
          !liveReadyRef.current ||
          !liveWsRef.current ||
          liveWsRef.current.readyState !== WebSocket.OPEN
        ) {
          return;
        }
        const channelData = ev.inputBuffer.getChannelData(0);
        // Self-echo gate while ERROREX is playing audio so speaker playback (especially high Child Boy voice)
        // never triggers false VAD interruptions; deliberate louder close-mic speech (rms >= 0.08) still barges in.
        if (phaseRef.current === 'speaking' && scheduledSourcesRef.current.size > 0) {
          let sumSq = 0;
          for (let i = 0; i < channelData.length; i += 4) {
            sumSq += channelData[i] * channelData[i];
          }
          const rms = Math.sqrt(sumSq / (channelData.length / 4));
          if (rms < 0.08) {
            return;
          }
        }
        const b64 = downsampleFloat32ToInt16Base6416k(channelData, inCtx.sampleRate);
        liveWsRef.current.send(JSON.stringify({ type: 'audio', data: b64 }));
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inCtx.destination);
      micProcessorRef.current = processor;
      micSilentGainRef.current = silentGain;
    };

    ws.onmessage = (event) => {
      if (!isOpenRef.current || sessionVerRef.current !== sessionVer) return;
      let msg: {
        type?: string;
        data?: string;
        text?: string;
        reason?: string;
        track?: BackgroundTrackInfo;
        photos?: BookPhotoItem[];
        active?: boolean;
        style?: MusicBedStyle;
        mood?: MusicBedMood;
      };
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }

      if (msg.type === 'ready') {
        settledReady = true;
        window.clearTimeout(readyWatchdog);
        liveReadyRef.current = true;
        if (historyRef.current.length > 0) {
          ws.send(JSON.stringify({ type: 'init', history: historyRef.current }));
        }
        setLiveAiLine(
          !stream
            ? 'Mic unavailable — tap keyboard below to type & hear ERROREX!'
            : 'Bol kar baat karein — main sun raha hoon.'
        );
        setPhaseSafe(isMutedRef.current || !stream ? 'paused' : 'listening');
        void startMicPcmStreaming();
      } else if (msg.type === 'playTrack' && msg.track) {
        musicBedRef.current?.stop();
        playBackgroundTrack(msg.track);
        showToast(`Playing: ${msg.track.title}`);
      } else if (msg.type === 'bookPhotos' && Array.isArray(msg.photos) && msg.photos.length > 0) {
        liveTurnPhotosRef.current = msg.photos;
        setBookPhotos(msg.photos);
      } else if (msg.type === 'musicBed') {
        if (!musicBedRef.current) {
          musicBedRef.current = new VoiceMusicBed();
        }
        if (msg.active && musicEnabledRef.current) {
          musicBedRef.current.start(msg.style || 'song', msg.mood || 'romantic', true);
        } else {
          musicBedRef.current.stop();
        }
      } else if (msg.type === 'inputTranscript' && msg.text) {
        const nextUser = (liveUserTurnTextRef.current + msg.text).trim();
        liveUserTurnTextRef.current = liveUserTurnTextRef.current + msg.text;
        setLiveUserLine(nextUser);
      } else if (msg.type === 'outputTranscript' && msg.text) {
        const nextAi = (liveAiTurnTextRef.current + msg.text).trim();
        liveAiTurnTextRef.current = liveAiTurnTextRef.current + msg.text;
        setLiveAiLine(nextAi);
      } else if (msg.type === 'audio' && msg.data) {
        if (liveTurnEndTimerRef.current !== null) {
          window.clearTimeout(liveTurnEndTimerRef.current);
          liveTurnEndTimerRef.current = null;
        }
        const chunkData = msg.data;
        const speechGen = speechGenRef.current;
        liveAudioQueueRef.current = liveAudioQueueRef.current.then(async () => {
          await schedulePcmChunk(chunkData, sessionVer, speechGen);
        });
      } else if (msg.type === 'interrupted') {
        stopSpeakingOnly();
        liveAiTurnTextRef.current = '';
        setPhaseSafe(isMutedRef.current || !micStreamRef.current ? 'paused' : 'listening');
      } else if (msg.type === 'turnComplete') {
        const speechGen = speechGenRef.current;
        liveAudioQueueRef.current = liveAudioQueueRef.current.then(async () => {
          await flushPitchShifterTail(sessionVer, speechGen);
        });
        const finalUser = liveUserTurnTextRef.current.trim() || 'Voice message';
        const finalAi = liveAiTurnTextRef.current.trim();
        const turnPhotos = liveTurnPhotosRef.current;
        if (finalAi) {
          setRecentTurns((prev) => [
            ...prev.slice(-6),
            { role: 'user', text: finalUser },
            { role: 'assistant', text: finalAi },
          ]);
          appendTurnToChat(finalUser, finalAi, turnPhotos);
        }
        liveUserTurnTextRef.current = '';
        liveAiTurnTextRef.current = '';
        liveTurnPhotosRef.current = [];

        const scheduleEndCheck = () => {
          if (!isOpenRef.current || sessionVerRef.current !== sessionVer) return;
          const remainingMs = audioCtxRef.current
            ? Math.max(0, (nextPlayTimeRef.current - audioCtxRef.current.currentTime) * 1000)
            : 0;
          if (scheduledSourcesRef.current.size > 0 || remainingMs > 40) {
            liveTurnEndTimerRef.current = window.setTimeout(
              scheduleEndCheck,
              Math.max(160, Math.min(remainingMs + 140, 8000))
            );
            return;
          }
          playbackAnalyserRef.current = null;
          musicBedRef.current?.stop();
          setPhaseSafe(isMutedRef.current || !micStreamRef.current ? 'paused' : 'listening');
        };

        void liveAudioQueueRef.current.then(() => {
          scheduleEndCheck();
        });
      } else if (msg.type === 'fallback') {
        window.clearTimeout(readyWatchdog);
        ws.onclose = null;
        ws.onerror = null;
        triggerFallbackToSse();
      } else if (msg.type === 'closed') {
        window.clearTimeout(readyWatchdog);
        ws.onclose = null;
        ws.onerror = null;
        if (!settledReady) {
          triggerFallbackToSse();
        } else if (liveModeActiveRef.current) {
          liveReadyRef.current = false;
          if (!isMutedRef.current) {
            window.setTimeout(() => {
              if (sessionVerRef.current === sessionVer && isOpenRef.current && liveModeActiveRef.current && !isMutedRef.current) {
                void startLiveSessionRef.current();
              }
            }, 250);
          } else {
            setPhaseSafe('paused');
          }
        }
      }
    };

    ws.onerror = () => {
      window.clearTimeout(readyWatchdog);
      if (!settledReady) {
        ws.onclose = null;
        triggerFallbackToSse();
      }
    };

    ws.onclose = () => {
      window.clearTimeout(readyWatchdog);
      if (sessionVerRef.current !== sessionVer || !isOpenRef.current) return;
      if (!settledReady) {
        triggerFallbackToSse();
      } else if (liveModeActiveRef.current) {
        liveReadyRef.current = false;
        if (!isMutedRef.current) {
          window.setTimeout(() => {
            if (sessionVerRef.current === sessionVer && isOpenRef.current && liveModeActiveRef.current && !isMutedRef.current) {
              void startLiveSessionRef.current();
            }
          }, 300);
        } else {
          setPhaseSafe('paused');
        }
      }
    };
  }, [
    appendTurnToChat,
    ensureAudioContext,
    ensureMicAnalyser,
    flushPitchShifterTail,
    playBackgroundTrack,
    schedulePcmChunk,
    setPhaseSafe,
    showToast,
    stopCaptureOnly,
    stopLivePipeline,
    stopSpeakingOnly,
  ]);

  const startLiveSessionRef = useRef(startLiveSession);
  startLiveSessionRef.current = startLiveSession;

  const cleanupAllAudioRef = useRef(cleanupAllAudio);
  cleanupAllAudioRef.current = cleanupAllAudio;

  // Open / close lifecycle
  useEffect(() => {
    isOpenRef.current = isVoiceModeOpen;
    if (isVoiceModeOpen) {
      sessionVerRef.current += 1;
      isMutedRef.current = false;
      liveDisabledRef.current = false;
      setIsMuted(false);
      setVoiceError(null);
      setLiveUserLine('');
      setLiveAiLine('Connecting live voice...');
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.getVoices();
      }
      void startLiveSessionRef.current();
    } else {
      cleanupAllAudioRef.current();
      setPhaseSafe('idle');
    }
    return () => {
      if (isVoiceModeOpen) {
        cleanupAllAudioRef.current();
      }
    };
  }, [isVoiceModeOpen, setPhaseSafe]);

  // Escape key closes Voice Mode cleanly
  useEffect(() => {
    if (!isVoiceModeOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVoiceModeOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVoiceModeOpen, setVoiceModeOpen]);

  if (!isVoiceModeOpen) return null;

  const reconnectIfLive = () => {
    liveDisabledRef.current = false;
    liveModeActiveRef.current = true;
    sessionVerRef.current += 1;
    void startLiveSessionRef.current();
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (liveModeActiveRef.current && !liveDisabledRef.current) {
      if (nextMuted) {
        stopSpeakingOnly();
        setPhaseSafe('paused');
      } else if (!liveReadyRef.current || !liveWsRef.current || liveWsRef.current.readyState !== WebSocket.OPEN) {
        sessionVerRef.current += 1;
        void startLiveSessionRef.current();
      } else {
        setPhaseSafe('listening');
      }
      return;
    }
    if (nextMuted) {
      sessionVerRef.current += 1;
      stopCaptureOnly();
      stopSpeakingOnly();
      setPhaseSafe('paused');
    } else {
      sessionVerRef.current += 1;
      void startListening();
    }
  };

  const handleCenterTap = () => {
    if (liveModeActiveRef.current && !liveDisabledRef.current) {
      if (!liveReadyRef.current || !liveWsRef.current || liveWsRef.current.readyState !== WebSocket.OPEN) {
        isMutedRef.current = false;
        setIsMuted(false);
        sessionVerRef.current += 1;
        void startLiveSessionRef.current();
        return;
      }
      if (phase === 'speaking') {
        stopSpeakingOnly();
        isMutedRef.current = false;
        setIsMuted(false);
        setPhaseSafe('listening');
      } else if (phase === 'paused' || phase === 'idle') {
        isMutedRef.current = false;
        setIsMuted(false);
        setPhaseSafe('listening');
      }
      return;
    }
    if (phase === 'speaking') {
      sessionVerRef.current += 1;
      stopSpeakingOnly();
      isMutedRef.current = false;
      setIsMuted(false);
      void startListening();
      return;
    }
    if (phase === 'listening' && recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
      return;
    }
    if (phase === 'paused' || phase === 'idle') {
      isMutedRef.current = false;
      setIsMuted(false);
      sessionVerRef.current += 1;
      void startListening();
    }
  };

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const txt = typedFallback.trim();
    if (!txt || phase === 'thinking') return;
    setTypedFallback('');
    if (
      liveModeActiveRef.current &&
      liveReadyRef.current &&
      liveWsRef.current &&
      liveWsRef.current.readyState === WebSocket.OPEN
    ) {
      liveUserTurnTextRef.current = txt;
      setLiveUserLine(txt);
      liveAiTurnTextRef.current = '';
      setPhaseSafe('thinking');
      liveWsRef.current.send(JSON.stringify({ type: 'text', text: txt }));
      return;
    }
    sessionVerRef.current += 1;
    void processVoiceTurn({ transcript: txt });
  };

  const logoScale =
    phase === 'speaking'
      ? 1 + energy * 0.18
      : phase === 'listening'
      ? 1 + energy * 0.14
      : phase === 'thinking'
      ? 1.04
      : 1;

  const haloScale =
    phase === 'speaking'
      ? 1.15 + energy * 0.55
      : phase === 'listening'
      ? 1.08 + energy * 0.42
      : phase === 'thinking'
      ? 1.12
      : 1;

  const statusText =
    phase === 'listening'
      ? 'Listening...'
      : phase === 'thinking'
      ? 'Thinking...'
      : phase === 'speaking'
      ? 'ERROREX is speaking...'
      : 'Paused — Tap logo or Mic to speak';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="ERROREX Voice Mode"
    >
      {/* Full-screen ambient radiant aura */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, color-mix(in srgb, var(--accent-glow) 34%, transparent) 0%, transparent 58%)',
          opacity: phase === 'paused' ? 0.35 : 0.7 + energy * 0.3,
          transition: 'opacity 180ms ease',
        }}
        aria-hidden="true"
      />

      {/* Top Voice Controls Bar */}
      <header
        className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-6 border-b"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <ErrorexLogoMark size={28} />
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-wider truncate">ERROREX VOICE</p>
          </div>
          <LivePenMotion active={phase === 'speaking' || phase === 'thinking'} size="sm" />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={voiceLang}
            onChange={(e) => {
              const val = e.target.value as VoiceLangOption;
              setVoiceLang(val);
              voiceLangRef.current = val;
              speechRecBlockedRef.current = false;
              showToast(`Language: ${val}`);
              if (liveModeActiveRef.current && !liveDisabledRef.current) {
                reconnectIfLive();
              } else if (phase === 'listening') {
                sessionVerRef.current += 1;
                void startListening();
              }
            }}
            aria-label="Voice language"
            className="h-9 rounded-xl border px-2.5 text-xs font-medium outline-none accent-ring-focus"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {VOICE_LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>

          <select
            value={emotion}
            onChange={(e) => {
              const val = e.target.value as ChatEmotionMode;
              setEmotion(val);
              emotionRef.current = val;
              reconnectIfLive();
            }}
            aria-label="Voice mood"
            className="h-9 rounded-xl border px-2.5 text-xs font-medium outline-none accent-ring-focus cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {VOICE_EMOTIONS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.emoji} {m.label}
              </option>
            ))}
          </select>

          <select
            value={voicePersona}
            onChange={(e) => {
              const val = e.target.value as VoicePersonaOption;
              const opt = VOICE_PERSONAS.find((p) => p.id === val) || VOICE_PERSONAS[0];
              setVoicePersona(opt.id);
              voicePersonaRef.current = opt.id;
              setVoiceName(opt.geminiVoice);
              voiceNameRef.current = opt.geminiVoice;
              showToast(`Voice: ${opt.label}`);
              reconnectIfLive();
            }}
            aria-label="Select voice persona"
            className="h-9 rounded-xl border px-2.5 text-xs font-medium outline-none accent-ring-focus cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {VOICE_PERSONAS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.emoji} {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              const next = !musicEnabled;
              setMusicEnabled(next);
              musicEnabledRef.current = next;
              if (!next) {
                musicBedRef.current?.stop();
              }
              showToast(next ? 'Musical accompaniment on' : 'Musical accompaniment muted');
            }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors accent-ring-focus cursor-pointer"
            style={{
              backgroundColor: musicEnabled ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: musicEnabled ? 'var(--accent)' : 'var(--border-hairline)',
              color: musicEnabled ? 'var(--accent)' : 'var(--text-secondary)',
            }}
            title="Toggle singing music accompaniment"
            aria-label="Toggle singing music accompaniment"
          >
            <Music className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowCaptions((p) => !p)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors accent-ring-focus cursor-pointer"
            style={{
              backgroundColor: showCaptions ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: showCaptions ? 'var(--accent)' : 'var(--border-hairline)',
              color: showCaptions ? 'var(--accent)' : 'var(--text-secondary)',
            }}
            title="Toggle live captions"
            aria-label="Toggle live captions"
          >
            <Captions className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setVoiceModeOpen(false)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors accent-ring-focus"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
            aria-label="Close voice mode"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Center Stage: Full-Page ERROREX Logo Presence */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-4 text-center overflow-y-auto">
        <button
          type="button"
          onClick={handleCenterTap}
          className="group relative flex h-56 w-56 sm:h-64 sm:w-64 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-[var(--accent)] cursor-pointer"
          aria-label={phase === 'speaking' ? 'Tap to interrupt ERROREX' : 'Tap to speak'}
          title={phase === 'speaking' ? 'Tap to interrupt' : 'Tap to speak or send'}
        >
          {/* Outer voice-reactive luminous ripple */}
          <span
            className="pointer-events-none absolute inset-3 rounded-full"
            style={{
              background: 'radial-gradient(circle, var(--accent-glow) 0%, transparent 68%)',
              transform: `scale(${haloScale})`,
              opacity: phase === 'paused' ? 0.2 : 0.48 + energy * 0.42,
              transition: 'transform 110ms ease-out, opacity 140ms ease-out',
            }}
          />

          {/* Concentric animated kinetic rings around ERROREX logo */}
          <svg
            viewBox="0 0 240 240"
            className="pointer-events-none absolute inset-0 h-full w-full"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="120"
              cy="120"
              r="108"
              stroke="var(--accent)"
              strokeOpacity={phase === 'paused' ? '0.2' : '0.45'}
              strokeWidth="1.2"
              strokeDasharray="8 10"
              className="live-sync-orbit"
            />
            <circle
              cx="120"
              cy="120"
              r="88"
              stroke="var(--accent-highlight)"
              strokeOpacity={phase === 'paused' ? '0.22' : '0.55'}
              strokeWidth="1.5"
              strokeDasharray="34 42"
              strokeLinecap="round"
              className="live-sync-orbit-reverse"
            />
            <circle
              cx="120"
              cy="120"
              r={68 + energy * 10}
              stroke="var(--accent)"
              strokeOpacity={phase === 'speaking' || phase === 'listening' ? '0.5' : '0.18'}
              strokeWidth={phase === 'speaking' ? '2.2' : '1.2'}
            />
          </svg>

          {/* Proper ERROREX Logo centerpiece */}
          <div
            className="relative z-10 flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-3xl border shadow-2xl"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'color-mix(in srgb, var(--accent) 55%, var(--border-strong))',
              boxShadow: '0 0 42px -6px var(--accent-glow)',
              transform: `scale(${logoScale})`,
              transition: 'transform 110ms ease-out',
            }}
          >
            <ErrorexLogoMark size={84} />
          </div>
        </button>

        {/* Brand Wordmark + Live Voice Status */}
        <div className="mt-3 space-y-1.5">
          <h2 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-wide shine-text">
            ERROREX AI
          </h2>
          <div
            className="flex items-center justify-center gap-2 text-xs sm:text-sm font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            {phase === 'speaking' ? (
              <Volume2 className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            ) : (
              <AudioLines
                className="h-4 w-4"
                style={{ color: phase === 'paused' ? 'var(--text-muted)' : 'var(--accent)' }}
              />
            )}
            <span>{statusText}</span>
          </div>
        </div>

        {/* Live Captions & Spoken Transcript */}
        {showCaptions && (
          <div className="mt-5 w-full max-w-xl space-y-2.5">
            {liveUserLine && (
              <p
                className="mx-auto max-w-lg text-xs sm:text-sm italic leading-relaxed"
                style={{ color: 'var(--text-muted)' }}
              >
                You: &ldquo;{liveUserLine}&rdquo;
              </p>
            )}
            {liveAiLine && (
              <p
                className="mx-auto max-w-xl text-sm sm:text-base font-medium leading-relaxed"
                style={{ color: 'var(--text-primary)' }}
              >
                {liveAiLine}
              </p>
            )}
            {recentTurns.length > 2 && (
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {Math.floor(recentTurns.length / 2)} voice turns synced to your chat
              </p>
            )}
          </div>
        )}

        {bookPhotos.length > 0 && (
          <div
            className="mt-4 w-full max-w-2xl rounded-2xl border p-3 text-left"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Reference Photo{bookPhotos.length > 1 ? 's' : ''}</span>
              </div>
              <button
                type="button"
                onClick={() => setBookPhotos([])}
                className="inline-flex h-6 w-6 items-center justify-center rounded-lg border transition-colors cursor-pointer"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-muted)',
                }}
                aria-label="Close book photos"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {bookPhotos.map((book) => (
                <a
                  key={book.imageUrl}
                  href={book.infoUrl || book.imageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-2.5 rounded-xl border p-2 transition-colors hover:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <img
                    src={book.imageUrl}
                    alt={book.title}
                    referrerPolicy="no-referrer"
                    className="h-20 w-14 shrink-0 rounded-lg object-cover border"
                    style={{ borderColor: 'var(--border-hairline)' }}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className="line-clamp-2 text-xs font-semibold leading-snug"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {book.title}
                    </p>
                    <p
                      className="mt-0.5 truncate text-[11px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {book.author}
                    </p>
                    <div
                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium"
                      style={{ color: 'var(--accent)' }}
                    >
                      <span>{book.source}</span>
                      <ExternalLink className="h-2.5 w-2.5" />
                    </div>
                  </div>
                </a>
              ))}
            </div>
          </div>
        )}

        {voiceError && (
          <div
            className="mt-4 max-w-md rounded-xl border px-4 py-2.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
            role="alert"
          >
            {voiceError}
          </div>
        )}
      </main>

      {/* Bottom ChatGPT-style Voice Controls & Mic-Denied Text Fallback */}
      <footer className="relative z-10 px-4 pb-6 pt-3 sm:px-8">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-3">
          {(micDenied || showTypedBar) && (
            <form onSubmit={handleTypedSubmit} className="flex w-full items-center gap-2">
              <input
                type="text"
                value={typedFallback}
                onChange={(e) => setTypedFallback(e.target.value)}
                placeholder="Type message or song/naat name to hear ERROREX..."
                className="h-11 flex-1 rounded-xl border px-3.5 text-sm outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                disabled={phase === 'thinking' || !typedFallback.trim()}
                className="shine-btn inline-flex h-11 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Speak</span>
              </button>
            </form>
          )}

          <div className="flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => setShowTypedBar((p) => !p)}
              className="inline-flex h-12 w-12 items-center justify-center rounded-full border transition-transform hover:scale-105 accent-ring-focus"
              style={{
                backgroundColor: showTypedBar ? 'var(--accent-soft)' : 'var(--bg-surface)',
                borderColor: showTypedBar ? 'var(--accent)' : 'var(--border-hairline)',
                color: showTypedBar ? 'var(--accent)' : 'var(--text-secondary)',
              }}
              aria-label="Toggle keyboard input"
              title="Type message or song name"
            >
              <Keyboard className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              className="inline-flex h-14 w-14 items-center justify-center rounded-full border transition-transform hover:scale-105 accent-ring-focus"
              style={{
                backgroundColor: isMuted ? 'var(--bg-surface)' : 'var(--accent-soft)',
                borderColor: isMuted ? 'var(--border-strong)' : 'var(--accent)',
                color: isMuted ? 'var(--text-secondary)' : 'var(--accent)',
              }}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              title={isMuted ? 'Unmute mic' : 'Mute mic'}
            >
              {isMuted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
            </button>

            <button
              type="button"
              onClick={() => setVoiceModeOpen(false)}
              className="inline-flex h-14 w-14 items-center justify-center rounded-full border transition-transform hover:scale-105 accent-ring-focus"
              style={{
                backgroundColor: '#dc2626',
                borderColor: '#ef4444',
                color: '#ffffff',
              }}
              aria-label="End voice conversation"
              title="End voice chat"
            >
              <X className="h-6 w-6" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
