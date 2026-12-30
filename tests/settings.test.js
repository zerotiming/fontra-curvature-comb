import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEFAULT_COLORS,
  SETTING_LIMITS,
  STORAGE_KEY,
  SettingsStore,
  defaultSettings,
  hexToRgba,
  normalizeHexColor,
  sanitizeSettings,
} from "../settings.js";

function makeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

describe("defaultSettings", () => {
  it("uses a horizontal gradient across half an em and the default colors", () => {
    const settings = defaultSettings(1000);
    assert.deepEqual(settings.gradientStart, { x: 0, y: 0 });
    assert.deepEqual(settings.gradientEnd, { x: 500, y: 0 });
    assert.equal(settings.startColor, DEFAULT_COLORS.start);
    assert.equal(settings.endColor, DEFAULT_COLORS.end);
    assert.equal(settings.combScale, 1);
    assert.equal(settings.samples, 20);
    assert.equal(settings.opacity, 0.9);
    assert.equal(settings.showEnvelope, true);
    assert.equal(settings.showRibs, true);
    assert.equal(settings.absoluteCurvature, false);
    assert.equal(settings.showGradientAxis, false);
  });

  it("derives the default gradient end from the font's UPM", () => {
    assert.equal(defaultSettings(2048).gradientEnd.x, 1024);
    assert.equal(defaultSettings(1000).gradientEnd.x, 500);
    assert.equal(defaultSettings(0).gradientEnd.x, 500);
    assert.equal(defaultSettings(undefined).gradientEnd.x, 500);
    assert.equal(defaultSettings(-100).gradientEnd.x, 500);
  });

  it("returns frozen objects", () => {
    const settings = defaultSettings(1000);
    assert.ok(Object.isFrozen(settings));
    assert.ok(Object.isFrozen(settings.gradientStart));
    assert.throws(() => {
      settings.combScale = 2;
    }, TypeError);
    assert.throws(() => {
      settings.gradientEnd.x = 1;
    }, TypeError);
  });
});

describe("color helpers", () => {
  it("normalizes 3 and 6 digit hex colors", () => {
    assert.equal(normalizeHexColor("#abc"), "#AABBCC");
    assert.equal(normalizeHexColor("abc"), "#AABBCC");
    assert.equal(normalizeHexColor(" #2f7cf6 "), "#2F7CF6");
    assert.equal(normalizeHexColor("#2F7CF6"), "#2F7CF6");
    assert.equal(normalizeHexColor("2f7cf6"), "#2F7CF6");
  });

  it("rejects invalid colors", () => {
    for (const value of ["", "#", "#12", "#12345", "#1234567", "#gggggg", "red", "rgb(1,2,3)", null, undefined, 42, {}]) {
      assert.equal(normalizeHexColor(value), null, `expected null for ${String(value)}`);
    }
  });

  it("builds rgba strings with clamped alpha", () => {
    assert.equal(hexToRgba("#2F7CF6", 1), "rgba(47, 124, 246, 1)");
    assert.equal(hexToRgba("#2f7cf6", 0.5), "rgba(47, 124, 246, 0.5)");
    assert.equal(hexToRgba("#abc", 0), "rgba(170, 187, 204, 0)");
    assert.equal(hexToRgba("nope", 2), "rgba(0, 0, 0, 1)");
    assert.equal(hexToRgba("#ffffff", -1), "rgba(255, 255, 255, 0)");
    assert.equal(hexToRgba("#ffffff", NaN), "rgba(255, 255, 255, 1)");
    assert.equal(hexToRgba("rgb(1,2,3)", 1), "rgba(0, 0, 0, 1)");
  });
});

describe("sanitizeSettings", () => {
  it("returns defaults for missing or non-object input", () => {
    for (const input of [undefined, null, 42, "hello", [], true]) {
      assert.deepEqual(sanitizeSettings(input, 1000), defaultSettings(1000));
    }
  });

  it("clamps and rounds numeric fields", () => {
    const low = sanitizeSettings(
      { combScale: -5, samples: 0.4, opacity: -2 },
      1000
    );
    assert.equal(low.combScale, SETTING_LIMITS.combScale.min);
    assert.equal(low.samples, SETTING_LIMITS.samples.min);
    assert.equal(low.opacity, 0);

    const high = sanitizeSettings(
      { combScale: 999, samples: 500.7, opacity: 2 },
      1000
    );
    assert.equal(high.combScale, SETTING_LIMITS.combScale.max);
    assert.equal(high.samples, SETTING_LIMITS.samples.max);
    assert.equal(high.opacity, 1);

    const rounded = sanitizeSettings({ samples: 12.6 }, 1000);
    assert.equal(rounded.samples, 13);
  });

  it("accepts numeric strings and falls back for NaN / garbage", () => {
    const settings = sanitizeSettings(
      { combScale: "2.5", samples: "not a number", opacity: "0.25" },
      1000
    );
    assert.equal(settings.combScale, 2.5);
    assert.equal(settings.samples, 20);
    assert.equal(settings.opacity, 0.25);
  });

  it("sanitizes colors", () => {
    const settings = sanitizeSettings(
      { startColor: "#f00", endColor: "nope" },
      1000
    );
    assert.equal(settings.startColor, "#FF0000");
    assert.equal(settings.endColor, DEFAULT_COLORS.end);
  });

  it("sanitizes gradient points and keeps them within generous bounds", () => {
    const settings = sanitizeSettings(
      {
        gradientStart: { x: -123.456, y: "50" },
        gradientEnd: { x: 1e9, y: NaN },
      },
      1000
    );
    assert.deepEqual(settings.gradientStart, { x: -123.46, y: 50 });
    assert.deepEqual(settings.gradientEnd, { x: 100000, y: 0 });

    const missing = sanitizeSettings({ gradientStart: "bad", gradientEnd: [1, 2] }, 2048);
    assert.deepEqual(missing.gradientStart, { x: 0, y: 0 });
    assert.deepEqual(missing.gradientEnd, { x: 1024, y: 0 });
  });

  it("keeps boolean flags strict and drops unknown keys", () => {
    const settings = sanitizeSettings(
      {
        showEnvelope: false,
        showRibs: 0,
        absoluteCurvature: "yes",
        showGradientAxis: true,
        bogus: "ignored",
      },
      1000
    );
    assert.equal(settings.showEnvelope, false);
    assert.equal(settings.showRibs, true);
    assert.equal(settings.absoluteCurvature, false);
    assert.equal(settings.showGradientAxis, true);
    assert.equal("bogus" in settings, false);
    assert.deepEqual(
      Object.keys(settings).sort(),
      [
        "absoluteCurvature",
        "combScale",
        "endColor",
        "gradientEnd",
        "gradientStart",
        "opacity",
        "samples",
        "showEnvelope",
        "showGradientAxis",
        "showRibs",
        "startColor",
      ]
    );
  });
});

describe("SettingsStore", () => {
  it("starts with defaults when storage is empty", () => {
    const storage = makeStorage();
    const store = new SettingsStore({ storage, unitsPerEm: 1000 });
    assert.equal(store.key, STORAGE_KEY);
    assert.deepEqual(store.get(), defaultSettings(1000));
    assert.equal(storage.data.size, 0);
  });

  it("persists updates and notifies subscribers", () => {
    const storage = makeStorage();
    const store = new SettingsStore({ storage, unitsPerEm: 1000 });
    const seen = [];
    const unsubscribe = store.subscribe((settings) => seen.push(settings));

    const result = store.set({ combScale: 2.5, samples: 32 });
    assert.equal(result.combScale, 2.5);
    assert.equal(result.samples, 32);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].combScale, 2.5);

    const persisted = JSON.parse(storage.getItem(STORAGE_KEY));
    assert.equal(persisted.combScale, 2.5);
    assert.equal(persisted.samples, 32);

    unsubscribe();
    store.set({ combScale: 3 });
    assert.equal(seen.length, 1);
    assert.equal(store.get().combScale, 3);
  });

  it("does not notify when nothing actually changes", () => {
    const storage = makeStorage();
    const store = new SettingsStore({ storage, unitsPerEm: 1000 });
    let calls = 0;
    store.subscribe(() => calls++);

    store.set({ combScale: 1 }); // already the default
    store.set({ combScale: 999 }); // clamps to 10 (a change)
    assert.equal(calls, 1);
    store.set({ combScale: 50 }); // still clamps to 10
    assert.equal(calls, 1);
    store.set(); // ignored
    store.set(null); // ignored
    store.set("nope"); // ignored
    assert.equal(calls, 1);
  });

  it("merges partial gradient point updates", () => {
    const storage = makeStorage();
    const store = new SettingsStore({ storage, unitsPerEm: 1000 });
    store.set({ gradientStart: { x: 10 } });
    assert.deepEqual(store.get().gradientStart, { x: 10, y: 0 });
    store.set({ gradientStart: { y: 20 } });
    assert.deepEqual(store.get().gradientStart, { x: 10, y: 20 });
    store.set({ gradientEnd: { x: 700, y: 300 }, endColor: "#00ff00" });
    assert.deepEqual(store.get().gradientEnd, { x: 700, y: 300 });
    assert.equal(store.get().endColor, "#00FF00");
    // Existing values not mentioned in the patch are untouched.
    assert.equal(store.get().combScale, 1);
    assert.equal(store.get().startColor, DEFAULT_COLORS.start);
  });

  it("loads persisted settings in a new store, sanitizing on the way", () => {
    const storage = makeStorage();
    const store = new SettingsStore({ storage, unitsPerEm: 1000 });
    store.set({ combScale: 4, gradientStart: { x: 12.5, y: -8 }, startColor: "#123456" });

    const reloaded = new SettingsStore({ storage, unitsPerEm: 1000 });
    assert.equal(reloaded.get().combScale, 4);
    assert.deepEqual(reloaded.get().gradientStart, { x: 12.5, y: -8 });
    assert.equal(reloaded.get().startColor, "#123456");

    storage.setItem(STORAGE_KEY, JSON.stringify({ combScale: 500, samples: "x", startColor: "not-a-color" }));
    const sanitized = new SettingsStore({ storage, unitsPerEm: 1000 });
    assert.equal(sanitized.get().combScale, 10);
    assert.equal(sanitized.get().samples, 20);
    assert.equal(sanitized.get().startColor, DEFAULT_COLORS.start);
    // Unmentioned keys fall back to defaults, not to the previous file.
    assert.equal(sanitized.get().showEnvelope, true);
  });

  it("falls back to defaults for corrupt stored JSON", () => {
    const storage = makeStorage({ [STORAGE_KEY]: "{not json" });
    const store = new SettingsStore({ storage, unitsPerEm: 1000 });
    assert.deepEqual(store.get(), defaultSettings(1000));
  });

  it("rescues broken storage implementations", () => {
    const throwingStorage = {
      getItem() {
        throw new Error("nope");
      },
      setItem() {
        throw new Error("quota");
      },
      removeItem() {
        throw new Error("nope");
      },
    };
    const store = new SettingsStore({ storage: throwingStorage, unitsPerEm: 1000 });
    assert.equal(store.get().combScale, 1);
    // Updating and resetting still work in memory.
    store.set({ combScale: 2 });
    assert.equal(store.get().combScale, 2);
    store.reset();
    assert.equal(store.get().combScale, 1);

    const noStorage = new SettingsStore({ storage: null, unitsPerEm: 1000 });
    noStorage.set({ combScale: 3 });
    assert.equal(noStorage.get().combScale, 3);
  });

  it("reset restores defaults, removes the stored entry and notifies", () => {
    const storage = makeStorage();
    const store = new SettingsStore({ storage, unitsPerEm: 2048 });
    store.set({ combScale: 5, gradientEnd: { x: 10, y: 10 }, endColor: "#000000" });
    let calls = 0;
    let last;
    store.subscribe((settings) => {
      calls++;
      last = settings;
    });

    const reset = store.reset();
    assert.equal(calls, 1);
    assert.equal(reset.combScale, 1);
    assert.equal(reset.endColor, DEFAULT_COLORS.end);
    assert.deepEqual(reset.gradientEnd, { x: 1024, y: 0 });
    assert.equal(last, reset);
    assert.equal(storage.getItem(STORAGE_KEY), null);
  });

  it("isolates subscriber errors", () => {
    const store = new SettingsStore({ storage: makeStorage(), unitsPerEm: 1000 });
    let reached = 0;
    const originalError = console.error;
    console.error = () => {};
    try {
      store.subscribe(() => {
        throw new Error("listener failure");
      });
      store.subscribe(() => reached++);
      store.set({ combScale: 2 });
    } finally {
      console.error = originalError;
    }
    assert.equal(reached, 1);
    assert.equal(store.get().combScale, 2);
  });

  it("supports unsubscribe returned by subscribe", () => {
    const store = new SettingsStore({ storage: makeStorage(), unitsPerEm: 1000 });
    let calls = 0;
    const unsubscribe = store.subscribe(() => calls++);
    store.set({ combScale: 2 });
    assert.equal(calls, 1);
    unsubscribe();
    unsubscribe(); // idempotent
    store.set({ combScale: 3 });
    assert.equal(calls, 1);
  });
});
