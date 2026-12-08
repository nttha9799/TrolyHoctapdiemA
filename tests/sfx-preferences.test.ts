import { beforeEach, describe, expect, it } from "vitest";
import {
  playSfx,
  readMotionPreference,
  readSoundEnabled,
  resolveReduceMotion,
  setSoundEnabledRuntime,
  THA_MOTION_STORAGE_KEY,
  THA_SOUND_STORAGE_KEY,
  writeMotionPreference,
  writeSoundEnabled,
} from "../src/lib/sfx";

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
  Object.defineProperty(window, "localStorage", {
    value: mockStorage,
    configurable: true,
  });
}

describe("THA sound & reduced motion preferences", () => {
  beforeEach(() => {
    installMockLocalStorage();
    window.localStorage.clear();
    setSoundEnabledRuntime(true);
  });

  it("defaults sound to enabled and motion preference to auto", () => {
    expect(readSoundEnabled()).toBe(true);
    expect(readMotionPreference()).toBe("auto");
  });

  it("persists sound enabled/muted preference in localStorage", () => {
    writeSoundEnabled(false);
    expect(window.localStorage.getItem(THA_SOUND_STORAGE_KEY)).toBe("false");
    expect(readSoundEnabled()).toBe(false);

    writeSoundEnabled(true);
    expect(window.localStorage.getItem(THA_SOUND_STORAGE_KEY)).toBe("true");
    expect(readSoundEnabled()).toBe(true);
  });

  it("persists motion preference and falls back safely on invalid values", () => {
    writeMotionPreference("on");
    expect(window.localStorage.getItem(THA_MOTION_STORAGE_KEY)).toBe("on");
    expect(readMotionPreference()).toBe("on");

    window.localStorage.setItem(THA_MOTION_STORAGE_KEY, "invalid-value");
    expect(readMotionPreference()).toBe("auto");
  });

  it("resolves reduced motion across auto, on, and off", () => {
    expect(resolveReduceMotion("auto", true)).toBe(true);
    expect(resolveReduceMotion("auto", false)).toBe(false);
    expect(resolveReduceMotion("on", false)).toBe(true);
    expect(resolveReduceMotion("off", true)).toBe(false);
  });

  it("safely no-ops playSfx when muted or AudioContext is unavailable", () => {
    setSoundEnabledRuntime(false);
    expect(playSfx("tap")).toBe(false);
    expect(playSfx("success")).toBe(false);

    setSoundEnabledRuntime(true);
    // jsdom has no AudioContext unless mocked
    expect(playSfx("success")).toBe(false);
  });
});
