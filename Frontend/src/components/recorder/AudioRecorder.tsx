import { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Square, Trash2 } from 'lucide-react';
import { processAudioBuffer, trimAudioBuffer } from '../../utils/audioFilter';
import { formatClock } from '../../utils/format';
import { Button, IconButton, SwitchRow } from '../ui/controls';
import WaveTrimmer from './WaveTrimmer';

interface Props {
  audioData?: string;
  /** A data: URL and its length in seconds, or '' when the recording is deleted */
  onSaveAudio: (dataUrl: string, duration: number) => void;
  /** True while recording or processing, when leaving would lose the take */
  onBusyChange?: (busy: boolean) => void;
}

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const AudioContextClass = () => window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

async function decode(url: string): Promise<AudioBuffer | null> {
  const Ctx = AudioContextClass();
  if (!Ctx) return null;
  const ctx = new Ctx();
  try {
    const data = await (await fetch(url)).arrayBuffer();
    return await new Promise<AudioBuffer>((resolve, reject) => void ctx.decodeAudioData(data, resolve, reject));
  } catch (e) {
    console.warn('[recorder] could not decode the saved recording:', e);
    return null;
  } finally {
    ctx.close().catch(() => undefined);
  }
}

export default function AudioRecorder({ audioData, onSaveAudio, onBusyChange }: Props) {
  const [state, setState] = useState<'idle' | 'recording' | 'processing'>('idle');
  const [isPlaying, setIsPlaying] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [cleanUp, setCleanUp] = useState(true);
  const [error, setError] = useState('');
  /** The untouched take: trimming and noise reduction always start from this */
  const [raw, setRaw] = useState<AudioBuffer | null>(null);
  const [trim, setTrim] = useState<[number, number]>([0, 0]);

  const rawRef = useRef<AudioBuffer | null>(null);
  const chunks = useRef<Float32Array[]>([]);
  const stopCapture = useRef<(() => void) | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const sampleRate = useRef(44_100);

  const setTake = (buffer: AudioBuffer | null) => {
    rawRef.current = buffer;
    setRaw(buffer);
    setTrim([0, buffer?.duration ?? 0]);
  };

  // Load a recording saved earlier. A take made here is already in memory.
  useEffect(() => {
    if (!audioData) return setTake(null);
    if (rawRef.current) return;
    let cancelled = false;
    void decode(audioData).then((buffer) => {
      if (!cancelled && buffer && !rawRef.current) setTake(buffer);
    });
    return () => {
      cancelled = true;
    };
  }, [audioData]);

  useEffect(() => onBusyChange?.(state !== 'idle'), [state]);

  useEffect(() => {
    if (state !== 'recording') return;
    setSeconds(0);
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [state]);

  const stopPlayer = () => {
    player.current?.pause();
    player.current = null;
    setIsPlaying(false);
  };

  useEffect(
    () => () => {
      stopCapture.current?.();
      player.current?.pause();
      onBusyChange?.(false);
    },
    [],
  );

  /** Trim and clean the take, then hand it over. */
  const save = async (buffer: AudioBuffer, start: number, end: number, clean: boolean) => {
    const cut = start > 0 || end < buffer.duration ? trimAudioBuffer(buffer, start, end) : buffer;
    onSaveAudio(await readAsDataUrl(await processAudioBuffer(cut, clean)), cut.duration);
  };

  const reprocess = async (start: number, end: number, clean: boolean) => {
    if (!rawRef.current) return;
    stopPlayer();
    setState('processing');
    try {
      await save(rawRef.current, start, end, clean);
    } catch (e) {
      console.warn('[recorder] processing failed:', e);
      setError('That change could not be applied. Try again.');
    } finally {
      setState('idle');
    }
  };

  const record = async () => {
    setError('');
    stopPlayer();
    const Ctx = AudioContextClass();
    if (!Ctx || !navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot record audio. Try the latest Chrome or Safari.');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: cleanUp ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true } : true,
      });
    } catch {
      setError('Timings needs your microphone to record. Allow it in your browser settings, then try again.');
      return;
    }
    const ctx = new Ctx();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
    sampleRate.current = ctx.sampleRate;
    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    chunks.current = [];
    processor.onaudioprocess = (e) => chunks.current.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    source.connect(processor);
    processor.connect(ctx.destination); // it only runs while connected
    stopCapture.current = () => {
      processor.onaudioprocess = null;
      processor.disconnect();
      source.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      ctx.close().catch(() => undefined);
      stopCapture.current = null;
    };
    setState('recording');
  };

  const stop = async () => {
    stopCapture.current?.();
    setState('processing');
    try {
      const length = chunks.current.reduce((sum, c) => sum + c.length, 0);
      if (!length) throw new Error('No sound was captured');
      const buffer = new AudioBuffer({ numberOfChannels: 1, length, sampleRate: sampleRate.current });
      let offset = 0;
      for (const chunk of chunks.current) {
        buffer.copyToChannel(chunk as Float32Array<ArrayBuffer>, 0, offset);
        offset += chunk.length;
      }
      chunks.current = [];
      setTake(buffer);
      await save(buffer, 0, buffer.duration, cleanUp);
    } catch (e) {
      console.warn('[recorder] recording failed:', e);
      setError('That recording did not work. Please try again.');
    } finally {
      setState('idle');
    }
  };

  const togglePlay = () => {
    if (isPlaying) return stopPlayer();
    if (!audioData) return;
    const audio = new Audio(audioData);
    player.current = audio;
    audio.onended = () => setIsPlaying(false);
    setIsPlaying(true);
    audio.play().catch(() => {
      setIsPlaying(false);
      setError('This recording could not be played.');
    });
  };

  const recording = state === 'recording';
  const processing = state === 'processing';

  return (
    <div>
      <div className="flex items-center gap-2">
        {recording ? (
          <Button variant="danger" onClick={() => void stop()} className="flex-1 tabular-nums">
            <Square className="w-4 h-4 fill-current" /> Stop, {formatClock(seconds)}
          </Button>
        ) : audioData ? (
          <>
            <Button onClick={togglePlay} disabled={processing} className="flex-1">
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              {isPlaying ? 'Pause' : 'Listen'}
            </Button>
            <Button onClick={() => void record()} busy={processing} className="flex-1">
              {!processing && <Mic className="w-4 h-4" />} Record again
            </Button>
            <IconButton
              label="Delete recording"
              disabled={processing}
              onClick={() => { stopPlayer(); setTake(null); onSaveAudio('', 0); }}
            >
              <Trash2 className="w-5 h-5" />
            </IconButton>
          </>
        ) : (
          <Button variant="primary" onClick={() => void record()} busy={processing} className="flex-1">
            {!processing && <Mic className="w-4 h-4" />} {processing ? 'Saving' : 'Record'}
          </Button>
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}

      {!recording && raw && (
        <div className="mt-5">
          <WaveTrimmer
            buffer={raw}
            start={trim[0]}
            end={trim[1]}
            disabled={processing}
            onChange={(a, b) => setTrim([a, b])}
            onCommit={(a, b) => void reprocess(a, b, cleanUp)}
          />
        </div>
      )}

      {!recording && (
        <SwitchRow
          label="Reduce background noise"
          checked={cleanUp}
          disabled={processing}
          onChange={(on) => { setCleanUp(on); void reprocess(trim[0], trim[1], on); }}
        />
      )}
    </div>
  );
}
