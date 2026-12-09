import type { PauseRegion } from '../types/studio';

export const TARGET_SAMPLE_RATE = 24000;

let sharedAudioContext: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedAudioContext) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioContext = new AudioCtx();
  }
  if (sharedAudioContext.state === 'suspended') {
    void sharedAudioContext.resume();
  }
  return sharedAudioContext;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function parseSampleRateFromMime(mimeType: string, fallback = TARGET_SAMPLE_RATE): number {
  const match = mimeType.match(/rate=(\d+)/i);
  if (match) {
    const parsed = Number.parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000) {
      return parsed;
    }
  }
  return fallback;
}

function resampleMono(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || samples.length === 0) return samples;
  const ratio = fromRate / toRate;
  const outputLength = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = samples[Math.min(idx, samples.length - 1)];
    const s1 = samples[Math.min(idx + 1, samples.length - 1)];
    result[i] = s0 + (s1 - s0) * frac;
  }

  return result;
}

/**
 * Parses a standard RIFF WAV buffer (16-bit PCM, 24-bit PCM, or 32-bit float) directly into mono Float32Array.
 * Returns null if the WAV uses a non-standard codec so we can fall back to Web Audio decodeAudioData.
 */
function parsePcmWavDirectly(bytes: Uint8Array): { samples: Float32Array; sampleRate: number } | null {
  if (bytes.byteLength < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Check "RIFF" and "WAVE"
  const riff =
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF' &&
    String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WAVE';
  if (!riff) return null;

  let offset = 12;
  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = TARGET_SAMPLE_RATE;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= bytes.byteLength) {
    const chunkId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16 && chunkStart + 16 <= bytes.byteLength) {
      audioFormat = view.getUint16(chunkStart, true);
      numChannels = view.getUint16(chunkStart + 2, true);
      sampleRate = view.getUint32(chunkStart + 4, true);
      bitsPerSample = view.getUint16(chunkStart + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = chunkStart;
      dataSize = Math.min(chunkSize, bytes.byteLength - chunkStart);
      break;
    }

    offset = chunkStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataSize <= 0 || numChannels < 1) return null;

  if (audioFormat === 1 && bitsPerSample === 16) {
    const bytesPerFrame = numChannels * 2;
    const frameCount = Math.floor(dataSize / bytesPerFrame);
    const mono = new Float32Array(frameCount);

    for (let i = 0; i < frameCount; i++) {
      let sum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = view.getInt16(dataOffset + i * bytesPerFrame + ch * 2, true);
        sum += sample / 32768;
      }
      mono[i] = sum / numChannels;
    }
    return { samples: mono, sampleRate };
  }

  if (audioFormat === 3 && bitsPerSample === 32) {
    const bytesPerFrame = numChannels * 4;
    const frameCount = Math.floor(dataSize / bytesPerFrame);
    const mono = new Float32Array(frameCount);

    for (let i = 0; i < frameCount; i++) {
      let sum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        sum += view.getFloat32(dataOffset + i * bytesPerFrame + ch * 4, true);
      }
      mono[i] = sum / numChannels;
    }
    return { samples: mono, sampleRate };
  }

  return null;
}

/**
 * Decodes either a full RIFF WAV (Gemini 3.8 TTS unary) or raw 16-bit LE PCM (Gemini 2.5 TTS fallback)
 * into a normalized 24kHz mono Float32Array.
 */
export async function decodeTtsAudioSegment(
  base64: string,
  mimeType: string
): Promise<Float32Array> {
  const bytes = base64ToUint8Array(base64);

  // 1. Check for RIFF WAV container (standard Gemini 3.8 unary TTS output)
  const isRiff =
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;

  if (isRiff) {
    const parsed = parsePcmWavDirectly(bytes);
    if (parsed) {
      return resampleMono(parsed.samples, parsed.sampleRate, TARGET_SAMPLE_RATE);
    }

    // Fallback to browser Web Audio API decodeAudioData for compressed/other WAV encodings
    const ctx = getAudioContext();
    const copy = bytes.slice().buffer;
    const decoded = await ctx.decodeAudioData(copy);
    const channelData = decoded.getChannelData(0);
    return resampleMono(channelData, decoded.sampleRate, TARGET_SAMPLE_RATE);
  }

  // 2. Check for non-PCM browser-decodable audio (e.g. MP3/OGG/WebM if ever returned)
  if (/mpeg|mp3|ogg|webm|mp4|aac/i.test(mimeType)) {
    const ctx = getAudioContext();
    const copy = bytes.slice().buffer;
    const decoded = await ctx.decodeAudioData(copy);
    const channelData = decoded.getChannelData(0);
    return resampleMono(channelData, decoded.sampleRate, TARGET_SAMPLE_RATE);
  }

  // 3. Raw headerless 16-bit Little-Endian PCM (audio/L16;codec=pcm;rate=24000)
  const sampleRate = parseSampleRateFromMime(mimeType, TARGET_SAMPLE_RATE);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const pcm = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    pcm[i] = view.getInt16(i * 2, true) / 32768;
  }

  return resampleMono(pcm, sampleRate, TARGET_SAMPLE_RATE);
}

/**
 * Extracts normalized visual waveform peak bars from mono PCM samples.
 */
export function extractWaveformPeaks(samples: Float32Array, barCount = 150): number[] {
  if (samples.length === 0) return new Array(barCount).fill(0.04);

  const peaks: number[] = new Array(barCount).fill(0);
  const step = samples.length / barCount;
  let globalMax = 0.0001;

  for (let i = 0; i < barCount; i++) {
    const start = Math.floor(i * step);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * step)));
    let maxAmp = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > maxAmp) maxAmp = abs;
    }
    peaks[i] = maxAmp;
    if (maxAmp > globalMax) globalMax = maxAmp;
  }

  return peaks.map((p) => (p < 0.002 ? 0.025 : Math.max(0.06, Math.min(1, p / globalMax))));
}

/**
 * Encodes mono Float32Array PCM samples into a complete standard 44-byte RIFF 16-bit PCM WAV Blob.
 */
export function encodeWavBlob(
  samples: Float32Array,
  sampleRate = TARGET_SAMPLE_RATE
): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk length
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export type StitchPart =
  | { type: 'audio'; samples: Float32Array }
  | { type: 'silence'; seconds: number };

/**
 * Uses the Web Audio API to assemble speech PCM segments and exact sample-accurate digital silence
 * intervals into one AudioBuffer, normalized waveform peaks, pause markers, and downloadable WAV Blob.
 */
export function assembleSceneAudio(
  parts: StitchPart[],
  sampleRate = TARGET_SAMPLE_RATE
): {
  pcmSamples: Float32Array;
  audioBuffer: AudioBuffer;
  wavBlob: Blob;
  wavUrl: string;
  durationSec: number;
  waveformPeaks: number[];
  pauseRegions: PauseRegion[];
} {
  let totalSamples = 0;
  for (const part of parts) {
    if (part.type === 'audio') {
      totalSamples += part.samples.length;
    } else {
      totalSamples += Math.round(part.seconds * sampleRate);
    }
  }

  const safeTotal = Math.max(1, totalSamples);
  const combined = new Float32Array(safeTotal); // Initialized to exact 0.0 digital silence
  const pauseRegions: PauseRegion[] = [];

  let cursor = 0;
  for (const part of parts) {
    if (part.type === 'audio') {
      combined.set(part.samples, cursor);
      cursor += part.samples.length;
    } else {
      const silenceSamples = Math.round(part.seconds * sampleRate);
      if (silenceSamples > 0) {
        pauseRegions.push({
          startRatio: cursor / safeTotal,
          endRatio: (cursor + silenceSamples) / safeTotal,
          seconds: part.seconds,
        });
        // Zero-filled digital silence already sits at [cursor, cursor + silenceSamples)
        cursor += silenceSamples;
      }
    }
  }

  const ctx = getAudioContext();
  const audioBuffer = ctx.createBuffer(1, combined.length, sampleRate);
  audioBuffer.copyToChannel(combined, 0);

  const wavBlob = encodeWavBlob(combined, sampleRate);
  const wavUrl = URL.createObjectURL(wavBlob);
  const waveformPeaks = extractWaveformPeaks(combined, 150);

  return {
    pcmSamples: combined,
    audioBuffer,
    wavBlob,
    wavUrl,
    durationSec: combined.length / sampleRate,
    waveformPeaks,
    pauseRegions,
  };
}

/**
 * Merges multiple rendered scene Float32Arrays in order into one single downloadable master WAV Blob.
 */
export function mergeScenesToMasterWav(
  sceneSampleArrays: Float32Array[],
  sampleRate = TARGET_SAMPLE_RATE,
  interSceneGapSeconds = 0.35
): { blob: Blob; durationSec: number } {
  const gapSamples = Math.round(interSceneGapSeconds * sampleRate);
  let totalLength = 0;

  sceneSampleArrays.forEach((arr, idx) => {
    totalLength += arr.length;
    if (idx < sceneSampleArrays.length - 1) {
      totalLength += gapSamples;
    }
  });

  const master = new Float32Array(Math.max(1, totalLength));
  let offset = 0;

  sceneSampleArrays.forEach((arr, idx) => {
    master.set(arr, offset);
    offset += arr.length;
    if (idx < sceneSampleArrays.length - 1) {
      offset += gapSamples;
    }
  });

  return {
    blob: encodeWavBlob(master, sampleRate),
    durationSec: master.length / sampleRate,
  };
}
