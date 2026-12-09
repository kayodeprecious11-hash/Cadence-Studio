import { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play } from 'lucide-react';
import type { PauseRegion } from '../types/studio';
import { formatTimecode } from '../utils/scriptParser';

interface WaveformPlayerProps {
  peaks: number[];
  pauseRegions: PauseRegion[];
  durationSec: number;
  currentTimeSec: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onDownloadSceneWav: () => void;
  sceneTitle: string;
}

export function WaveformPlayer({
  peaks,
  pauseRegions,
  durationSec,
  currentTimeSec,
  isPlaying,
  onTogglePlay,
  onSeek,
  onDownloadSceneWav,
  sceneTitle,
}: WaveformPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const progressRatio = durationSec > 0 ? Math.max(0, Math.min(1, currentTimeSec / durationSec)) : 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Subtle center baseline
      ctx.fillStyle = 'rgba(49, 61, 82, 0.35)';
      ctx.fillRect(0, Math.floor(height / 2), width, 1);

      // Highlight exact injected [pause:Xs] silence regions
      for (const region of pauseRegions) {
        const x = region.startRatio * width;
        const w = Math.max(2, (region.endRatio - region.startRatio) * width);
        ctx.fillStyle = 'rgba(45, 212, 191, 0.08)';
        ctx.fillRect(x, 4, w, height - 8);
        ctx.fillStyle = 'rgba(45, 212, 191, 0.32)';
        ctx.fillRect(x, height - 6, w, 2);
      }

      // Draw symmetric amplitude bars
      const count = peaks.length || 1;
      const barStep = width / count;
      const barWidth = Math.max(1.5, Math.min(3, barStep * 0.65));
      const midY = height / 2;
      const maxBarHalf = (height - 14) / 2;

      for (let i = 0; i < count; i++) {
        const amp = peaks[i] ?? 0.04;
        const barCenterRatio = (i + 0.5) / count;
        const x = i * barStep + (barStep - barWidth) / 2;
        const barHalf = Math.max(1.5, amp * maxBarHalf);

        if (barCenterRatio <= progressRatio) {
          ctx.fillStyle = '#2DD4BF';
        } else if (hoverRatio !== null && barCenterRatio <= hoverRatio) {
          ctx.fillStyle = '#52657D';
        } else {
          ctx.fillStyle = '#2D3849';
        }

        ctx.fillRect(x, midY - barHalf, barWidth, barHalf * 2);
      }

      // Playhead line
      if (progressRatio > 0 || isPlaying) {
        const px = Math.min(width - 1.5, Math.max(0.5, progressRatio * width));
        ctx.fillStyle = '#5EEAD4';
        ctx.fillRect(px, 2, 1.5, height - 4);
      }

      // Hover scrub preview guide
      if (hoverRatio !== null) {
        const hx = Math.min(width - 1, Math.max(0, hoverRatio * width));
        ctx.fillStyle = 'rgba(230, 237, 243, 0.35)';
        ctx.fillRect(hx, 3, 1, height - 6);
      }

      ctx.restore();
    };

    draw();

    const observer = new ResizeObserver(() => draw());
    observer.observe(container);
    return () => observer.disconnect();
  }, [peaks, pauseRegions, progressRatio, hoverRatio, isPlaying]);

  const ratioFromClientX = (clientX: number): number => {
    const container = containerRef.current;
    if (!container) return 0;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    const ratio = ratioFromClientX(e.clientX);
    setHoverRatio(ratio);
    onSeek(ratio * durationSec);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ratio = ratioFromClientX(e.clientX);
    setHoverRatio(ratio);
    if (isDragging) {
      onSeek(ratio * durationSec);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4 border-t border-[#232C3B] bg-[#0D1117] px-5 py-3.5">
      {/* Play / Pause Button */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? `Pause ${sceneTitle}` : `Play ${sceneTitle}`}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#2DD4BF] text-[#061314] transition-colors duration-150 hover:bg-[#5EEAD4]"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 translate-x-[1px] fill-current" />
          )}
        </button>

        <div className="font-mono text-xs tabular-nums text-[#E6EDF3] whitespace-nowrap">
          <span>{formatTimecode(currentTimeSec)}</span>
          <span className="mx-1 text-[#69778A]">/</span>
          <span className="text-[#98A6B8]">{formatTimecode(durationSec)}</span>
        </div>
      </div>

      {/* Interactive Canvas Waveform Scrubber */}
      <div className="relative flex-1 min-w-0">
        <div
          ref={containerRef}
          role="slider"
          tabIndex={0}
          aria-label={`${sceneTitle} audio waveform timeline`}
          aria-valuemin={0}
          aria-valuemax={Math.round(durationSec)}
          aria-valuenow={Math.round(currentTimeSec)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            if (!isDragging) setHoverRatio(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              onSeek(Math.min(durationSec, currentTimeSec + 5));
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onSeek(Math.max(0, currentTimeSec - 5));
            }
          }}
          className="relative h-12 w-full cursor-pointer select-none rounded-md bg-[#090C10] px-1"
        >
          <canvas ref={canvasRef} className="block h-full w-full" />
        </div>

        {pauseRegions.length > 0 && (
          <div className="mt-1 flex items-center justify-between text-[11px] text-[#69778A]">
            <span>
              Exact digital silence markers:{' '}
              <span className="font-mono tabular-nums text-[#2DD4BF]">
                {pauseRegions.map((p) => `${p.seconds}s`).join(', ')}
              </span>
            </span>
            {hoverRatio !== null && (
              <span className="font-mono tabular-nums text-[#98A6B8]">
                Seek {formatTimecode(hoverRatio * durationSec)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Individual Scene WAV Export */}
      <div className="flex items-center justify-end shrink-0">
        <button
          type="button"
          onClick={onDownloadSceneWav}
          title={`Download ${sceneTitle} as WAV`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#232C3B] bg-[#171E28] px-3 py-2 text-xs font-medium text-[#E6EDF3] whitespace-nowrap transition-colors duration-150 hover:border-[#2DD4BF]/60 hover:text-[#2DD4BF]"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span>WAV</span>
        </button>
      </div>
    </div>
  );
}
