import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Layers,
  Play,
  Plus,
  Square,
  X,
} from 'lucide-react';
import {
  SAMPLE_DIALOGUE_SCRIPT,
  SAMPLE_SINGLE_SCRIPT,
  TONE_PRESETS,
} from './data/presets';
import { ScriptComposer } from './components/ScriptComposer';
import { SceneCard } from './components/SceneCard';
import { TopBar } from './components/TopBar';
import { VoiceInspector } from './components/VoiceInspector';
import type {
  PersistedStudioState,
  SceneItem,
  StudioMode,
  StudioSettings,
  SynthesizeApiResponse,
  TonePreset,
} from './types/studio';
import {
  assembleSceneAudio,
  decodeTtsAudioSegment,
  getAudioContext,
  mergeScenesToMasterWav,
  type StitchPart,
} from './utils/audioEngine';
import {
  formatTimecode,
  parsePauseTokens,
  splitScriptIntoScenes,
} from './utils/scriptParser';

const STORAGE_KEY = 'cadence_studio_state_v1';

const DEFAULT_SETTINGS: StudioSettings = {
  mode: 'single',
  singleVoice: TONE_PRESETS[0].recommendedSingleVoice,
  speakerAVoice: TONE_PRESETS[0].recommendedSpeakerAVoice,
  speakerBVoice: TONE_PRESETS[0].recommendedSpeakerBVoice,
  deliveryStyle: TONE_PRESETS[0].deliveryStyle,
  activePresetId: TONE_PRESETS[0].id,
};

function createEmptyScene(title: string, text: string, id?: string): SceneItem {
  return {
    id: id || `scene-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    text,
    status: 'idle',
    progressMessage: '',
    errorMessage: null,
    modelsUsed: [],
    fallbackOccurred: false,
    isDirty: false,
    durationSec: null,
    waveformPeaks: [],
    pauseRegions: [],
    pcmSamples: null,
    audioBuffer: null,
    wavBlob: null,
    wavUrl: null,
  };
}

function loadPersistedState(): {
  settings: StudioSettings;
  masterScript: string;
  scenes: SceneItem[];
} {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { settings: DEFAULT_SETTINGS, masterScript: '', scenes: [] };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedStudioState>;
    const settings: StudioSettings = {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings ?? {}),
    };
    const masterScript = typeof parsed.masterScript === 'string' ? parsed.masterScript : '';
    const scenes: SceneItem[] = Array.isArray(parsed.scenes)
      ? parsed.scenes.map((s, idx) => ({
          ...createEmptyScene(
            s.title || `Scene ${String(idx + 1).padStart(2, '0')}`,
            typeof s.text === 'string' ? s.text : '',
            s.id
          ),
          modelsUsed: Array.isArray(s.modelsUsed) ? s.modelsUsed : [],
          fallbackOccurred: Boolean(s.fallbackOccurred),
        }))
      : [];
    return { settings, masterScript, scenes };
  } catch {
    return { settings: DEFAULT_SETTINGS, masterScript: '', scenes: [] };
  }
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warning';
}

export default function App() {
  const initial = useMemo(() => loadPersistedState(), []);

  const [settings, setSettings] = useState<StudioSettings>(initial.settings);
  const [masterScript, setMasterScript] = useState<string>(initial.masterScript);
  const [scenes, setScenes] = useState<SceneItem[]>(initial.scenes);
  const [activeSection, setActiveSection] = useState<'script' | 'scenes' | 'presets'>('script');
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [isMerging, setIsMerging] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Playback state (single active AudioBufferSourceNode across all scenes)
  const [playingSceneId, setPlayingSceneId] = useState<string | null>(null);
  const [playbackTimes, setPlaybackTimes] = useState<Record<string, number>>({});

  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playbackMetaRef = useRef<{
    sceneId: string;
    startedAtCtxTime: number;
    startOffsetSec: number;
    durationSec: number;
  } | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const batchAbortRef = useRef<AbortController | null>(null);
  const scenesRef = useRef<SceneItem[]>(scenes);
  const settingsRef = useRef<StudioSettings>(settings);

  scenesRef.current = scenes;
  settingsRef.current = settings;

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4200);
  }, []);

  // Auto-save settings, master script, and scene texts locally in browser
  useEffect(() => {
    const payload: PersistedStudioState = {
      version: 1,
      settings,
      masterScript,
      scenes: scenes.map((s) => ({
        id: s.id,
        title: s.title,
        text: s.text,
        modelsUsed: s.modelsUsed,
        fallbackOccurred: s.fallbackOccurred,
      })),
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [settings, masterScript, scenes]);

  // Cleanup audio URLs and active playback on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
      try {
        activeSourceRef.current?.stop();
      } catch {
        // Ignore
      }
      scenesRef.current.forEach((s) => {
        if (s.wavUrl) URL.revokeObjectURL(s.wavUrl);
      });
    };
  }, []);

  const stopPlayback = useCallback((resetOffset = false) => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    const meta = playbackMetaRef.current;
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.onended = null;
        activeSourceRef.current.stop();
        activeSourceRef.current.disconnect();
      } catch {
        // Already stopped
      }
      activeSourceRef.current = null;
    }

    if (meta) {
      const ctx = getAudioContext();
      const elapsed = Math.min(
        meta.durationSec,
        Math.max(0, meta.startOffsetSec + (ctx.currentTime - meta.startedAtCtxTime))
      );
      setPlaybackTimes((prev) => ({
        ...prev,
        [meta.sceneId]: resetOffset ? 0 : elapsed,
      }));
      playbackMetaRef.current = null;
    }

    setPlayingSceneId(null);
  }, []);

  const startPlayback = useCallback(
    (sceneId: string, offsetSec: number) => {
      const scene = scenesRef.current.find((s) => s.id === sceneId);
      if (!scene?.audioBuffer || !scene.durationSec) return;

      stopPlayback(false);

      const ctx = getAudioContext();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const clampedOffset =
        offsetSec >= scene.durationSec - 0.05 ? 0 : Math.max(0, offsetSec);

      const source = ctx.createBufferSource();
      source.buffer = scene.audioBuffer;
      source.connect(ctx.destination);

      const startedAtCtxTime = ctx.currentTime;
      playbackMetaRef.current = {
        sceneId,
        startedAtCtxTime,
        startOffsetSec: clampedOffset,
        durationSec: scene.durationSec,
      };
      activeSourceRef.current = source;
      setPlayingSceneId(sceneId);

      source.onended = () => {
        if (activeSourceRef.current === source) {
          activeSourceRef.current = null;
          playbackMetaRef.current = null;
          if (rafIdRef.current !== null) {
            cancelAnimationFrame(rafIdRef.current);
            rafIdRef.current = null;
          }
          setPlayingSceneId(null);
          setPlaybackTimes((prev) => ({ ...prev, [sceneId]: 0 }));
        }
      };

      source.start(0, clampedOffset);

      const tick = () => {
        const meta = playbackMetaRef.current;
        if (!meta || meta.sceneId !== sceneId) return;
        const now = Math.min(
          meta.durationSec,
          meta.startOffsetSec + (ctx.currentTime - meta.startedAtCtxTime)
        );
        setPlaybackTimes((prev) => ({ ...prev, [sceneId]: now }));
        rafIdRef.current = requestAnimationFrame(tick);
      };
      rafIdRef.current = requestAnimationFrame(tick);
    },
    [stopPlayback]
  );

  const handleTogglePlay = useCallback(
    (sceneId: string) => {
      if (playingSceneId === sceneId) {
        stopPlayback(false);
      } else {
        const savedOffset = playbackTimes[sceneId] ?? 0;
        startPlayback(sceneId, savedOffset);
      }
    },
    [playingSceneId, playbackTimes, startPlayback, stopPlayback]
  );

  const handleSeek = useCallback(
    (sceneId: string, timeSec: number) => {
      setPlaybackTimes((prev) => ({ ...prev, [sceneId]: timeSec }));
      if (playingSceneId === sceneId) {
        startPlayback(sceneId, timeSec);
      }
    },
    [playingSceneId, startPlayback]
  );

  const handleModeChange = (mode: StudioMode) => {
    setSettings((prev) => ({ ...prev, mode }));
  };

  const handleVoiceChange = (
    field: 'singleVoice' | 'speakerAVoice' | 'speakerBVoice',
    voice: string
  ) => {
    setSettings((prev) => ({ ...prev, [field]: voice }));
  };

  const handleDeliveryStyleChange = (deliveryStyle: string) => {
    setSettings((prev) => ({
      ...prev,
      deliveryStyle,
      activePresetId: 'custom',
    }));
  };

  const handleSelectPreset = (preset: TonePreset) => {
    setSettings((prev) => ({
      ...prev,
      activePresetId: preset.id,
      deliveryStyle: preset.deliveryStyle,
      singleVoice: preset.recommendedSingleVoice,
      speakerAVoice: preset.recommendedSpeakerAVoice,
      speakerBVoice: preset.recommendedSpeakerBVoice,
    }));
    showToast(`Applied "${preset.name}" preset`, 'info');
  };

  const handleLoadSample = (sampleMode: StudioMode) => {
    stopPlayback(true);
    const nextScript = sampleMode === 'dialogue' ? SAMPLE_DIALOGUE_SCRIPT : SAMPLE_SINGLE_SCRIPT;
    setMasterScript(nextScript);
    setSettings((prev) => ({
      ...prev,
      mode: sampleMode,
      ...(sampleMode === 'dialogue'
        ? {
            deliveryStyle:
              'Natural, engaging podcast hosts with warm conversational chemistry and clean studio clarity.',
            activePresetId: 'custom',
          }
        : {
            deliveryStyle: TONE_PRESETS[0].deliveryStyle,
            activePresetId: TONE_PRESETS[0].id,
          }),
    }));
    showToast(
      sampleMode === 'dialogue'
        ? 'Loaded two-speaker dialogue sample script'
        : 'Loaded long-form documentary sample script',
      'info'
    );
  };

  const handleClearScript = () => {
    setMasterScript('');
  };

  const handleSplitIntoScenes = () => {
    const trimmed = masterScript.trim();
    if (!trimmed) return;

    stopPlayback(true);
    scenes.forEach((s) => {
      if (s.wavUrl) URL.revokeObjectURL(s.wavUrl);
    });

    const split = splitScriptIntoScenes(trimmed, 450, settings.mode);
    const nextScenes = split.map((item) => createEmptyScene(item.title, item.text));
    setScenes(nextScenes);
    setPlaybackTimes({});
    setActiveSection('scenes');

    showToast(
      `Split script into ${nextScenes.length} ${nextScenes.length === 1 ? 'scene' : 'scenes'} (~450 words each)`,
      'success'
    );

    requestAnimationFrame(() => {
      document.getElementById('scenes-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleAddBlankScene = () => {
    const nextNum = scenes.length + 1;
    setScenes((prev) => [
      ...prev,
      createEmptyScene(`Scene ${String(nextNum).padStart(2, '0')}`, ''),
    ]);
  };

  const handleUpdateSceneText = (id: string, nextText: string) => {
    setScenes((prev) =>
      prev.map((scene) =>
        scene.id === id
          ? {
              ...scene,
              text: nextText,
              isDirty: scene.audioBuffer !== null ? true : scene.isDirty,
            }
          : scene
      )
    );
  };

  const handleRemoveScene = (id: string) => {
    if (playingSceneId === id) {
      stopPlayback(true);
    }
    setScenes((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target?.wavUrl) URL.revokeObjectURL(target.wavUrl);
      return prev
        .filter((s) => s.id !== id)
        .map((s, idx) => ({
          ...s,
          title: `Scene ${String(idx + 1).padStart(2, '0')}`,
        }));
    });
  };

  const synthesizeSingleScene = useCallback(
    async (sceneId: string, abortSignal?: AbortSignal): Promise<boolean> => {
      const target = scenesRef.current.find((s) => s.id === sceneId);
      if (!target || !target.text.trim()) return false;

      if (playingSceneId === sceneId) {
        stopPlayback(true);
      }

      const tokens = parsePauseTokens(target.text);
      const speechTokenCount = tokens.filter((t) => t.type === 'speech').length;
      if (speechTokenCount === 0) {
        setScenes((prev) =>
          prev.map((s) =>
            s.id === sceneId
              ? {
                  ...s,
                  status: 'error',
                  errorMessage: 'Scene contains no speakable text outside pause tags.',
                }
              : s
          )
        );
        return false;
      }

      setScenes((prev) =>
        prev.map((s) =>
          s.id === sceneId
            ? {
                ...s,
                status: 'generating',
                errorMessage: null,
                progressMessage: `Preparing ${speechTokenCount} speech ${speechTokenCount === 1 ? 'segment' : 'segments'}…`,
              }
            : s
        )
      );

      const activeSettings = settingsRef.current;
      const stitchParts: StitchPart[] = [];
      const modelsUsed: string[] = [];
      let fallbackOccurred = false;
      let speechIndex = 0;

      try {
        for (const token of tokens) {
          if (abortSignal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }

          if (token.type === 'pause') {
            stitchParts.push({ type: 'silence', seconds: token.seconds });
            continue;
          }

          speechIndex += 1;
          setScenes((prev) =>
            prev.map((s) =>
              s.id === sceneId
                ? {
                    ...s,
                    progressMessage:
                      speechTokenCount > 1
                        ? `Synthesizing segment ${speechIndex} of ${speechTokenCount}…`
                        : 'Synthesizing scene audio with Gemini TTS…',
                  }
                : s
            )
          );

          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            signal: abortSignal,
            body: JSON.stringify({
              scriptChunk: token.text,
              voice: activeSettings.singleVoice,
              styleInstruction: activeSettings.deliveryStyle,
              speakerConfig: {
                mode: activeSettings.mode,
                speakerA: {
                  name: 'Speaker A',
                  voice: activeSettings.speakerAVoice,
                },
                speakerB: {
                  name: 'Speaker B',
                  voice: activeSettings.speakerBVoice,
                },
              },
              modelFallbackList: [
                'gemini-3.8-flash-tts',
                'gemini-3.8-flash-lite-tts',
                'gemini-2.5-flash-preview-tts',
              ],
            }),
          });

          const payload = (await res.json()) as SynthesizeApiResponse & { error?: string };

          if (!res.ok) {
            throw new Error(payload.error || `TTS request failed (HTTP ${res.status})`);
          }

          modelsUsed.push(payload.modelUsed);
          if (payload.fallbackTrail && payload.fallbackTrail.length > 0) {
            fallbackOccurred = true;
          }

          const pcm = await decodeTtsAudioSegment(payload.audioBase64, payload.mimeType);
          stitchParts.push({ type: 'audio', samples: pcm });
        }

        setScenes((prev) =>
          prev.map((s) =>
            s.id === sceneId
              ? { ...s, progressMessage: 'Injecting exact pauses & rendering waveform…' }
              : s
          )
        );

        const assembled = assembleSceneAudio(stitchParts);

        setScenes((prev) =>
          prev.map((s) => {
            if (s.id !== sceneId) return s;
            if (s.wavUrl) URL.revokeObjectURL(s.wavUrl);
            return {
              ...s,
              status: 'ready',
              progressMessage: '',
              errorMessage: null,
              modelsUsed,
              fallbackOccurred,
              isDirty: false,
              durationSec: assembled.durationSec,
              waveformPeaks: assembled.waveformPeaks,
              pauseRegions: assembled.pauseRegions,
              pcmSamples: assembled.pcmSamples,
              audioBuffer: assembled.audioBuffer,
              wavBlob: assembled.wavBlob,
              wavUrl: assembled.wavUrl,
            };
          })
        );

        setPlaybackTimes((prev) => ({ ...prev, [sceneId]: 0 }));

        if (fallbackOccurred) {
          showToast(
            `${target.title} rendered via automatic 429 fallback (${Array.from(new Set(modelsUsed)).join(', ')})`,
            'warning'
          );
        }

        return true;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setScenes((prev) =>
            prev.map((s) =>
              s.id === sceneId
                ? {
                    ...s,
                    status: s.audioBuffer ? 'ready' : 'idle',
                    progressMessage: '',
                  }
                : s
            )
          );
          return false;
        }

        const message =
          err instanceof Error ? err.message : 'Failed to synthesize scene audio.';
        setScenes((prev) =>
          prev.map((s) =>
            s.id === sceneId
              ? {
                  ...s,
                  status: 'error',
                  progressMessage: '',
                  errorMessage: message,
                }
              : s
          )
        );
        return false;
      }
    },
    [playingSceneId, showToast, stopPlayback]
  );

  const handleGenerateAll = async () => {
    if (isBatchRunning || scenes.length === 0) return;

    const pendingOrDirty = scenes.filter(
      (s) => s.text.trim().length > 0 && (s.status !== 'ready' || s.isDirty || !s.audioBuffer)
    );
    const queue =
      pendingOrDirty.length > 0
        ? pendingOrDirty
        : scenes.filter((s) => s.text.trim().length > 0);

    if (queue.length === 0) return;

    const controller = new AbortController();
    batchAbortRef.current = controller;
    setIsBatchRunning(true);

    let completed = 0;
    for (const scene of queue) {
      if (controller.signal.aborted) break;
      const ok = await synthesizeSingleScene(scene.id, controller.signal);
      if (ok) completed += 1;
    }

    batchAbortRef.current = null;
    setIsBatchRunning(false);

    if (controller.signal.aborted) {
      showToast(`Stopped queue after ${completed} rendered scene${completed === 1 ? '' : 's'}`, 'info');
    } else if (completed > 0) {
      showToast(`Finished rendering ${completed} scene${completed === 1 ? '' : 's'}`, 'success');
    }
  };

  const handleStopQueue = () => {
    batchAbortRef.current?.abort();
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleDownloadSceneWav = (sceneId: string) => {
    const scene = scenes.find((s) => s.id === sceneId);
    if (!scene?.wavBlob) return;
    const slug = scene.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerBlobDownload(scene.wavBlob, `cadence-${slug}.wav`);
  };

  const handleMergeAndDownloadFullWav = () => {
    const readyScenes = scenes.filter((s) => s.status === 'ready' && s.pcmSamples !== null);
    if (readyScenes.length === 0) return;

    setIsMerging(true);
    try {
      const sampleArrays = readyScenes.map((s) => s.pcmSamples!);
      const { blob, durationSec } = mergeScenesToMasterWav(sampleArrays);
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      triggerBlobDownload(blob, `cadence-studio-master-${stamp}.wav`);
      showToast(
        `Exported merged WAV (${readyScenes.length} ${readyScenes.length === 1 ? 'scene' : 'scenes'} · ${formatTimecode(durationSec)})`,
        'success'
      );
    } finally {
      setIsMerging(false);
    }
  };

  const handleNavigate = (section: 'script' | 'scenes' | 'presets') => {
    setActiveSection(section);
    const idMap = {
      script: 'script-section',
      scenes: 'scenes-section',
      presets: 'presets-section',
    };
    document.getElementById(idMap[section])?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const readyScenes = scenes.filter((s) => s.status === 'ready' && s.pcmSamples !== null);
  const totalReadyDurationSec = readyScenes.reduce((acc, s) => acc + (s.durationSec ?? 0), 0);
  const pendingCount = scenes.filter(
    (s) => s.text.trim().length > 0 && (s.status !== 'ready' || s.isDirty || !s.audioBuffer)
  ).length;

  return (
    <div className="min-h-screen bg-[#090C10] text-[#E6EDF3]">
      <TopBar
        activeSection={activeSection}
        onNavigate={handleNavigate}
        readySceneCount={readyScenes.length}
        totalSceneCount={scenes.length}
        totalReadyDurationSec={totalReadyDurationSec}
        isMerging={isMerging}
        onMergeDownload={handleMergeAndDownloadFullWav}
      />

      <div className="mx-auto flex max-w-[1600px] flex-col lg:flex-row min-h-[calc(100vh-4rem)]">
        {/* Left Studio Inspector: Mode, Voices, Delivery Style, 4 Saved Presets */}
        <VoiceInspector
          settings={settings}
          onModeChange={handleModeChange}
          onVoiceChange={handleVoiceChange}
          onDeliveryStyleChange={handleDeliveryStyleChange}
          onSelectPreset={handleSelectPreset}
        />

        {/* Right Main Studio Workspace */}
        <main className="flex-1 min-w-0 px-6 py-8 lg:px-10 space-y-10">
          {/* 1. Master Script Composer with Emotion/Pause Toolbar & Splitter */}
          <ScriptComposer
            script={masterScript}
            mode={settings.mode}
            onChangeScript={setMasterScript}
            onSplitIntoScenes={handleSplitIntoScenes}
            onLoadSample={handleLoadSample}
            onClearScript={handleClearScript}
          />

          {/* 2. Scene Production Deck */}
          <section id="scenes-section" className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232C3B] pb-4">
              <div>
                <h2 className="font-display text-xl font-semibold tracking-tight text-[#E6EDF3]">
                  Scene Production Deck
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-[#98A6B8]">
                  <span>
                    {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}
                  </span>
                  <span aria-hidden="true" className="text-[#313D52]">·</span>
                  <span>{readyScenes.length} rendered</span>
                  {totalReadyDurationSec > 0 && (
                    <>
                      <span aria-hidden="true" className="text-[#313D52]">·</span>
                      <span className="text-[#2DD4BF]">
                        {formatTimecode(totalReadyDurationSec)} master audio ready
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Deck Controls: Generate All Queue + Stop Control + Add Scene */}
              <div className="flex flex-wrap items-center gap-2.5">
                {scenes.length > 0 && !isBatchRunning && (
                  <button
                    type="button"
                    onClick={handleGenerateAll}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#2DD4BF] px-4 py-2 text-xs font-medium text-[#061314] whitespace-nowrap transition-colors duration-150 hover:bg-[#5EEAD4]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current shrink-0" />
                    <span>
                      {pendingCount > 0 && pendingCount < scenes.length
                        ? `Generate Remaining Scenes (${pendingCount})`
                        : pendingCount === 0
                          ? `Regenerate All Scenes (${scenes.length})`
                          : `Generate All Scenes (${scenes.length})`}
                    </span>
                  </button>
                )}

                {isBatchRunning && (
                  <button
                    type="button"
                    onClick={handleStopQueue}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#F87171]/60 bg-[#1B1114] px-4 py-2 text-xs font-medium text-[#FCA5A5] whitespace-nowrap transition-colors hover:bg-[#F87171]/20"
                  >
                    <Square className="h-3.5 w-3.5 fill-current shrink-0" />
                    <span>Stop Queue</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isBatchRunning}
                  onClick={handleAddBlankScene}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#232C3B] bg-[#171E28] px-3.5 py-2 text-xs font-medium text-[#E6EDF3] whitespace-nowrap transition-colors hover:border-[#313D52] hover:text-[#2DD4BF] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span>Add Scene</span>
                </button>
              </div>
            </div>

            {scenes.length === 0 ? (
              <div className="rounded-xl border border-[#232C3B] bg-[#10151C] px-6 py-12 text-center">
                <Layers className="mx-auto h-7 w-7 text-[#69778A]" />
                <h3 className="mt-3 font-display text-base font-semibold text-[#E6EDF3]">
                  No scenes in the deck yet
                </h3>
                <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#98A6B8]">
                  Paste your long-form script above (or load one of the studio sample scripts) and click{' '}
                  <span className="text-[#E6EDF3]">Split into ~450-Word Scenes</span> to build modular scene cards you can generate and refine independently.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleLoadSample('single')}
                    className="rounded-lg border border-[#232C3B] bg-[#171E28] px-4 py-2 text-xs font-medium text-[#E6EDF3] transition-colors hover:border-[#2DD4BF]/60 hover:text-[#2DD4BF]"
                  >
                    Load Documentary Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSample('dialogue')}
                    className="rounded-lg border border-[#232C3B] bg-[#171E28] px-4 py-2 text-xs font-medium text-[#E6EDF3] transition-colors hover:border-[#2DD4BF]/60 hover:text-[#2DD4BF]"
                  >
                    Load Dialogue Sample
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {scenes.map((scene, idx) => (
                  <SceneCard
                    key={scene.id}
                    scene={scene}
                    sceneNumber={idx + 1}
                    isBatchRunning={isBatchRunning}
                    isPlaying={playingSceneId === scene.id}
                    currentTimeSec={playbackTimes[scene.id] ?? 0}
                    onUpdateText={handleUpdateSceneText}
                    onGenerate={(id) => void synthesizeSingleScene(id)}
                    onRemove={handleRemoveScene}
                    onTogglePlay={handleTogglePlay}
                    onSeek={handleSeek}
                    onDownloadSceneWav={handleDownloadSceneWav}
                  />
                ))}

                {/* Bottom Master Export Summary Strip (visible once 1+ scene is ready) */}
                {readyScenes.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#232C3B] bg-[#10151C] px-5 py-4">
                    <div className="space-y-0.5">
                      <p className="font-display text-sm font-semibold text-[#E6EDF3]">
                        Master WAV Export Ready
                      </p>
                      <p className="font-mono text-xs tabular-nums text-[#98A6B8]">
                        {readyScenes.length} of {scenes.length} scenes rendered ·{' '}
                        {formatTimecode(totalReadyDurationSec)} total · 24 kHz 16-bit PCM WAV
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isMerging}
                      onClick={handleMergeAndDownloadFullWav}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#2DD4BF] px-4 py-2.5 text-sm font-medium text-[#061314] whitespace-nowrap transition-colors hover:bg-[#5EEAD4]"
                    >
                      <Download className="h-4 w-4 shrink-0" />
                      <span>
                        {isMerging ? 'Merging WAV…' : 'Merge & Download Full WAV'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Non-blocking Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-3 rounded-lg border border-[#232C3B] bg-[#171E28] px-4 py-3 text-sm text-[#E6EDF3] shadow-xl"
        >
          <CheckCircle2
            className={`h-4 w-4 shrink-0 ${
              toast.tone === 'warning'
                ? 'text-[#F59E0B]'
                : toast.tone === 'success'
                  ? 'text-[#2DD4BF]'
                  : 'text-[#98A6B8]'
            }`}
          />
          <span className="leading-snug">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="ml-1 text-[#69778A] hover:text-[#E6EDF3]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
