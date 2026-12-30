import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

const BARS = 64;
const MIN_LENGTH = 0.2;

interface Props {
  buffer: AudioBuffer;
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
  /** The person let go: process the audio now */
  onCommit: (start: number, end: number) => void;
  disabled?: boolean;
}

function peaks(buffer: AudioBuffer): number[] {
  const data = buffer.getChannelData(0);
  const size = Math.max(1, Math.floor(data.length / BARS));
  const bars = Array.from({ length: BARS }, (_, i) => {
    let sum = 0;
    for (let j = i * size; j < Math.min((i + 1) * size, data.length); j++) sum += Math.abs(data[j]!);
    return sum / size;
  });
  const max = Math.max(0.01, ...bars);
  return bars.map((b) => b / max);
}

export default function WaveTrimmer({ buffer, start, end, onChange, onCommit, disabled }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [bars, setBars] = useState<number[]>([]);
  const [dragging, setDragging] = useState<'start' | 'end' | null>(null);
  const length = buffer.duration;

  useEffect(() => setBars(peaks(buffer)), [buffer]);

  const move = (handle: 'start' | 'end', time: number): [number, number] => {
    const next: [number, number] =
      handle === 'start'
        ? [Math.max(0, Math.min(time, end - MIN_LENGTH)), end]
        : [start, Math.min(length, Math.max(time, start + MIN_LENGTH))];
    onChange(...next);
    return next;
  };
  const timeAt = (e: PointerEvent) => {
    const rect = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * length;
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const time = timeAt(e);
    const handle = Math.abs(time - start) < Math.abs(time - end) ? 'start' : 'end';
    setDragging(handle);
    move(handle, time);
    box.current!.setPointerCapture(e.pointerId);
  };
  const onUp = () => {
    if (!dragging) return;
    setDragging(null);
    onCommit(start, end);
  };
  const onKey = (handle: 'start' | 'end') => (e: KeyboardEvent) => {
    const by = e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0;
    if (!by || disabled) return;
    e.preventDefault();
    onCommit(...move(handle, (handle === 'start' ? start : end) + by));
  };

  const handle = (which: 'start' | 'end', at: number) => (
    <span
      role="slider"
      tabIndex={0}
      aria-label={which === 'start' ? 'Trim start' : 'Trim end'}
      aria-valuemin={0}
      aria-valuemax={Number(length.toFixed(1))}
      aria-valuenow={Number(at.toFixed(1))}
      aria-valuetext={`${at.toFixed(1)} seconds`}
      onKeyDown={onKey(which)}
      className="absolute inset-y-0 w-1 -ml-0.5 rounded-full bg-accent before:absolute before:top-1/2 before:left-1/2 before:-translate-1/2 before:w-4 before:h-7 before:rounded-md before:bg-accent"
      style={{ left: `${(at / length) * 100}%` }}
    />
  );

  return (
    <div className={disabled ? 'opacity-50' : ''}>
      <div ref={box} onPointerDown={onDown} onPointerMove={(e) => dragging && move(dragging, timeAt(e))} onPointerUp={onUp} onPointerCancel={onUp} className="relative h-16 mx-2 cursor-ew-resize touch-none">
        <div className="absolute inset-0 flex items-center gap-[2px]">
          {bars.map((height, i) => {
            const time = ((i + 0.5) / BARS) * length;
            return <span key={i} className={`flex-1 rounded-full ${time >= start && time <= end ? 'bg-ink-2' : 'bg-line-strong'}`} style={{ height: `${Math.max(6, height * 90)}%` }} />;
          })}
        </div>
        {handle('start', start)}
        {handle('end', end)}
      </div>
      <p className="mt-2 text-sm text-ink-3 tabular-nums">Drag the ends to trim. Length: {(end - start).toFixed(1)} sec</p>
    </div>
  );
}
