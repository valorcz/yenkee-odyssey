import { CUSTOM_RGB_BYTES, hexToRgb } from "./protocol.js";

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0,
    g = 0,
    b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

/**
 * Perceptual LED brightness curve so brightness=1..2 still looks clearly luminous
 * like real SMD keyboard LEDs instead of muddy/dim.
 */
export function perceptualIntensity(brightness, mode) {
  const b = Number(brightness);
  if (b <= 0 || Number(mode) === 20) return 0;
  return Math.min(1, 0.34 + 0.66 * Math.pow(Math.min(5, b) / 5, 0.5));
}

/**
 * Compute vivid LED color { r, g, b, intensity } for a single key at time `tSec`.
 */
export function computeKeyLed(key, state, customRgb, tSec) {
  const mode = Number(state.mode);
  const intensity = perceptualIntensity(state.brightness, mode);
  if (intensity === 0) {
    return { r: 0, g: 0, b: 0, intensity: 0 };
  }

  if (mode === 19 || mode === 0xfe) {
    const off = key.led * 3;
    const r = customRgb[off] ?? 0;
    const g = customRgb[off + 1] ?? 0;
    const b = customRgb[off + 2] ?? 0;
    if (r === 0 && g === 0 && b === 0) {
      return { r: 0, g: 0, b: 0, intensity: 0 };
    }
    return { r, g, b, intensity };
  }

  let baseRgb = [255, 114, 0];
  try {
    baseRgb = hexToRgb(state.colorHex);
  } catch {
    // keep default
  }

  const speedHz = 0.35 + Number(state.speed) * 0.35;
  const dir = Number(state.direction) === 1 ? -1 : 1;
  const nx = (key.x + key.w * 0.5) / 16.25;
  const ny = (key.y + key.h * 0.5) / 6.25;

  if (mode === 6) {
    // Normal (static)
    const [r, g, b] = state.rainbow ? hslToRgb(nx * 320, 0.92, 0.55) : baseRgb;
    return { r, g, b, intensity };
  }

  if (mode === 5) {
    // Breath
    const pulse = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(tSec * speedHz * Math.PI * 2));
    const [r, g, b] = state.rainbow ? hslToRgb((tSec * 40) % 360, 0.92, 0.55) : baseRgb;
    return { r, g, b, intensity: intensity * pulse };
  }

  if (mode === 4) {
    // Spectrum cycle
    const [r, g, b] = hslToRgb((tSec * speedHz * 90) % 360, 0.92, 0.55);
    return { r, g, b, intensity };
  }

  if (mode === 1 || mode === 2 || mode === 13 || mode === 12 || mode === 16) {
    // Corrugated / Cloud / Wave / Roll / Scan
    const phase = (nx * 300 - dir * tSec * speedHz * 160) % 360;
    if (state.rainbow) {
      const [r, g, b] = hslToRgb(phase, 0.92, 0.55);
      return { r, g, b, intensity };
    }
    const wave = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin((phase * Math.PI) / 180));
    return { r: baseRgb[0], g: baseRgb[1], b: baseRgb[2], intensity: intensity * wave };
  }

  if (mode === 3 || mode === 8 || mode === 9 || mode === 11) {
    // Serpentine / Ripples / Traverse / Flowers
    const dist = Math.hypot(nx - 0.5, ny - 0.5);
    const phase = (dist * 360 - dir * tSec * speedHz * 180) % 360;
    if (state.rainbow) {
      const [r, g, b] = hslToRgb(phase, 0.92, 0.55);
      return { r, g, b, intensity };
    }
    const pulse = 0.24 + 0.76 * (0.5 + 0.5 * Math.cos((phase * Math.PI) / 180));
    return { r: baseRgb[0], g: baseRgb[1], b: baseRgb[2], intensity: intensity * pulse };
  }

  if (mode === 10 || mode === 15) {
    // Stars / Rain
    const hash =
      Math.sin(key.led * 12.9898 + Math.floor(tSec * speedHz * 3) * 78.233) * 43758.5453;
    const spark = hash - Math.floor(hash) > 0.72 ? 1.0 : 0.16;
    const [r, g, b] = state.rainbow
      ? hslToRgb((key.led * 37 + tSec * 60) % 360, 0.92, 0.55)
      : baseRgb;
    return { r, g, b, intensity: intensity * spark };
  }

  if (mode === 17) {
    // Surmount
    const perimeter = nx < 0.08 || nx > 0.92 || ny < 0.12 || ny > 0.86;
    const [r, g, b] = state.rainbow
      ? hslToRgb((nx * 180 + ny * 180 + tSec * speedHz * 80) % 360, 0.92, 0.55)
      : baseRgb;
    return { r, g, b, intensity: intensity * (perimeter ? 1.0 : 0.45) };
  }

  const wave = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(nx * 6 + ny * 4 + tSec * speedHz * 4));
  const [r, g, b] = state.rainbow
    ? hslToRgb((nx * 240 + tSec * speedHz * 90) % 360, 0.92, 0.55)
    : baseRgb;
  return { r, g, b, intensity: intensity * wave };
}

export function computeKeyPreviewColor(key, state, customRgb, tSec) {
  const { r, g, b, intensity } = computeKeyLed(key, state, customRgb, tSec);
  return [
    Math.round(r * intensity),
    Math.round(g * intensity),
    Math.round(b * intensity),
  ];
}

/**
 * Build a 384-byte (128 * 3 RGB) frame suitable for Direct RAM mode (0xFE / cmd 0x12).
 */
export function buildPreviewFrame(keymap, state, customRgb, tSec = 0) {
  const frame = new Uint8Array(CUSTOM_RGB_BYTES);
  const baseIntensity = perceptualIntensity(state.brightness, state.mode);
  const hwScale =
    Number(state.brightness) <= 0 || Number(state.mode) === 20
      ? 0
      : Math.min(1, Number(state.brightness) / 5);

  for (const key of keymap) {
    const off = key.led * 3;
    const led = computeKeyLed(key, state, customRgb, tSec);
    const mod =
      baseIntensity > 0 ? Math.min(1, Math.max(0, led.intensity / baseIntensity)) : 0;
    frame[off] = Math.round(led.r * mod * hwScale);
    frame[off + 1] = Math.round(led.g * mod * hwScale);
    frame[off + 2] = Math.round(led.b * mod * hwScale);
  }
  return frame;
}
