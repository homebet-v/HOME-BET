"use client";

import { useCallback, useEffect, useRef } from "react";
import type { SlotTheme } from "@homebet/proveedores/catalog";
import { emptyGameSounds, type GameSoundSet } from "@/lib/game-sound-files";

type Cue = "spin" | "stop" | "impact" | "win" | "bonus";

function media(src: string | null, loop: boolean) {
  if (!src || typeof Audio === "undefined") return null;
  const audio = new Audio(src);
  audio.loop = loop;
  audio.preload = "auto";
  return audio;
}

function loudness(volume: number, scale: number) {
  return Math.max(0, Math.min(1, (volume / 100) * scale));
}

export function useSlotAudio(theme: SlotTheme, enabled: boolean, volume = 60, clips: GameSoundSet = emptyGameSounds) {
  const context = useRef<AudioContext | null>(null);
  const master = useRef<GainNode | null>(null);
  const audible = useRef(enabled);
  const level = useRef(volume);
  const clipsRef = useRef(clips);
  const spinning = useRef(false);
  const music = useRef<HTMLAudioElement | null>(null);
  const reels = useRef<HTMLAudioElement | null>(null);
  const win = useRef<HTMLAudioElement | null>(null);

  const syncMusic = useCallback((on: boolean, nextVolume: number) => {
    const bed = music.current;
    if (!bed) return;
    bed.volume = loudness(nextVolume, spinning.current ? 0.18 : 0.45);
    if (on && nextVolume > 0 && !document.hidden) void bed.play().catch(() => undefined);
    else bed.pause();
  }, []);

  useEffect(() => {
    clipsRef.current = clips;
    music.current?.pause();
    reels.current?.pause();
    win.current?.pause();
    music.current = media(clips.music, true);
    reels.current = media(clips.reels, true);
    win.current = media(clips.win, false);
    syncMusic(audible.current, level.current);
    return () => {
      music.current?.pause();
      reels.current?.pause();
      win.current?.pause();
    };
  }, [clips.music, clips.reels, clips.win, syncMusic]);

  const arm = useCallback((on: boolean, nextVolume = level.current) => {
    audible.current = on;
    level.current = nextVolume;
    if (context.current && master.current) {
      master.current.gain.setValueAtTime(on && !document.hidden ? 0.075 * nextVolume / 100 : 0, context.current.currentTime);
    }
    if (reels.current) reels.current.volume = loudness(nextVolume, 0.8);
    if (win.current) win.current.volume = loudness(nextVolume, 1);
    if (!on) {
      spinning.current = false;
      reels.current?.pause();
      win.current?.pause();
    }
    syncMusic(on, nextVolume);
  }, [syncMusic]);

  useEffect(() => { arm(enabled, volume); }, [enabled, volume, arm]);

  const stopWin = useCallback(() => {
    if (win.current) {
      win.current.onended = null;
      win.current.pause();
      win.current.currentTime = 0;
    }
    if (audible.current) syncMusic(true, level.current);
  }, [syncMusic]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        music.current?.pause();
        reels.current?.pause();
        if (context.current && master.current) master.current.gain.setValueAtTime(0, context.current.currentTime);
        return;
      }
      arm(audible.current, level.current);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      void context.current?.close();
      context.current = null;
      master.current = null;
    };
  }, [arm]);

  const play = useCallback((cue: Cue, column = 0) => {
    if (!audible.current || level.current === 0 || document.hidden) return;
    const files = clipsRef.current;
    if (cue === "stop" && column < 0) {
      spinning.current = false;
      reels.current?.pause();
      syncMusic(true, level.current);
      return;
    }
    if (cue === "spin" && column < 0 && reels.current && files.reels) {
      spinning.current = true;
      syncMusic(true, level.current);
      reels.current.volume = loudness(level.current, 0.8);
      reels.current.currentTime = 0;
      void reels.current.play().catch(() => undefined);
      return;
    }
    if (cue === "stop" && files.reels) return;
    if ((cue === "win" || cue === "bonus") && win.current && files.win) {
      spinning.current = false;
      reels.current?.pause();
      syncMusic(true, level.current);
      if (music.current) music.current.volume = loudness(level.current, 0.22);
      win.current.volume = loudness(level.current, 1);
      win.current.currentTime = 0;
      void win.current.play().catch(() => undefined);
      win.current.onended = () => { if (audible.current) syncMusic(true, level.current); };
      return;
    }
    try {
      if (!context.current) {
        context.current = new AudioContext();
        master.current = context.current.createGain();
        master.current.gain.value = 0.075 * level.current / 100;
        master.current.connect(context.current.destination);
      }
      const ctx = context.current;
      void ctx.resume().catch(() => { /* Audio may be unavailable. */ });
      if (cue === "impact") {
        const now = ctx.currentTime;
        const hit = ctx.createOscillator();
        const gain = ctx.createGain();
        hit.type = "triangle";
        hit.frequency.setValueAtTime(280 + column * 15, now);
        hit.frequency.exponentialRampToValueAtTime(70, now + 0.055);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.9, now + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        hit.connect(gain);
        gain.connect(master.current!);
        hit.onended = () => { hit.disconnect(); gain.disconnect(); };
        hit.start(now);
        hit.stop(now + 0.08);
        return;
      }
      const noteColumn = Math.max(0, column);
      const notes = cue === "bonus" ? [...theme.notes, theme.notes[0] * 2]
        : cue === "win" ? theme.notes
        : [theme.notes[cue === "stop" ? noteColumn : 0] / (cue === "spin" ? 2 : 1)];
      notes.forEach((frequency, index) => {
        const start = ctx.currentTime + index * 0.09;
        const duration = cue === "stop" ? 0.09 : 0.22;
        const oscillator = ctx.createOscillator();
        const envelope = ctx.createGain();
        oscillator.type = theme.voice;
        oscillator.frequency.setValueAtTime(frequency, start);
        if (cue === "spin") oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.5, start + duration);
        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(0.65, start + 0.008);
        envelope.gain.exponentialRampToValueAtTime(0.001, start + duration);
        oscillator.connect(envelope);
        envelope.connect(master.current!);
        oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
        oscillator.start(start);
        oscillator.stop(start + duration + 0.01);
      });
    } catch { /* Sound never affects the round. */ }
  }, [theme, syncMusic]);

  return { play, arm, stopWin };
}
