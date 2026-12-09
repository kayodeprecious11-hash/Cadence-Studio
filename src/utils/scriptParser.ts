import type { ScriptToken, StudioMode } from '../types/studio';

const PAUSE_TAG_GLOBAL = /\[pause:\s*(\d+(?:\.\d+)?)\s*s\]/gi;
const EMOTION_TAG_GLOBAL = /<(?:sigh|breath|laugh|whisper|gasp|chuckle)>/gi;

/**
 * Counts real spoken words, excluding [pause:Xs] and inline <emotion> tags.
 */
export function countSpokenWords(text: string): number {
  const cleaned = text
    .replace(PAUSE_TAG_GLOBAL, ' ')
    .replace(EMOTION_TAG_GLOBAL, ' ')
    .replace(/^\s*(?:Speaker\s*[AB])\s*:/gim, ' ')
    .trim();

  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

/**
 * Counts how many [pause:Xs] tags appear in a script string and returns total pause seconds.
 */
export function analyzePauses(text: string): { count: number; totalPauseSeconds: number } {
  let count = 0;
  let totalPauseSeconds = 0;
  const regex = new RegExp(PAUSE_TAG_GLOBAL.source, 'gi');
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const secs = Number.parseFloat(match[1]);
    if (Number.isFinite(secs) && secs > 0) {
      count += 1;
      totalPauseSeconds += secs;
    }
  }

  return { count, totalPauseSeconds };
}

/**
 * Estimates total audio duration in seconds (150 words per minute + exact pause durations).
 */
export function estimateDurationSeconds(text: string): number {
  const words = countSpokenWords(text);
  const { totalPauseSeconds } = analyzePauses(text);
  return Math.round((words / 150) * 60 + totalPauseSeconds);
}

/**
 * Splits a scene script around [pause:Xs] tags into ordered speech & pause tokens.
 */
export function parsePauseTokens(text: string): ScriptToken[] {
  const tokens: ScriptToken[] = [];
  const regex = new RegExp(PAUSE_TAG_GLOBAL.source, 'gi');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const speechChunk = text.slice(lastIndex, match.index).trim();
    if (speechChunk) {
      tokens.push({ type: 'speech', text: speechChunk });
    }

    const seconds = Number.parseFloat(match[1]);
    if (Number.isFinite(seconds) && seconds > 0) {
      const prev = tokens[tokens.length - 1];
      if (prev && prev.type === 'pause') {
        prev.seconds += seconds;
        prev.raw += ` ${match[0]}`;
      } else {
        tokens.push({ type: 'pause', seconds, raw: match[0] });
      }
    }

    lastIndex = regex.lastIndex;
  }

  const trailing = text.slice(lastIndex).trim();
  if (trailing) {
    tokens.push({ type: 'speech', text: trailing });
  }

  return tokens;
}

/**
 * Formats seconds into tabular MM:SS (or MM:SS.d when showTenths is true).
 */
export function formatTimecode(seconds: number | null | undefined, showTenths = false): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) {
    return showTenths ? '00:00.0' : '00:00';
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds - Math.floor(seconds)) * 10);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return showTenths ? `${mm}:${ss}.${tenths}` : `${mm}:${ss}`;
}

/**
 * Breaks an oversized paragraph into clean sentence units without splitting tags.
 */
function splitParagraphIntoUnits(paragraph: string, mode: StudioMode): string[] {
  if (mode === 'dialogue') {
    const lines = paragraph
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length > 1) {
      return lines;
    }
  }

  // Split on sentence punctuation followed by whitespace (avoiding splitting inside [pause:Xs])
  const sentences = paragraph
    .split(/(?<=[.!?])\s+(?=[A-Z0-9<"'\[\u201C])/)
    .map((s) => s.trim())
    .filter(Boolean);

  return sentences.length > 0 ? sentences : [paragraph.trim()];
}

/**
 * Splits a long-form script into ~450-word scenes along natural paragraph & sentence boundaries.
 */
export function splitScriptIntoScenes(
  script: string,
  targetWords = 450,
  mode: StudioMode = 'single'
): Array<{ title: string; text: string }> {
  const trimmed = script.trim();
  if (!trimmed) return [];

  const totalWords = countSpokenWords(trimmed);
  if (totalWords <= Math.round(targetWords * 1.15)) {
    return [{ title: 'Scene 01', text: trimmed }];
  }

  const rawParagraphs = trimmed
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Build atomic blocks (paragraphs, or sentence/line units if a single paragraph exceeds targetWords)
  const blocks: Array<{ text: string; words: number; breakStyle: '\n\n' | '\n' | ' ' }> = [];

  for (const para of rawParagraphs) {
    const paraWords = countSpokenWords(para);
    if (paraWords <= Math.round(targetWords * 0.95)) {
      blocks.push({ text: para, words: paraWords, breakStyle: '\n\n' });
    } else {
      const units = splitParagraphIntoUnits(para, mode);
      units.forEach((unit, idx) => {
        blocks.push({
          text: unit,
          words: countSpokenWords(unit),
          breakStyle: idx === 0 ? '\n\n' : mode === 'dialogue' ? '\n' : ' ',
        });
      });
    }
  }

  const scenesRaw: string[] = [];
  let currentChunks: Array<{ text: string; breakStyle: '\n\n' | '\n' | ' ' }> = [];
  let currentWords = 0;

  // Target balanced scenes close to ~450 words
  const idealCount = Math.max(1, Math.round(totalWords / targetWords));
  const balancedTarget = Math.min(
    Math.round(targetWords * 1.08),
    Math.max(Math.round(targetWords * 0.85), Math.ceil(totalWords / idealCount))
  );

  for (const block of blocks) {
    if (
      currentWords > 0 &&
      currentWords + block.words > balancedTarget &&
      currentWords >= Math.round(targetWords * 0.6)
    ) {
      const joined = currentChunks
        .map((c, idx) => (idx === 0 ? c.text : `${c.breakStyle}${c.text}`))
        .join('')
        .trim();
      if (joined) scenesRaw.push(joined);
      currentChunks = [{ text: block.text, breakStyle: '\n\n' }];
      currentWords = block.words;
    } else {
      currentChunks.push({ text: block.text, breakStyle: block.breakStyle });
      currentWords += block.words;
    }
  }

  if (currentChunks.length > 0) {
    const joined = currentChunks
      .map((c, idx) => (idx === 0 ? c.text : `${c.breakStyle}${c.text}`))
      .join('')
      .trim();

    // If the trailing scene is very tiny (< 95 words) and there's a previous scene, merge if reasonable
    if (
      joined &&
      scenesRaw.length > 0 &&
      countSpokenWords(joined) < 95 &&
      countSpokenWords(scenesRaw[scenesRaw.length - 1]) + countSpokenWords(joined) <=
        Math.round(targetWords * 1.25)
    ) {
      scenesRaw[scenesRaw.length - 1] = `${scenesRaw[scenesRaw.length - 1]}\n\n${joined}`;
    } else if (joined) {
      scenesRaw.push(joined);
    }
  }

  return scenesRaw.map((text, index) => ({
    title: `Scene ${String(index + 1).padStart(2, '0')}`,
    text,
  }));
}
