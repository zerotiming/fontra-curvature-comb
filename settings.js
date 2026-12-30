// Persistent settings for the Curvature Comb plugin. Pure logic, no DOM
// dependencies, so it can be unit-tested with plain Node.

export const STORAGE_KEY = "fontra-curvature-comb.settings.v2";

export const SETTING_LIMITS = Object.freeze({
  combScale: Object.freeze({ min: 0.005, max: 1 }),
  samples: Object.freeze({ min: 2, max: 200 }),
  opacity: Object.freeze({ min: 0, max: 1 }),
});

export const DEFAULT_COLORS = Object.freeze({
  start: "#2F7CF6",
  end: "#F5871F",
});

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toFiniteNumber(value, fallback) {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : fallback;
}

function positiveOr(value, fallback) {
  const number = toFiniteNumber(value, fallback);
  return number > 0 ? number : fallback;
}

function boolOr(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

function roundTo(value, decimals) {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/**
 * Normalize a CSS hex color to "#RRGGBB" (uppercase). Accepts "#rgb",
 * "rgb", "#rrggbb" and "rrggbb". Returns null for anything else.
 */
export function normalizeHexColor(value) {
  if (typeof value !== "string") {
    return null;
  }
  let hex = value.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    hex = hex
      .split("")
      .map((ch) => ch + ch)
      .join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
    return null;
  }
  return "#" + hex.toUpperCase();
}

/** Hex color plus alpha as a CSS rgba() string for canvas strokes. */
export function hexToRgba(hex, alpha = 1) {
  const normalized = normalizeHexColor(hex) || "#000000";
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  const a = clamp(toFiniteNumber(alpha, 1), 0, 1);
  return `rgba(${r}, ${g}, ${b}, ${roundTo(a, 4)})`;
}

/** Default settings. Color runs from low to high absolute curvature. */
export function defaultSettings(_unitsPerEm = 1000) {
  return Object.freeze({
    combScale: 0.1,
    samples: 20,
    opacity: 0.9,
    showEnvelope: true,
    showRibs: true,
    startColor: DEFAULT_COLORS.start,
    endColor: DEFAULT_COLORS.end,
  });
}

/**
 * Coerce arbitrary parsed JSON / partially edited data into a valid settings
 * object. Unknown keys are dropped, invalid values fall back to defaults or
 * are clamped into range.
 */
export function sanitizeSettings(raw, _unitsPerEm = 1000) {
  const defaults = defaultSettings();
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};

  const combScale = clamp(
    toFiniteNumber(src.combScale, defaults.combScale),
    SETTING_LIMITS.combScale.min,
    SETTING_LIMITS.combScale.max
  );
  const samples = Math.round(
    clamp(
      toFiniteNumber(src.samples, defaults.samples),
      SETTING_LIMITS.samples.min,
      SETTING_LIMITS.samples.max
    )
  );
  const opacity = clamp(
    toFiniteNumber(src.opacity, defaults.opacity),
    SETTING_LIMITS.opacity.min,
    SETTING_LIMITS.opacity.max
  );

  return Object.freeze({
    combScale,
    samples,
    opacity,
    showEnvelope: boolOr(src.showEnvelope, defaults.showEnvelope),
    showRibs: boolOr(src.showRibs, defaults.showRibs),
    startColor: normalizeHexColor(src.startColor) || defaults.startColor,
    endColor: normalizeHexColor(src.endColor) || defaults.endColor,
  });
}

function getDefaultStorage() {
  try {
    if (globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch (error) {
    // Access to localStorage can throw (privacy modes, sandboxed frames).
  }
  return null;
}

/**
 * Tiny observable settings store backed by localStorage. `get()` returns a
 * frozen snapshot; `set(patch)` merges a partial update, sanitizes, persists
 * and notifies subscribers. Subscribers also receive updates triggered by
 * `reset()`.
 */
export class SettingsStore {
  constructor({ storage, unitsPerEm = 1000, key = STORAGE_KEY } = {}) {
    this.storage = storage === undefined ? getDefaultStorage() : storage;
    this.key = key;
    this.unitsPerEm = positiveOr(unitsPerEm, 1000);
    this._listeners = new Set();
    this._settings = this._load();
  }

  _load() {
    let parsed = null;
    try {
      const raw = this.storage?.getItem(this.key);
      if (raw) {
        parsed = JSON.parse(raw);
      }
    } catch (error) {
      parsed = null;
    }
    return sanitizeSettings(parsed, this.unitsPerEm);
  }

  _save() {
    try {
      this.storage?.setItem(this.key, JSON.stringify(this._settings));
    } catch (error) {
      // Storage may be full or unavailable; the in-memory state still works.
    }
  }

  _notify() {
    for (const listener of [...this._listeners]) {
      try {
        listener(this._settings);
      } catch (error) {
        console.error("Curvature Comb: settings listener failed", error);
      }
    }
  }

  get() {
    return this._settings;
  }

  set(patch) {
    if (!patch || typeof patch !== "object") {
      return this._settings;
    }
    const merged = { ...this._settings, ...patch };
    const next = sanitizeSettings(merged, this.unitsPerEm);
    if (JSON.stringify(next) === JSON.stringify(this._settings)) {
      return this._settings;
    }
    this._settings = next;
    this._save();
    this._notify();
    return this._settings;
  }

  reset() {
    const next = defaultSettings(this.unitsPerEm);
    this._settings = next;
    try {
      this.storage?.removeItem(this.key);
    } catch (error) {
      // Ignore storage errors on reset.
    }
    this._notify();
    return this._settings;
  }

  setUnitsPerEm(unitsPerEm) {
    this.unitsPerEm = positiveOr(unitsPerEm, 1000);
  }

  subscribe(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }
}
