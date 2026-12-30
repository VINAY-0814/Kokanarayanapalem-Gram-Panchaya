import { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, Volume2 } from 'lucide-react';
import { formatDuration } from '../lib/smartData';

interface AudioPlayerProps {
  src: string;
  label?: string;
  compact?: boolean;
  allowDownload?: boolean;
  className?: string;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export function AudioPlayer({
  src,
  label,
  compact = false,
  allowDownload = false,
  className = '',
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(1);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [src]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEEDS[speedIdx];
    }
  }, [speedIdx]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      try {
        await el.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  const handleSeek = (val: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = val;
    setCurrentTime(val);
  };

  const cycleSpeed = () => {
    setSpeedIdx((prev) => (prev + 1) % SPEEDS.length);
  };

  return (
    <div
      className={`rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] ${
        compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
      } ${className}`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d)) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => setPlaying(false)}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
      />

      {label && (
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1B6B3A] mb-1.5">
          <Volume2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{label}</span>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause audio' : 'Play audio'}
          className="w-8 h-8 rounded-full bg-[#1B6B3A] hover:bg-[#14522C] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
        </button>

        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(currentTime, duration || 1)}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Audio progress"
            className="w-full h-1.5 accent-[#1B6B3A] cursor-pointer"
          />
          <div className="flex items-center justify-between text-[10px] font-mono text-[#455B50]">
            <span>{formatDuration(currentTime)}</span>
            <span>{duration ? formatDuration(duration) : '--:--'}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={cycleSpeed}
          title="Playback speed"
          className="px-2 py-1 rounded-md bg-white border border-[#CFE0C7] text-[10px] font-bold text-[#1B6B3A] hover:bg-[#FAF9F3] cursor-pointer shrink-0"
        >
          {SPEEDS[speedIdx]}x
        </button>

        {allowDownload && (
          <a
            href={src}
            download
            title="Download audio"
            className="p-1.5 rounded-md bg-white border border-[#CFE0C7] text-[#1B6B3A] hover:bg-[#FAF9F3] shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    </div>
  );
}
