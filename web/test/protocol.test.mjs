import assert from "node:assert/strict";
import {
  CMD_WRITE_CUSTOM_RGB,
  MODES,
  POLLING_RATES,
  SAFE_DEFAULT_CONFIG,
  bytesToHex,
  makePacket63,
  sanitizeConfig,
} from "../src/lib/protocol.js";
import { KEYMAP } from "../src/lib/keymap.js";
import { buildPreviewFrame, computeKeyLed } from "../src/lib/preview.js";
import {
  BUILT_IN_PRESETS,
  parseLayoutYaml,
  serializeLayoutYaml,
} from "../src/lib/presets.js";

// 1. Verify 82-key physical ANSI 75% keymap has unique LED indices in 0..89 and unique canonical IDs
assert.equal(KEYMAP.length, 82, "Expected 82 ANSI 75% keys");
const ledSet = new Set(KEYMAP.map((k) => k.led));
assert.equal(ledSet.size, 82, "LED indices must be unique");
for (const led of ledSet) {
  assert.ok(led >= 0 && led <= 89, `LED index ${led} out of expected 0..89 range`);
}
const idSet = new Set(KEYMAP.map((k) => k.id).filter(Boolean));
assert.equal(idSet.size, 82, "Key canonical IDs must be non-empty and unique");

// Verify persistent custom RGB command opcode is 0x0B (not 0x09 WRITE_KEYMAP)
assert.equal(CMD_WRITE_CUSTOM_RGB, 0x0b);

// 2. Verify Mode 6 is Normal and all 21 modes exist
const normalMode = MODES.find((m) => m.id === 6);
assert.equal(normalMode?.name, "Normal");
assert.equal(MODES.length, 21);

// 3. Verify SAFE_DEFAULT_CONFIG length and Key6Flag/PollingRate
assert.equal(SAFE_DEFAULT_CONFIG.length, 34);
assert.equal(SAFE_DEFAULT_CONFIG[20], 1);
assert.equal(POLLING_RATES[SAFE_DEFAULT_CONFIG[22]], 1000);

// 4. Verify sanitizeConfig repairs uninitialized 0xFF bytes
const broken = Uint8Array.from(
  Buffer.from("0001040200ffffffff0000000000000000000000ff00000000000000030100000000", "hex")
);
const { config: repaired, warnings } = sanitizeConfig(broken, 1);
assert.equal(
  bytesToHex(repaired),
  "0101040200ffffffff00000000000000000000000100000000000000030100000000"
);
assert.equal(warnings.length, 1);
assert.match(warnings[0], /Key6Flag/);

// 5. Verify checksum for START (0x01) and END (0x02)
const pktStart = makePacket63(0x01, 0, 0);
assert.equal(pktStart.length, 63);
assert.equal(pktStart[0], 0x01);
assert.equal(pktStart[1], 0x00);

const pktEnd = makePacket63(0x02, 0, 0);
assert.equal(pktEnd[0], 0x02);
assert.equal(pktEnd[1], 0x00);

// 6. Verify perceptual LED preview math and buildPreviewFrame (384 bytes)
const dummyCustom = new Uint8Array(128 * 3);
dummyCustom[0] = 0x10;
dummyCustom[1] = 0x20;
dummyCustom[2] = 0x30;

const ledOff = computeKeyLed(
  KEYMAP[0],
  { mode: 20, colorHex: "#FF7200", rainbow: false, brightness: 5, speed: 2, direction: 255 },
  dummyCustom,
  0
);
assert.equal(ledOff.intensity, 0);

const ledB1 = computeKeyLed(
  KEYMAP[0],
  { mode: 6, colorHex: "#FF7200", rainbow: false, brightness: 1, speed: 2, direction: 255 },
  dummyCustom,
  0
);
const ledB5 = computeKeyLed(
  KEYMAP[0],
  { mode: 6, colorHex: "#FF7200", rainbow: false, brightness: 5, speed: 2, direction: 255 },
  dummyCustom,
  0
);
assert.ok(ledB1.intensity > 0.5 && ledB1.intensity < ledB5.intensity, "Expected luminous brightness=1 curve");
assert.equal(ledB5.intensity, 1);

const frame = buildPreviewFrame(
  KEYMAP,
  { mode: 6, colorHex: "#FF7200", rainbow: false, brightness: 5, speed: 2, direction: 255 },
  dummyCustom
);
assert.equal(frame.length, 384);
assert.equal(frame[0], 255);
assert.equal(frame[1], 114);
assert.equal(frame[2], 0);

// 7. Verify animated buildPreviewFrame modulates brightness across tSec (Breath mode 5)
const breathLow = buildPreviewFrame(
  KEYMAP,
  { mode: 5, colorHex: "#FF0000", rainbow: false, brightness: 5, speed: 0, direction: 255 },
  dummyCustom,
  0.75 / 0.35
);
const breathHigh = buildPreviewFrame(
  KEYMAP,
  { mode: 5, colorHex: "#FF0000", rainbow: false, brightness: 5, speed: 0, direction: 255 },
  dummyCustom,
  0.25 / 0.35
);
assert.ok(breathLow[0] < breathHigh[0], "Expected Breath frame to modulate red channel over tSec");
assert.equal(breathHigh[0], 255);
assert.equal(breathLow[0], 51);

// 8. Verify YAML layout serialization & parsing round-trip across all built-in presets
assert.ok(BUILT_IN_PRESETS.length >= 4);
for (const preset of BUILT_IN_PRESETS) {
  const yaml = serializeLayoutYaml(preset);
  const parsed = parseLayoutYaml(yaml);
  assert.equal(parsed.name, preset.name);
  assert.equal(parsed.settings.mode, preset.settings.mode);
  assert.equal(parsed.settings.brightness, preset.settings.brightness);
  assert.equal(parsed.settings.pollingRate, preset.settings.pollingRate);
  assert.equal(parsed.settings.winLock, preset.settings.winLock);
  assert.deepEqual(parsed.customRgb, preset.customRgb, `Custom RGB mismatch for ${preset.name}`);
}

// Verify punctuation keys, aliases, LShift/RShift disambiguation, and JSON import
const quoteAndBackslashYaml = `
schema: yenkee-odyssey/v1
name: Symbols Test
settings:
  mode: custom
  brightness: 4
per_key:
  default: "#112233"
  keys:
    "\\\\": "#FF0000"
    "'": "#00FF00"
    "\`": "#0000FF"
    LShift: "#AAAAAA"
    RShift: "#BBBBBB"
    Backspace: "#CCCCCC"
`;
const parsedSymbols = parseLayoutYaml(quoteAndBackslashYaml);
assert.equal(parsedSymbols.settings.mode, 19);
assert.equal(parsedSymbols.customRgb[43 * 3], 0xff); // '\' = LED 43
assert.equal(parsedSymbols.customRgb[56 * 3 + 1], 0xff); // "'" = LED 56
assert.equal(parsedSymbols.customRgb[15 * 3 + 2], 0xff); // '`' = LED 15
assert.equal(parsedSymbols.customRgb[60 * 3], 0xaa); // LShift = LED 60
assert.equal(parsedSymbols.customRgb[72 * 3], 0xbb); // RShift = LED 72
assert.equal(parsedSymbols.customRgb[28 * 3], 0xcc); // Backspace alias = LED 28

const parsedJson = parseLayoutYaml(JSON.stringify({
  schema: "yenkee-odyssey/v1",
  name: "JSON Import",
  settings: { mode: 6, color: "#FF7200", brightness: 2 },
}));
assert.equal(parsedJson.name, "JSON Import");
assert.equal(parsedJson.settings.colorHex, "#FF7200");

assert.throws(() => parseLayoutYaml("schema: unknown/v9\nname: Bad"), /Unsupported layout schema/);
assert.throws(() => parseLayoutYaml("settings:\n  brightness: 99"), /between 0 and 5/);

console.log("web/test/protocol.test.mjs passed!");
