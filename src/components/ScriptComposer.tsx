import { useRef } from 'react';
import { BookOpen, Scissors, Trash2 } from 'lucide-react';
import { EMOTION_TAGS, PAUSE_TAGS } from '../data/presets';
import type { StudioMode } from '../types/studio';
import {
  analyzePauses,
  countSpokenWords,
  estimateDurationSeconds,
  formatTimecode,
} from '../utils/scriptParser';

interface ScriptComposerProps {
  script: string;
  mode: StudioMode;
  onChangeScript: (next: string) => void;
  onSplitIntoScenes: () => void;
  onLoadSample: (sampleMode: StudioMode) => void;
  onClearScript: () => void;
}

export function ScriptComposer({
  script,
  mode,
  onChangeScript,
  onSplitIntoScenes,
  onLoadSample,
  onClearScript,
}: ScriptComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const wordCount = countSpokenWords(script);
  const { count: pauseCount, totalPauseSeconds } = analyzePauses(script);
  const estimatedSec = estimateDurationSeconds(script);
  const projectedScenes = wordCount === 0 ? 0 : Math.max(1, Math.round(wordCount / 450));

  const insertAtCursor = (tagText: string, asNewLinePrefix = false) => {
    const el = textareaRef.current;
    if (!el) {
      onChangeScript(script ? `${script} ${tagText}` : tagText);
      return;
    }

    const start = el.selectionStart ?? script.length;
    const end = el.selectionEnd ?? script.length;
    const before = script.slice(0, start);
    const after = script.slice(end);

    let insertion = tagText;
    if (asNewLinePrefix) {
      const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
      insertion = `${needsLeadingNewline ? '\n' : ''}${tagText} `;
    } else {
      const needsLeadingSpace =
        before.length > 0 && !/\s$/.test(before) && !before.endsWith('(');
      const needsTrailingSpace =
        after.length > 0 && !/^\s/.test(after) && !/^[.,!?;:]/.test(after);
      insertion = `${needsLeadingSpace ? ' ' : ''}${tagText}${needsTrailingSpace ? ' ' : ''}`;
    }

    const nextValue = `${before}${insertion}${after}`;
    const nextCursorPos = before.length + insertion.length;

    onChangeScript(nextValue);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursorPos, nextCursorPos);
      }
    });
  };

  return (
    <section id="script-section" className="space-y-4">
      {/* Header row with unboxed tabular metadata */}
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#E6EDF3]">
            Master Script
          </h1>
          <p className="mt-1 text-sm text-[#98A6B8]">
            Paste a long-form script, place emotion and exact pause markers at the cursor, then split into modular ~450-word scenes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-[#98A6B8]">
          <span>{wordCount.toLocaleString()} words</span>
          <span aria-hidden="true" className="text-[#313D52]">·</span>
          <span>
            {pauseCount} {pauseCount === 1 ? 'pause' : 'pauses'}
            {totalPauseSeconds > 0 ? ` (${totalPauseSeconds}s)` : ''}
          </span>
          <span aria-hidden="true" className="text-[#313D52]">·</span>
          <span>~{formatTimecode(estimatedSec)} est.</span>
          {projectedScenes > 0 && (
            <>
              <span aria-hidden="true" className="text-[#313D52]">·</span>
              <span className="text-[#2DD4BF]">
                ~{projectedScenes} {projectedScenes === 1 ? 'scene' : 'scenes'}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Single-elevation script workbench surface */}
      <div className="overflow-hidden rounded-xl border border-[#232C3B] bg-[#10151C]">
        {/* One-Click Emotion & Pause Toolbar directly above script box */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232C3B] bg-[#131922] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-[#69778A]">Emotion</span>
            {EMOTION_TAGS.map((item) => (
              <button
                key={item.tag}
                type="button"
                title={item.hint}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertAtCursor(item.tag)}
                className="rounded-md border border-[#232C3B] bg-[#171E28] px-2.5 py-1 font-mono text-xs text-[#E6EDF3] whitespace-nowrap transition-colors duration-150 hover:border-[#2DD4BF]/60 hover:text-[#2DD4BF]"
              >
                {item.label}
              </button>
            ))}

            <span
              aria-hidden="true"
              className="mx-1.5 hidden h-4 w-px bg-[#232C3B] sm:inline-block"
            />

            <span className="mr-1 text-xs font-medium text-[#69778A]">Exact Pause</span>
            {PAUSE_TAGS.map((item) => (
              <button
                key={item.tag}
                type="button"
                title={item.hint}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertAtCursor(item.tag)}
                className="rounded-md border border-[#232C3B] bg-[#171E28] px-2.5 py-1 font-mono text-xs text-[#2DD4BF] whitespace-nowrap transition-colors duration-150 hover:border-[#2DD4BF] hover:bg-[#2DD4BF]/10"
              >
                {item.label}
              </button>
            ))}
          </div>

          {mode === 'dialogue' && (
            <div className="flex items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-[#69778A]">Turn</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertAtCursor('Speaker A:', true)}
                className="rounded-md border border-[#232C3B] bg-[#171E28] px-2.5 py-1 font-mono text-xs text-[#E6EDF3] whitespace-nowrap transition-colors hover:border-[#313D52] hover:text-[#2DD4BF]"
              >
                Speaker A:
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertAtCursor('Speaker B:', true)}
                className="rounded-md border border-[#232C3B] bg-[#171E28] px-2.5 py-1 font-mono text-xs text-[#E6EDF3] whitespace-nowrap transition-colors hover:border-[#313D52] hover:text-[#2DD4BF]"
              >
                Speaker B:
              </button>
            </div>
          )}
        </div>

        {/* Script Textarea */}
        <textarea
          ref={textareaRef}
          value={script}
          onChange={(e) => onChangeScript(e.target.value)}
          rows={11}
          spellCheck
          placeholder={
            mode === 'dialogue'
              ? 'Speaker A: Start your two-speaker dialogue here...\nSpeaker B: Click any emotion or [pause:2s] button above to insert at the cursor.'
              : 'Paste or write your long-form voiceover script here (up to 10+ minutes). Click any emotion or [pause:Xs] tag above to insert directly at your cursor position...'
          }
          className="block w-full min-h-[260px] resize-y bg-transparent px-5 py-4 text-[15px] leading-[1.7] text-[#E6EDF3] placeholder:text-[#69778A] focus:outline-none"
        />

        {/* Composer Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#232C3B] bg-[#0D1117] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onLoadSample('single')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#232C3B] bg-[#171E28] px-3 py-1.5 text-xs font-medium text-[#E6EDF3] whitespace-nowrap transition-colors hover:border-[#313D52] hover:text-[#2DD4BF]"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#98A6B8]" />
              <span>Load Documentary Sample</span>
            </button>

            <button
              type="button"
              onClick={() => onLoadSample('dialogue')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#232C3B] bg-[#171E28] px-3 py-1.5 text-xs font-medium text-[#E6EDF3] whitespace-nowrap transition-colors hover:border-[#313D52] hover:text-[#2DD4BF]"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#98A6B8]" />
              <span>Load Dialogue Sample</span>
            </button>

            {script.trim().length > 0 && (
              <button
                type="button"
                onClick={onClearScript}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#69778A] whitespace-nowrap transition-colors hover:text-[#F87171]"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={wordCount === 0}
            onClick={onSplitIntoScenes}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap transition-all duration-150 ${
              wordCount > 0
                ? 'bg-[#2DD4BF] text-[#061314] hover:bg-[#5EEAD4] active:scale-[0.99]'
                : 'border border-[#232C3B] bg-[#171E28] text-[#69778A] cursor-not-allowed'
            }`}
          >
            <Scissors className="h-4 w-4 shrink-0" />
            <span>
              {projectedScenes > 1
                ? `Split into ~450-Word Scenes (${projectedScenes})`
                : 'Split into ~450-Word Scenes'}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
