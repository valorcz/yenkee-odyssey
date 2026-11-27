export const VENDOR_ID = 0x320f;
export const PRODUCT_ID = 0x5055;
export const USAGE_PAGE = 0xff1c;
export const USAGE = 0x0092;
export const REPORT_ID = 0x04;

export const PACKET_63_SIZE = 63;
export const MAX_CHUNK_SIZE = 56;
export const CONFIG_SIZE = 34;
export const PROFILE_STRIDE = 0x40;
export const LED_COUNT = 128;
export const CUSTOM_RGB_BYTES = LED_COUNT * 3;
export const CUSTOM_PROFILE_STRIDE = 0x200;

export const CMD_START = 0x01;
export const CMD_END = 0x02;
export const CMD_READ_INFO = 0x03;
export const CMD_READ_CONFIG = 0x05;
export const CMD_WRITE_CONFIG = 0x06;
export const CMD_WRITE_KEYMAP = 0x09;
export const CMD_WRITE_CUSTOM_RGB = 0x0b;
export const CMD_WRITE_DIRECT_RGB = 0x12;

export const POLLING_RATES = { 0: 125, 1: 250, 2: 500, 3: 1000 };
export const POLLING_RATE_TO_CODE = { 125: 0, 250: 1, 500: 2, 1000: 3 };

// Matches DefaultData/default_light.json + Skin/lan_en.xml from YENKEE ODYSSEY.EXE
export const MODES = [
  { id: 1, name: "Corrugated" },
  { id: 2, name: "Cloud" },
  { id: 3, name: "Serpentine" },
  { id: 4, name: "Spectrum" },
  { id: 5, name: "Breath" },
  { id: 6, name: "Normal" },
  { id: 7, name: "Reaction" },
  { id: 8, name: "Ripples" },
  { id: 9, name: "Traverse" },
  { id: 10, name: "Stars" },
  { id: 11, name: "Flowers" },
  { id: 12, name: "Roll" },
  { id: 13, name: "Wave" },
  { id: 14, name: "Cartoon" },
  { id: 15, name: "Rain" },
  { id: 16, name: "Scan" },
  { id: 17, name: "Surmount" },
  { id: 18, name: "Speed" },
  { id: 19, name: "Custom" },
  { id: 20, name: "Off" },
  { id: 0xfe, name: "Direct / Audio wave / Shadow (0xFE)" },
];

// Safe Profile 0 baseline: Normal (6), brightness 3, speed 2, dir 0xFF, #FFFFFF,
// WFlag=0, Key6Flag=1, WinFlag=0, PollingRate=3 (1000 Hz), preserving [18]=0x03, [28]=0x03, [29]=0x01.
export const SAFE_DEFAULT_CONFIG = Uint8Array.from([
  0x00, 0x06, 0x03, 0x02, 0xff, 0x00, 0xff, 0xff, 0xff, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03, 0x00,
  0x01, 0x00, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03, 0x01,
  0x00, 0x00, 0x00, 0x00,
]);

export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function hexToRgb(hexStr) {
  const clean = hexStr.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Invalid hex color "${hexStr}"`);
  }
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(r, g, b) {
  return (
    "#" +
    [r, g, b].map((v) => v.toString(16).padStart(2, "0").toUpperCase()).join("")
  );
}

/**
 * Build the 63-byte WebHID payload for Report ID 0x04.
 * Matches odyssey_rgb.py make_packet()[1:64] byte-for-byte.
 */
export function makePacket63(cmd, length = 0, offset = 0, payload = null) {
  const payloadLen = payload ? payload.length : 0;
  if (payloadLen > MAX_CHUNK_SIZE || length > MAX_CHUNK_SIZE) {
    throw new Error(`Payload/length exceeds max chunk size ${MAX_CHUNK_SIZE}`);
  }
  const buf = new Uint8Array(PACKET_63_SIZE);
  buf[2] = cmd & 0xff;
  buf[3] = length & 0xff;
  buf[4] = offset & 0xff;
  buf[5] = (offset >> 8) & 0xff;
  buf[6] = 0x00;
  if (payload && payloadLen > 0) {
    buf.set(payload, 7);
  }
  let checksum = 0;
  for (let i = 2; i < PACKET_63_SIZE; i += 1) {
    checksum = (checksum + buf[i]) & 0xffff;
  }
  buf[0] = checksum & 0xff;
  buf[1] = (checksum >> 8) & 0xff;
  return buf;
}

/**
 * Repair factory-uninitialized system bytes before writing to flash.
 */
export function sanitizeConfig(cfg, profile) {
  const out = new Uint8Array(cfg);
  const warnings = [];
  out[0] = profile & 0xff;
  if (out[19] !== 0 && out[19] !== 1) {
    warnings.push(`Repaired WFlag (byte 19): 0x${out[19].toString(16).padStart(2, "0")} -> 0x00`);
    out[19] = 0;
  }
  if (out[20] !== 0 && out[20] !== 1) {
    warnings.push(`Repaired Key6Flag (byte 20): 0x${out[20].toString(16).padStart(2, "0")} -> 0x01`);
    out[20] = 1;
  }
  if (out[21] !== 0 && out[21] !== 1) {
    warnings.push(`Repaired WinFlag (byte 21): 0x${out[21].toString(16).padStart(2, "0")} -> 0x00`);
    out[21] = 0;
  }
  if (!(out[22] in POLLING_RATES)) {
    warnings.push(`Repaired PollingRate (byte 22): 0x${out[22].toString(16).padStart(2, "0")} -> 0x03 (1000 Hz)`);
    out[22] = 3;
  }
  return { config: out, warnings };
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class OdysseyHID {
  constructor(onLog = null) {
    this.device = null;
    this.onLog = onLog;
    this.ioQueue = Promise.resolve();
  }

  get isConnected() {
    return Boolean(this.device && this.device.opened);
  }

  runSerialized(fn) {
    const next = this.ioQueue.then(fn, fn);
    this.ioQueue = next.catch(() => {});
    return next;
  }

  async requestAndConnect() {
    const devices = await navigator.hid.requestDevice({
      filters: [
        {
          vendorId: VENDOR_ID,
          productId: PRODUCT_ID,
          usagePage: USAGE_PAGE,
          usage: USAGE,
        },
      ],
    });
    if (!devices.length) return null;
    await this.attach(devices[0]);
    return this.device;
  }

  async findAuthorized() {
    const devices = await navigator.hid.getDevices();
    return (
      devices.find(
        (d) =>
          d.vendorId === VENDOR_ID &&
          d.productId === PRODUCT_ID &&
          d.collections.some((c) => c.usagePage === USAGE_PAGE && c.usage === USAGE)
      ) || null
    );
  }

  async attach(device) {
    if (!device.opened) {
      await device.open();
    }
    this.device = device;
  }

  async disconnect() {
    if (this.device && this.device.opened) {
      await this.device.close();
    }
    this.device = null;
  }

  waitForReply(cmd, timeoutMs = 1500) {
    return new Promise((resolve, reject) => {
      const dev = this.device;
      if (!dev) {
        reject(new Error("Keyboard is not connected."));
        return;
      }
      const timer = setTimeout(() => {
        dev.removeEventListener("inputreport", onReport);
        reject(new Error(`Timed out waiting for reply to cmd 0x${cmd.toString(16).padStart(2, "0")}`));
      }, timeoutMs);

      function onReport(event) {
        if (event.reportId !== REPORT_ID) return;
        const rx = new Uint8Array(
          event.data.buffer,
          event.data.byteOffset,
          event.data.byteLength
        );
        if (rx.length >= 7 && rx[2] === cmd) {
          clearTimeout(timer);
          dev.removeEventListener("inputreport", onReport);
          resolve(new Uint8Array(rx));
        }
      }

      dev.addEventListener("inputreport", onReport);
    });
  }

  async transact(cmd, length = 0, offset = 0, payload = null, retries = 3) {
    if (!this.isConnected) {
      throw new Error("Keyboard is not connected.");
    }
    const pkt = makePacket63(cmd, length, offset, payload);
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const replyPromise = this.waitForReply(cmd, 1500);
      this.onLog?.("TX", cmd, pkt);
      await this.device.sendReport(REPORT_ID, pkt);
      const rx = await replyPromise;
      this.onLog?.("RX", cmd, rx);
      const statusByte = rx[6];
      if (statusByte === 0xfe || statusByte === 0xff) {
        if (attempt < retries) {
          await sleep(20);
          continue;
        }
        throw new Error(
          `Device returned busy/error status 0x${statusByte.toString(16).padStart(2, "0")} for cmd 0x${cmd.toString(16).padStart(2, "0")}`
        );
      }
      return rx;
    }
    throw new Error(`Command 0x${cmd.toString(16).padStart(2, "0")} failed`);
  }

  async readProfile(profile) {
    return this.runSerialized(async () => {
      const rxActive = await this.transact(CMD_READ_CONFIG, 1, 0);
      const activeProfile = rxActive[7];
      const rxCfg = await this.transact(CMD_READ_CONFIG, CONFIG_SIZE, profile * PROFILE_STRIDE);
      const cfg = rxCfg.slice(7, 7 + CONFIG_SIZE);
      const rxInfo = await this.transact(CMD_READ_INFO, CONFIG_SIZE, 0);
      const info = rxInfo.slice(7, 7 + CONFIG_SIZE);
      return { activeProfile, cfg, info };
    });
  }

  async writeConfig(profile, cfg34) {
    return this.runSerialized(async () => {
      await this.transact(CMD_START, 0, 0);
      try {
        await this.transact(CMD_WRITE_CONFIG, CONFIG_SIZE, profile * PROFILE_STRIDE, cfg34);
      } finally {
        await sleep(20);
        await this.transact(CMD_END, 0, 0);
      }
    });
  }

  async writeCustomRgb(profile, rgbBytes) {
    return this.runSerialized(async () => {
      const baseOff = profile * CUSTOM_PROFILE_STRIDE;
      for (let pos = 0; pos < rgbBytes.length; pos += MAX_CHUNK_SIZE) {
        const chunk = rgbBytes.subarray(pos, Math.min(pos + MAX_CHUNK_SIZE, rgbBytes.length));
        await this.transact(CMD_WRITE_CUSTOM_RGB, chunk.length, baseOff + pos, chunk);
      }
    });
  }

  async writeDirectRgb(rgbBytes) {
    return this.runSerialized(async () => {
      if (!this.isConnected) {
        throw new Error("Keyboard is not connected.");
      }
      for (let pos = 0; pos < rgbBytes.length; pos += MAX_CHUNK_SIZE) {
        const chunk = rgbBytes.subarray(pos, Math.min(pos + MAX_CHUNK_SIZE, rgbBytes.length));
        await this.transact(CMD_WRITE_DIRECT_RGB, chunk.length, pos, chunk);
      }
    });
  }

  async unlock() {
    return this.runSerialized(async () => {
      await sleep(20);
      return this.transact(CMD_END, 0, 0);
    });
  }
}
