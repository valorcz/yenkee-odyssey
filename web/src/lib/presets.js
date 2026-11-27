import { KEYMAP } from "./keymap.js";
import {
  CUSTOM_RGB_BYTES,
  LED_COUNT,
  MODES,
  POLLING_RATE_TO_CODE,
  hexToRgb,
  rgbToHex,
} from "./protocol.js";

export const LAYOUT_SCHEMA = "yenkee-odyssey/v1";
export const USER_LAYOUTS_STORAGE_KEY = "odyssey_saved_layouts_v1";

const DEFAULT_SETTINGS = {
  mode: 6,
  colorHex: "#FF7200",
  rainbow: false,
  brightness: 3,
  speed: 2,
  direction: 255,
  submode: 0,
  pollingRate: 1000,
  winLock: false,
  wasdSwap: false,
};

const KEY_ID_TO_LED = new Map();
for (const k of KEYMAP) {
  KEY_ID_TO_LED.set(k.id.toLowerCase(), k.led);
}

const KEY_ALIASES = {
  escape: 0,
  delete: 13,
  grave: 15,
  backtick: 15,
  minus: 26,
  equals: 27,
  backspace: 28,
  lbracket: 41,
  rbracket: 42,
  backslash: 43,
  capslock: 45,
  semicolon: 55,
  quote: 56,
  apostrophe: 56,
  lshift: 60,
  left_shift: 60,
  "left shift": 60,
  comma: 69,
  period: 70,
  slash: 71,
  rshift: 72,
  right_shift: 72,
  "right shift": 72,
  rightshift: 72,
  arrowup: 73,
  "↑": 73,
  pageup: 59,
  pagedown: 74,
  lctrl: 75,
  left_ctrl: 75,
  "left ctrl": 75,
  windows: 76,
  super: 76,
  lalt: 77,
  left_alt: 77,
  "left alt": 77,
  spacebar: 81,
  ralt: 84,
  right_alt: 84,
  "right alt": 84,
  rctrl: 86,
  right_ctrl: 86,
  "right ctrl": 86,
  arrowleft: 87,
  "←": 87,
  arrowdown: 88,
  "↓": 88,
  arrowright: 89,
  "→": 89,
  knob: 14,
  vol: 14,
};

for (const [alias, led] of Object.entries(KEY_ALIASES)) {
  KEY_ID_TO_LED.set(alias, led);
}

const MODE_ALIAS_TO_ID = new Map();
for (const m of MODES) {
  MODE_ALIAS_TO_ID.set(m.name.toLowerCase(), m.id);
}
MODE_ALIAS_TO_ID.set("static", 6);
MODE_ALIAS_TO_ID.set("direct", 0xfe);
MODE_ALIAS_TO_ID.set("audio wave", 0xfe);
MODE_ALIAS_TO_ID.set("shadow", 0xfe);

function normalizeHexColor(value, label = "color") {
  if (typeof value !== "string") {
    throw new Error(`Invalid ${label}: expected hex string like #FF7200`);
  }
  const [r, g, b] = hexToRgb(value);
  return rgbToHex(r, g, b);
}

/**
 * Convert a 384-byte RGB table into { defaultHex, keys } using the most common
 * key color as `defaultHex` so exported YAML stays compact and readable.
 */
export function customRgbToMap(customRgb) {
  const counts = new Map();
  const perKeyHex = [];
  for (const k of KEYMAP) {
    const off = k.led * 3;
    const r = customRgb?.[off] ?? 0;
    const g = customRgb?.[off + 1] ?? 0;
    const b = customRgb?.[off + 2] ?? 0;
    const hex = rgbToHex(r, g, b);
    perKeyHex.push([k.id, hex]);
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }

  let defaultHex = "#000000";
  let bestCount = -1;
  for (const [hex, count] of counts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      defaultHex = hex;
    }
  }

  const keys = {};
  for (const [id, hex] of perKeyHex) {
    if (hex !== defaultHex) {
      keys[id] = hex;
    }
  }
  return { defaultHex, keys };
}

/**
 * Resolve a key identifier (canonical ID, alias, or LED index) to LED slot 0..127.
 */
export function resolveKeyLed(rawKey) {
  const keyStr = String(rawKey).trim();
  const lower = keyStr.toLowerCase();
  if (KEY_ID_TO_LED.has(lower)) {
    return KEY_ID_TO_LED.get(lower);
  }
  const ledMatch = /^(?:led[_\s#-]*)?(\d+)$/i.exec(keyStr);
  if (ledMatch) {
    const idx = Number(ledMatch[1]);
    if (Number.isInteger(idx) && idx >= 0 && idx < LED_COUNT) {
      return idx;
    }
  }
  throw new Error(`Unknown key name "${keyStr}" in per_key.keys`);
}

/**
 * Build a 384-byte RGB buffer from a base color and sparse key overrides.
 */
export function mapToCustomRgb(defaultHex = "#000000", keysObj = {}) {
  const buf = new Uint8Array(CUSTOM_RGB_BYTES);
  const [r0, g0, b0] = hexToRgb(normalizeHexColor(defaultHex, "per_key.default"));
  for (const k of KEYMAP) {
    const off = k.led * 3;
    buf[off] = r0;
    buf[off + 1] = g0;
    buf[off + 2] = b0;
  }

  if (keysObj && typeof keysObj === "object") {
    for (const [rawKey, rawColor] of Object.entries(keysObj)) {
      const led = resolveKeyLed(rawKey);
      const [r, g, b] = hexToRgb(normalizeHexColor(rawColor, `key "${rawKey}"`));
      const off = led * 3;
      buf[off] = r;
      buf[off + 1] = g;
      buf[off + 2] = b;
    }
  }
  return buf;
}

function makePreset({ id, name, description, settings = {}, defaultHex = "#000000", keys = {} }) {
  const normalizedSettings = { ...DEFAULT_SETTINGS, ...settings };
  const customRgb = mapToCustomRgb(defaultHex, keys);
  return {
    id,
    name,
    description,
    builtin: true,
    settings: normalizedSettings,
    customRgb,
  };
}

export const BUILT_IN_PRESETS = [
  makePreset({
    id: "builtin-programming",
    name: "Programming",
    description: "Slate base with cyan modifiers, green Enter, orange Back/Del, red Esc",
    settings: {
      mode: 19,
      colorHex: "#00A8FF",
      rainbow: false,
      brightness: 3,
      pollingRate: 1000,
    },
    defaultHex: "#1E293B",
    keys: {
      Esc: "#FF3B30",
      Tab: "#00A8FF",
      Caps: "#00A8FF",
      LShift: "#00A8FF",
      RShift: "#00A8FF",
      LCtrl: "#00A8FF",
      RCtrl: "#00A8FF",
      Win: "#00A8FF",
      LAlt: "#00A8FF",
      RAlt: "#00A8FF",
      Fn: "#00A8FF",
      Enter: "#00E060",
      Back: "#FF7200",
      Del: "#FF7200",
      "[": "#00D0FF",
      "]": "#00D0FF",
      "\\": "#00D0FF",
      ";": "#00D0FF",
      "'": "#00D0FF",
      Up: "#F59E0B",
      Down: "#F59E0B",
      Left: "#F59E0B",
      Right: "#F59E0B",
    },
  }),
  makePreset({
    id: "builtin-gaming-fps",
    name: "Gaming (FPS)",
    description: "Dark surround, emerald WASD, orange weapons 1–5, Win-lock enabled",
    settings: {
      mode: 19,
      colorHex: "#00E060",
      rainbow: false,
      brightness: 4,
      pollingRate: 1000,
      winLock: true,
    },
    defaultHex: "#000000",
    keys: {
      Esc: "#FF2020",
      "1": "#FF7200",
      "2": "#FF7200",
      "3": "#FF7200",
      "4": "#FF7200",
      "5": "#FF7200",
      W: "#00E060",
      A: "#00E060",
      S: "#00E060",
      D: "#00E060",
      Q: "#00A8FF",
      E: "#00A8FF",
      R: "#F59E0B",
      F: "#F59E0B",
      LShift: "#0088FF",
      LCtrl: "#0088FF",
      Space: "#0088FF",
    },
  }),
  makePreset({
    id: "builtin-minimal-warm",
    name: "Minimal Warm",
    description: "Normal static warm amber #FF7200 at subtle brightness 2",
    settings: {
      mode: 6,
      colorHex: "#FF7200",
      rainbow: false,
      brightness: 2,
      pollingRate: 1000,
    },
  }),
  makePreset({
    id: "builtin-stealth-off",
    name: "Stealth Off",
    description: "Backlight off at 1000 Hz polling rate",
    settings: {
      mode: 20,
      colorHex: "#FFFFFF",
      rainbow: false,
      brightness: 0,
      pollingRate: 1000,
    },
  }),
];

const YAML_RESERVED = new Set(["true", "false", "yes", "no", "on", "off", "null", "~"]);

function formatYamlKey(key) {
  const s = String(key);
  if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(s) && !YAML_RESERVED.has(s.toLowerCase())) {
    return s;
  }
  const escaped = s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function formatYamlString(val) {
  const escaped = String(val)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, " ");
  return `"${escaped}"`;
}

/**
 * Serialize a layout (formState + customRgb + metadata) to readable YAML.
 */
export function serializeLayoutYaml({ name, description = "", settings, customRgb }) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const modeEntry = MODES.find((m) => m.id === Number(s.mode));
  const modeComment = modeEntry ? ` # ${modeEntry.name}` : "";
  const lines = [
    `schema: ${LAYOUT_SCHEMA}`,
    `name: ${formatYamlString(name || "Yenkee Odyssey Layout")}`,
  ];
  if (description && description.trim()) {
    lines.push(`description: ${formatYamlString(description.trim())}`);
  }
  lines.push("settings:");
  lines.push(`  mode: ${Number(s.mode)}${modeComment}`);
  lines.push(`  color: ${formatYamlString(normalizeHexColor(s.colorHex || "#FF7200"))}`);
  lines.push(`  rainbow: ${Boolean(s.rainbow)}`);
  lines.push(`  brightness: ${Number(s.brightness)}`);
  lines.push(`  speed: ${Number(s.speed)}`);
  lines.push(`  direction: ${Number(s.direction)}`);
  lines.push(`  submode: ${Number(s.submode)}`);
  lines.push(`  polling_rate: ${Number(s.pollingRate)}`);
  lines.push(`  win_lock: ${Boolean(s.winLock)}`);
  lines.push(`  wasd_swap: ${Boolean(s.wasdSwap)}`);

  const { defaultHex, keys } = customRgbToMap(customRgb);
  lines.push("per_key:");
  lines.push(`  default: ${formatYamlString(defaultHex)}`);
  const entries = Object.entries(keys);
  if (entries.length === 0) {
    lines.push("  keys: {}");
  } else {
    lines.push("  keys:");
    for (const [keyId, hex] of entries) {
      lines.push(`    ${formatYamlKey(keyId)}: ${formatYamlString(hex)}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function stripUnquotedComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote === '"') {
      if (ch === "\\") {
        i += 1;
      } else if (ch === '"') {
        quote = null;
      }
    } else if (quote === "'") {
      if (ch === "'") {
        if (line[i + 1] === "'") i += 1;
        else quote = null;
      }
    } else {
      if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

function unquoteYamlToken(raw) {
  const s = raw.trim();
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    let out = "";
    for (let i = 1; i < s.length - 1; i += 1) {
      const ch = s[i];
      if (ch === "\\" && i + 1 < s.length - 1) {
        const next = s[i + 1];
        if (next === "n") out += "\n";
        else if (next === "t") out += "\t";
        else out += next;
        i += 1;
      } else {
        out += ch;
      }
    }
    return out;
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}

function splitYamlKeyValue(trimmed, lineNum) {
  let quote = null;
  let splitIdx = -1;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (quote === '"') {
      if (ch === "\\") i += 1;
      else if (ch === '"') quote = null;
    } else if (quote === "'") {
      if (ch === "'") {
        if (trimmed[i + 1] === "'") i += 1;
        else quote = null;
      }
    } else {
      if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ":" && (i + 1 === trimmed.length || /\s/.test(trimmed[i + 1]))) {
        splitIdx = i;
        break;
      }
    }
  }
  if (splitIdx === -1) {
    throw new Error(`Invalid YAML syntax on line ${lineNum}: "${trimmed}"`);
  }
  const key = unquoteYamlToken(trimmed.slice(0, splitIdx));
  const rest = trimmed.slice(splitIdx + 1).trim();
  return [key, rest];
}

function parseYamlScalar(raw) {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return unquoteYamlToken(s);
  }
  const lower = s.toLowerCase();
  if (lower === "true") return true;
  if (lower === "false") return false;
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^0x[0-9a-fA-F]+$/.test(s)) return parseInt(s, 16);
  return s;
}

function parseSimpleYamlDocument(text) {
  const root = {};
  const stack = [{ indent: -1, obj: root }];
  const lines = text.split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx += 1) {
    const noComment = stripUnquotedComment(lines[idx]);
    if (!noComment.trim()) continue;
    const indentMatch = /^(\s*)(.*)$/.exec(noComment);
    const indent = indentMatch[1].length;
    const trimmed = indentMatch[2].trim();
    if (!trimmed || trimmed === "---") continue;

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1].obj;
    const [key, rest] = splitYamlKeyValue(trimmed, idx + 1);
    if (!rest) {
      const child = {};
      parent[key] = child;
      stack.push({ indent, obj: child });
    } else if (rest === "{}") {
      parent[key] = {};
    } else {
      parent[key] = parseYamlScalar(rest);
    }
  }
  return root;
}

function parseModeValue(rawMode) {
  if (typeof rawMode === "number" && Number.isInteger(rawMode)) {
    if (rawMode >= 0 && rawMode <= 255) return rawMode;
  }
  const str = String(rawMode).trim();
  const lower = str.toLowerCase();
  if (MODE_ALIAS_TO_ID.has(lower)) {
    return MODE_ALIAS_TO_ID.get(lower);
  }
  if (/^(0x[0-9a-f]+|\d+)$/i.test(str)) {
    const num = Number(str);
    if (num >= 0 && num <= 255) return num;
  }
  throw new Error(`Unknown lighting mode "${rawMode}"`);
}

function intInRange(value, min, max, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${label} must be an integer between ${min} and ${max} (got "${value}")`);
  }
  return n;
}

/**
 * Parse and validate either YAML (`yenkee-odyssey/v1`) or JSON layout export text.
 */
export function parseLayoutYaml(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Layout input is empty.");
  }
  const trimmed = text.trim();
  const doc = trimmed.startsWith("{") ? JSON.parse(trimmed) : parseSimpleYamlDocument(text);
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    throw new Error("Layout root must be an object.");
  }
  if (doc.schema !== undefined && doc.schema !== LAYOUT_SCHEMA) {
    throw new Error(`Unsupported layout schema "${doc.schema}" (expected "${LAYOUT_SCHEMA}").`);
  }

  const name = doc.name ? String(doc.name).trim() : "Imported Layout";
  const description = doc.description ? String(doc.description).trim() : "";

  const rawSettings = doc.settings && typeof doc.settings === "object" ? doc.settings : {};
  const settings = { ...DEFAULT_SETTINGS };
  if (rawSettings.mode !== undefined) settings.mode = parseModeValue(rawSettings.mode);
  if (rawSettings.color !== undefined || rawSettings.colorHex !== undefined) {
    settings.colorHex = normalizeHexColor(
      rawSettings.color ?? rawSettings.colorHex,
      "settings.color"
    );
  }
  if (rawSettings.rainbow !== undefined) settings.rainbow = Boolean(rawSettings.rainbow);
  if (rawSettings.brightness !== undefined) {
    settings.brightness = intInRange(rawSettings.brightness, 0, 5, "settings.brightness");
  }
  if (rawSettings.speed !== undefined) {
    settings.speed = intInRange(rawSettings.speed, 0, 4, "settings.speed");
  }
  if (rawSettings.direction !== undefined) {
    settings.direction = intInRange(rawSettings.direction, 0, 255, "settings.direction");
  }
  if (rawSettings.submode !== undefined) {
    settings.submode = intInRange(rawSettings.submode, 0, 255, "settings.submode");
  }
  const rawPolling = rawSettings.polling_rate ?? rawSettings.pollingRate;
  if (rawPolling !== undefined) {
    const hz = Number(rawPolling);
    if (!(hz in POLLING_RATE_TO_CODE)) {
      throw new Error(`settings.polling_rate must be 125, 250, 500, or 1000 (got "${rawPolling}")`);
    }
    settings.pollingRate = hz;
  }
  if (rawSettings.win_lock !== undefined || rawSettings.winLock !== undefined) {
    settings.winLock = Boolean(rawSettings.win_lock ?? rawSettings.winLock);
  }
  if (rawSettings.wasd_swap !== undefined || rawSettings.wasdSwap !== undefined) {
    settings.wasdSwap = Boolean(rawSettings.wasd_swap ?? rawSettings.wasdSwap);
  }

  const rawPerKey = doc.per_key && typeof doc.per_key === "object" ? doc.per_key : {};
  const defaultHex = rawPerKey.default !== undefined ? rawPerKey.default : "#000000";
  const customRgb = mapToCustomRgb(defaultHex, rawPerKey.keys || {});

  return {
    name,
    description,
    settings,
    customRgb,
  };
}

export function loadUserPresets() {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(USER_LAYOUTS_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const item of arr) {
      try {
        const customRgb = mapToCustomRgb(
          item?.perKey?.default ?? "#000000",
          item?.perKey?.keys ?? {}
        );
        out.push({
          id: String(item.id || `user-${Date.now()}-${out.length}`),
          name: String(item.name || "Untitled Layout"),
          description: String(item.description || ""),
          updatedAt: item.updatedAt || "",
          builtin: false,
          settings: { ...DEFAULT_SETTINGS, ...(item.settings || {}) },
          customRgb,
        });
      } catch {
        // skip corrupted localStorage entry
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function saveUserPresets(presets) {
  if (typeof localStorage === "undefined") return;
  try {
    const serialized = presets.map((p) => {
      const { defaultHex, keys } = customRgbToMap(p.customRgb);
      return {
        id: p.id,
        name: p.name,
        description: p.description || "",
        updatedAt: p.updatedAt || new Date().toISOString(),
        settings: { ...DEFAULT_SETTINGS, ...p.settings },
        perKey: { default: defaultHex, keys },
      };
    });
    localStorage.setItem(USER_LAYOUTS_STORAGE_KEY, JSON.stringify(serialized));
  } catch {
    // ignore storage quota errors
  }
}
