export type StudioMode = 'single' | 'dialogue';

export type PresetId =
  | 'documentary-calm'
  | 'deep-storyteller'
  | 'sharp-explainer'
  | 'dramatic-tension'
  | 'custom';

export interface VoiceOption {
  name: string;
  character: string;
  register: string;
}

export interface TonePreset {
  id: Exclude<PresetId, 'custom'>;
  name: string;
  summary: string;
  deliveryStyle: string;
  recommendedSingleVoice: string;
  recommendedSpeakerAVoice: string;
  recommendedSpeakerBVoice: string;
}

export interface TagControl {
  label: string;
  tag: string;
  kind: 'emotion' | 'pause';
  hint: string;
}

export type ScriptToken =
  | { type: 'speech'; text: string }
  | { type: 'pause'; seconds: number; raw: string };

export interface PauseRegion {
  startRatio: number;
  endRatio: number;
  seconds: number;
}

export type SceneStatus = 'idle' | 'generating' | 'ready' | 'error';

export interface SceneItem {
  id: string;
  title: string;
  text: string;
  status: SceneStatus;
  progressMessage: string;
  errorMessage: string | null;
  modelsUsed: string[];
  fallbackOccurred: boolean;
  isDirty: boolean;
  durationSec: number | null;
  waveformPeaks: number[];
  pauseRegions: PauseRegion[];
  // In-memory audio objects (not persisted to localStorage)
  pcmSamples: Float32Array | null;
  audioBuffer: AudioBuffer | null;
  wavBlob: Blob | null;
  wavUrl: string | null;
}

export interface StudioSettings {
  mode: StudioMode;
  singleVoice: string;
  speakerAVoice: string;
  speakerBVoice: string;
  deliveryStyle: string;
  activePresetId: PresetId;
}

export interface PersistedScene {
  id: string;
  title: string;
  text: string;
  modelsUsed: string[];
  fallbackOccurred: boolean;
}

export interface PersistedStudioState {
  version: number;
  settings: StudioSettings;
  masterScript: string;
  scenes: PersistedScene[];
}

export interface SynthesizeApiResponse {
  audioBase64: string;
  mimeType: string;
  modelUsed: string;
  fallbackTrail: Array<{ model: string; reason: string }>;
}
