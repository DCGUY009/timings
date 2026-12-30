import { describe, expect, it, vi } from 'vitest';
import { RoutineTimer } from '../timer/RoutineTimer';
import type { PracticeStep } from '../types';

const step = (over: Partial<PracticeStep>): PracticeStep => ({
  id: over.id ?? Math.random().toString(36),
  name: 'step',
  description: '',
  duration: 10,
  cue: 'single-chime',
  type: 'work',
  stepFormat: 'duration',
  ...over,
});

describe('RoutineTimer', () => {
  it('counts down a duration step from wall-clock time and moves on with one cue', () => {
    const onCue = vi.fn();
    const t = new RoutineTimer([step({ id: 'a', duration: 10 }), step({ id: 'b', duration: 5 })], { onCue });
    t.play(0);
    t.tick(3_500);
    expect(t.snapshot(3_500)).toMatchObject({ stepIdx: 0, timeLeft: 7, isPlaying: true });
    t.tick(10_000);
    expect(onCue).toHaveBeenCalledTimes(1);
    expect(t.snapshot(10_000)).toMatchObject({ stepIdx: 1, timeLeft: 5 });
  });

  it('catches up after a long throttled gap (background tab) without drifting', () => {
    const onFinish = vi.fn();
    const onCue = vi.fn();
    const t = new RoutineTimer([step({ duration: 10 }), step({ duration: 10 }), step({ duration: 10 })], { onFinish, onCue });
    t.play(0);
    t.tick(25_000); // one late tick
    expect(t.snapshot(25_000)).toMatchObject({ stepIdx: 2, timeLeft: 5 });
    expect(onCue).toHaveBeenCalledTimes(2);
    t.tick(30_000);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(t.snapshot(30_000)).toMatchObject({ isFinished: true, isPlaying: false });
  });

  it('pauses and resumes keeping the remaining time', () => {
    const t = new RoutineTimer([step({ duration: 60 })]);
    t.play(0);
    t.pause(20_000);
    expect(t.snapshot(500_000)).toMatchObject({ timeLeft: 40, isPlaying: false });
    t.play(500_000);
    t.tick(530_000);
    expect(t.snapshot(530_000).timeLeft).toBe(10);
    expect(Math.round(t.snapshot(530_000).activeMs / 1000)).toBe(50);
  });

  it('runs reps with rest between sets: announces each rep once', () => {
    const onRep = vi.fn();
    const onCue = vi.fn();
    // 2 sets x 3 reps, 2s pace, 5s rest
    const t = new RoutineTimer([step({ stepFormat: 'reps', sets: 2, reps: 3, repPace: 2, duration: 5 }), step({ id: 'z' })], {
      onRep,
      onCue,
    });
    t.play(0);
    expect(onRep).toHaveBeenLastCalledWith(1, false);
    t.tick(2_000);
    t.tick(4_000);
    expect(onRep.mock.calls.map((c) => c[0])).toEqual([1, 2, 3]);
    t.tick(6_000); // set 1 done -> rest
    expect(t.snapshot(6_000)).toMatchObject({ sub: 'rest', set: 1, timeLeft: 5 });
    expect(onCue).toHaveBeenCalledTimes(1);
    t.tick(11_000); // rest done -> set 2 rep 1
    expect(onRep).toHaveBeenLastCalledWith(1, true);
    expect(t.snapshot(11_000)).toMatchObject({ sub: 'work', set: 2, rep: 1 });
    t.tick(17_000); // set 2 done -> next step
    expect(t.snapshot(17_000)).toMatchObject({ stepIdx: 1 });
    expect(onRep).toHaveBeenCalledTimes(6);
  });

  it('advances audio loops only on audio end, and never times them', () => {
    const t = new RoutineTimer([step({ stepFormat: 'audio-loop', reps: 2 }), step({ id: 'after' })]);
    t.play(0);
    t.tick(999_999);
    expect(t.snapshot(999_999)).toMatchObject({ stepIdx: 0, rep: 1 });
    expect(t.audioLoopEnded(1_000)).toBe(true);
    expect(t.snapshot(1_000).rep).toBe(2);
    expect(t.audioLoopEnded(2_000)).toBe(false);
    expect(t.snapshot(2_000).stepIdx).toBe(1);
  });

  it('skip and reset', () => {
    const t = new RoutineTimer([step({ duration: 30 }), step({ duration: 30 })]);
    t.play(0);
    t.tick(10_000);
    t.reset(10_000);
    expect(t.snapshot(10_000)).toMatchObject({ stepIdx: 0, timeLeft: 30, isPlaying: false });
    t.next(10_000);
    expect(t.snapshot(10_000)).toMatchObject({ stepIdx: 1, timeLeft: 30 });
    t.next(10_000);
    expect(t.snapshot(10_000).isFinished).toBe(true);
  });

  it('emits a tick sound once per whole second', () => {
    const onSecond = vi.fn();
    const t = new RoutineTimer([step({ duration: 5 })], { onSecond });
    t.play(0);
    for (let ms = 0; ms <= 3_000; ms += 200) t.tick(ms);
    expect(onSecond).toHaveBeenCalledTimes(3);
  });

  it('counts skipped steps but not completed ones', () => {
    const t = new RoutineTimer([step({ duration: 5 }), step({ id: 'b', duration: 5 }), step({ id: 'c', duration: 5 })]);
    t.play(0);
    t.tick(5_000);
    t.next(6_000);
    t.tick(11_000);
    expect(t.snapshot(11_000)).toMatchObject({ isFinished: true, skipped: 1 });
  });

  it('goes back to the previous step only right at the start of a step', () => {
    const t = new RoutineTimer([step({ duration: 30 }), step({ id: 'b', duration: 30 })]);
    t.play(0);
    t.tick(30_000);
    t.back(40_000); // 10 s in: restart, still playing
    expect(t.snapshot(40_000)).toMatchObject({ stepIdx: 1, timeLeft: 30, isPlaying: true });
    t.back(41_000); // pressed again straight away
    expect(t.snapshot(41_000)).toMatchObject({ stepIdx: 0, timeLeft: 30, isPlaying: true });
    t.back(41_500); // nothing before the first step
    expect(t.snapshot(41_500)).toMatchObject({ stepIdx: 0, timeLeft: 30 });
  });

  it('stops counting a step as skipped once the person goes back and finishes it', () => {
    const t = new RoutineTimer([step({ duration: 5 }), step({ id: 'b', duration: 5 })]);
    t.play(0);
    t.next(1_000);
    expect(t.snapshot(1_000)).toMatchObject({ stepIdx: 1, skipped: 1, completed: 0 });
    t.back(1_500);
    t.tick(6_500);
    expect(t.snapshot(6_500)).toMatchObject({ stepIdx: 1, skipped: 0, completed: 1 });
    t.back(7_000); // back again, then skip it for real
    t.next(7_500);
    expect(t.snapshot(7_500)).toMatchObject({ skipped: 1, completed: 0 });
  });

  it('goes straight to the next set when there is no rest', () => {
    const onCue = vi.fn();
    const t = new RoutineTimer([step({ stepFormat: 'reps', sets: 2, reps: 2, repPace: 1, duration: 0 }), step({ id: 'z' })], { onCue });
    t.play(0);
    t.tick(2_000);
    expect(t.snapshot(2_000)).toMatchObject({ stepIdx: 0, set: 2, rep: 1, sub: 'work', timeLeft: 1 });
    t.tick(4_000);
    expect(t.snapshot(4_000).stepIdx).toBe(1);
    expect(onCue).toHaveBeenCalledTimes(2);
  });

  it('stays paused when going back while paused', () => {
    const t = new RoutineTimer([step({ duration: 30 })]);
    t.play(0);
    t.pause(10_000);
    t.back(60_000);
    expect(t.snapshot(60_000)).toMatchObject({ timeLeft: 30, isPlaying: false });
  });
});
