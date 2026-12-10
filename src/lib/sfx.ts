export type SfxName =
  | "tap"
  | "success"
  | "correct"
  | "wrong"
  | "submit"
  | "timeup"
  | "xp"
  | "evolve"
  | "bell_break"
  | "bell_resume"
  | "bell_goal";
export type MotionPreference = "auto" | "on" | "off";

export const THA_SOUND_STORAGE_KEY = "tha_sound_enabled";
export const THA_MOTION_STORAGE_KEY = "tha_reduce_motion";

let sharedAudioCtx: AudioContext | null = null;
let runtimeSoundEnabled = true;
let lastTapTimestamp = 0;

function getSafeLocalStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readSoundEnabled(): boolean {
  const storage = getSafeLocalStorage();
  if (!storage) return true;
  try {
    const raw = storage.getItem(THA_SOUND_STORAGE_KEY);
    if (raw === "false" || raw === "0") return false;
    if (raw === "true" || raw === "1") return true;
    return true;
  } catch {
    return true;
  }
}

export function writeSoundEnabled(enabled: boolean): void {
  runtimeSoundEnabled = enabled;
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(THA_SOUND_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage write errors in restricted contexts
  }
}

export function readMotionPreference(): MotionPreference {
  const storage = getSafeLocalStorage();
  if (!storage) return "auto";
  try {
    const raw = storage.getItem(THA_MOTION_STORAGE_KEY);
    if (raw === "on" || raw === "off" || raw === "auto") {
      return raw;
    }
    return "auto";
  } catch {
    return "auto";
  }
}

export function writeMotionPreference(pref: MotionPreference): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(THA_MOTION_STORAGE_KEY, pref);
  } catch {
    // Ignore storage write errors in restricted contexts
  }
}

export function resolveReduceMotion(
  pref: MotionPreference,
  systemPrefersReduced: boolean
): boolean {
  if (pref === "on") return true;
  if (pref === "off") return false;
  return systemPrefersReduced;
}

export function setSoundEnabledRuntime(enabled: boolean): void {
  runtimeSoundEnabled = enabled;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }

  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => undefined);
  }

  return sharedAudioCtx;
}

/**
 * Unlocks / resumes the shared Web Audio context directly inside a user gesture
 * (e.g., pressing Start on the Study Timer) so countdown completion bells play cleanly on iOS/Safari.
 */
export function unlockAudioContext(): void {
  void getAudioContext();
}

function scheduleTone(
  ctx: AudioContext,
  options: {
    startOffset: number;
    duration: number;
    freqStart: number;
    freqEnd?: number;
    gain: number;
    type?: OscillatorType;
  }
) {
  const now = ctx.currentTime + options.startOffset;
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();

  osc.type = options.type ?? "sine";
  osc.frequency.setValueAtTime(options.freqStart, now);
  if (options.freqEnd && options.freqEnd !== options.freqStart) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, options.freqEnd),
      now + options.duration
    );
  }

  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.exponentialRampToValueAtTime(options.gain, now + Math.min(0.012, options.duration * 0.25));
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + options.duration);

  osc.connect(gainNode);
  gainNode.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + options.duration + 0.01);
}

/**
 * Play a gentle synthesized UI sound effect using Web Audio API.
 * Safe no-op on SSR, when muted, or when AudioContext is unavailable.
 */
export function playSfx(name: SfxName, options?: { force?: boolean }): boolean {
  if (typeof window === "undefined") return false;
  if (!options?.force && !runtimeSoundEnabled) return false;

  if (name === "tap") {
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (nowMs - lastTapTimestamp < 45) return false;
    lastTapTimestamp = nowMs;
  }

  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    switch (name) {
      case "tap":
        scheduleTone(ctx, {
          startOffset: 0,
          duration: 0.028,
          freqStart: 720,
          freqEnd: 420,
          gain: 0.045,
          type: "triangle",
        });
        break;
      case "success":
        scheduleTone(ctx, {
          startOffset: 0,
          duration: 0.09,
          freqStart: 523.25,
          gain: 0.07,
          type: "sine",
        });
        scheduleTone(ctx, {
          startOffset: 0.075,
          duration: 0.14,
          freqStart: 659.25,
          gain: 0.075,
          type: "sine",
        });
        break;
      case "correct":
        scheduleTone(ctx, {
          startOffset: 0,
          duration: 0.08,
          freqStart: 659.25,
          gain: 0.075,
          type: "sine",
        });
        scheduleTone(ctx, {
          startOffset: 0.07,
          duration: 0.15,
          freqStart: 880,
          gain: 0.08,
          type: "sine",
        });
        break;
      case "wrong":
        scheduleTone(ctx, {
          startOffset: 0,
          duration: 0.16,
          freqStart: 260,
          freqEnd: 195,
          gain: 0.07,
          type: "triangle",
        });
        break;
      case "submit":
        scheduleTone(ctx, {
          startOffset: 0,
          duration: 0.09,
          freqStart: 523.25,
          gain: 0.075,
          type: "sine",
        });
        scheduleTone(ctx, {
          startOffset: 0.075,
          duration: 0.09,
          freqStart: 659.25,
          gain: 0.08,
          type: "sine",
        });
        scheduleTone(ctx, {
          startOffset: 0.15,
          duration: 0.2,
          freqStart: 783.99,
          gain: 0.085,
          type: "sine",
        });
        break;
      case "timeup":
        scheduleTone(ctx, {
          startOffset: 0,
          duration: 0.09,
          freqStart: 440,
          gain: 0.08,
          type: "sine",
        });
        scheduleTone(ctx, {
          startOffset: 0.12,
          duration: 0.09,
          freqStart: 440,
          gain: 0.08,
          type: "sine",
        });
        scheduleTone(ctx, {
          startOffset: 0.24,
          duration: 0.16,
          freqStart: 392,
          gain: 0.08,
          type: "sine",
        });
        break;
      case "xp":
        scheduleTone(ctx, {
          startOffset: 0,
          duration: 0.075,
          freqStart: 1046.5,
          gain: 0.06,
          type: "sine",
        });
        scheduleTone(ctx, {
          startOffset: 0.065,
          duration: 0.14,
          freqStart: 1318.51,
          gain: 0.07,
          type: "sine",
        });
        break;
      case "evolve":
        scheduleTone(ctx, {
          startOffset: 0,
          duration: 0.09,
          freqStart: 523.25,
          gain: 0.08,
          type: "triangle",
        });
        scheduleTone(ctx, {
          startOffset: 0.08,
          duration: 0.09,
          freqStart: 659.25,
          gain: 0.085,
          type: "triangle",
        });
        scheduleTone(ctx, {
          startOffset: 0.16,
          duration: 0.09,
          freqStart: 783.99,
          gain: 0.09,
          type: "triangle",
        });
        scheduleTone(ctx, {
          startOffset: 0.24,
          duration: 0.28,
          freqStart: 1046.5,
          gain: 0.095,
          type: "sine",
        });
        break;
      case "bell_break":
        // Two warm gentle chime strikes: E5 -> B4
        scheduleTone(ctx, {
          startOffset: 0,
          duration: 0.28,
          freqStart: 659.25,
          gain: 0.11,
          type: "sine",
        });
        scheduleTone(ctx, {
          startOffset: 0.24,
          duration: 0.42,
          freqStart: 493.88,
          gain: 0.11,
          type: "sine",
        });
        scheduleTone(ctx, {
          startOffset: 0.68,
          duration: 0.45,
          freqStart: 659.25,
          gain: 0.08,
          type: "sine",
        });
        break;
      case "bell_resume":
        // Three rising notes to welcome back to a new study session: C5 -> E5 -> G5
        scheduleTone(ctx, {
          startOffset: 0,
          duration: 0.16,
          freqStart: 523.25,
          gain: 0.1,
          type: "triangle",
        });
        scheduleTone(ctx, {
          startOffset: 0.15,
          duration: 0.16,
          freqStart: 659.25,
          gain: 0.1,
          type: "triangle",
        });
        scheduleTone(ctx, {
          startOffset: 0.3,
          duration: 0.35,
          freqStart: 783.99,
          gain: 0.11,
          type: "sine",
        });
        break;
      case "bell_goal":
        // Uplifting 4-note chord arpeggio on completing today's course goal
        scheduleTone(ctx, { startOffset: 0, duration: 0.14, freqStart: 523.25, gain: 0.09, type: "sine" });
        scheduleTone(ctx, { startOffset: 0.11, duration: 0.14, freqStart: 659.25, gain: 0.09, type: "sine" });
        scheduleTone(ctx, { startOffset: 0.22, duration: 0.14, freqStart: 783.99, gain: 0.1, type: "sine" });
        scheduleTone(ctx, { startOffset: 0.33, duration: 0.45, freqStart: 1046.5, gain: 0.11, type: "sine" });
        break;
    }
    return true;
  } catch {
    return false;
  }
}
