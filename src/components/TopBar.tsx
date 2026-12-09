import { Download } from 'lucide-react';
import { formatTimecode } from '../utils/scriptParser';

interface TopBarProps {
  activeSection: 'script' | 'scenes' | 'presets';
  onNavigate: (section: 'script' | 'scenes' | 'presets') => void;
  readySceneCount: number;
  totalSceneCount: number;
  totalReadyDurationSec: number;
  isMerging: boolean;
  onMergeDownload: () => void;
}

export function TopBar({
  activeSection,
  onNavigate,
  readySceneCount,
  totalSceneCount,
  totalReadyDurationSec,
  isMerging,
  onMergeDownload,
}: TopBarProps) {
  const canMerge = readySceneCount > 0 && !isMerging;

  return (
    <header className="sticky top-0 z-30 h-16 border-b border-[#232C3B] bg-[#090C10]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-8 px-6">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="#script-section"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('script');
          }}
          className="font-display text-lg font-semibold tracking-tight text-[#E6EDF3] whitespace-nowrap shrink-0 transition-colors hover:text-[#2DD4BF]"
        >
          Cadence Studio
        </a>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
          <button
            type="button"
            onClick={() => onNavigate('script')}
            className={`relative py-5 whitespace-nowrap shrink-0 transition-colors ${
              activeSection === 'script'
                ? 'text-[#E6EDF3]'
                : 'text-[#98A6B8] hover:text-[#E6EDF3]'
            }`}
          >
            Script Composer
            {activeSection === 'script' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#2DD4BF]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('scenes')}
            className={`relative py-5 whitespace-nowrap shrink-0 transition-colors ${
              activeSection === 'scenes'
                ? 'text-[#E6EDF3]'
                : 'text-[#98A6B8] hover:text-[#E6EDF3]'
            }`}
          >
            Scene Deck
            {totalSceneCount > 0 && (
              <span className="ml-1.5 font-mono text-xs tabular-nums text-[#69778A]">
                {readySceneCount}/{totalSceneCount}
              </span>
            )}
            {activeSection === 'scenes' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#2DD4BF]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('presets')}
            className={`relative py-5 whitespace-nowrap shrink-0 transition-colors ${
              activeSection === 'presets'
                ? 'text-[#E6EDF3]'
                : 'text-[#98A6B8] hover:text-[#E6EDF3]'
            }`}
          >
            Voice & Presets
            {activeSection === 'presets' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#2DD4BF]" />
            )}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            disabled={!canMerge}
            onClick={onMergeDownload}
            title={
              readySceneCount > 0
                ? `Merge ${readySceneCount} generated scene${readySceneCount === 1 ? '' : 's'} (${formatTimecode(totalReadyDurationSec)}) into a single WAV file`
                : 'Generate at least one scene to export the merged WAV'
            }
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-all duration-150 ${
              canMerge
                ? 'bg-[#2DD4BF] text-[#061314] hover:bg-[#5EEAD4] active:scale-[0.99]'
                : 'border border-[#232C3B] bg-[#10151C] text-[#69778A] cursor-not-allowed'
            }`}
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>
              {isMerging
                ? 'Merging WAV…'
                : readySceneCount > 0
                  ? `Merge & Download Full WAV (${readySceneCount})`
                  : 'Merge & Download Full WAV'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
