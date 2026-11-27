#!/usr/bin/env python3
"""
Yenkee Odyssey (YKB 31, USB 320f:5055) RGB Keyboard Controller for Linux.

Uses the EVision V1 HID protocol over /dev/hidraw (Interface 1, Usage Page 0xFF1C,
Usage 0x0092, Report ID 0x04) reverse-engineered from YENKEE ODYSSEY.EXE.

NOTE ON FLASH WEAR:
Persistent commands (`set`, `custom`, `restore-hex`) write to the keyboard's
onboard flash memory via START (0x01) ... END (0x02) transactions. Avoid running
them in high-frequency loops. For rapid real-time color streaming, use `direct`
(volatile RAM mode 0xFE, command 0x12).
"""

from __future__ import annotations

import argparse
import glob
import os
import select
import sys
import time
from typing import Dict, List, Optional, Tuple

VENDOR_ID = 0x320F
PRODUCT_ID = 0x5055
EXPECTED_HID_ID = f"0003:{VENDOR_ID:08X}:{PRODUCT_ID:08X}"
VENDOR_USAGE_SIG = b"\x06\x1c\xff\x09\x92"
REPORT_ID_SIG = b"\x85\x04"

REPORT_ID = 0x04
PACKET_SIZE = 64
HEADER_SIZE = 8
MAX_CHUNK_SIZE = PACKET_SIZE - HEADER_SIZE  # 56 (0x38)
CONFIG_SIZE = 34  # 0x22
PROFILE_STRIDE = 0x40
CUSTOM_PROFILE_STRIDE = 0x200
DEFAULT_LED_COUNT = 126

POLLING_RATES: Dict[int, int] = {0: 125, 1: 250, 2: 500, 3: 1000}
POLLING_RATE_TO_CODE: Dict[int, int] = {hz: code for code, hz in POLLING_RATES.items()}

# Profile 0 safe baseline derived from official software config dump:
# mode=6 (static), brightness=3, speed=2, dir=0xFF, rainbow=0, #FFFFFF,
# WFlag=0, Key6Flag=1, WinFlag=0, PollingRate=3 (1000 Hz), preserving [18]=0x03, [28]=0x03, [29]=0x01.
SAFE_DEFAULT_CONFIG = bytes.fromhex(
    "00060302ff00ffffff00000000000000000003000100030000000000030100000000"
)

CMD_START = 0x01
CMD_END = 0x02
CMD_READ_INFO = 0x03
CMD_READ_CONFIG = 0x05
CMD_WRITE_CONFIG = 0x06
CMD_WRITE_KEYMAP = 0x09  # Key assignment matrix write (NEVER send 0x09 for RGB!)
CMD_WRITE_CUSTOM_RGB = 0x0B
CMD_WRITE_DIRECT_RGB = 0x12

MODES: Dict[int, str] = {
    1: "corrugated",
    2: "cloud",
    3: "serpentine",
    4: "spectrum",
    5: "breath",
    6: "normal",
    7: "reaction",
    8: "ripples",
    9: "traverse",
    10: "stars",
    11: "flowers",
    12: "roll",
    13: "wave",
    14: "cartoon",
    15: "rain",
    16: "scan",
    17: "surmount",
    18: "speed",
    19: "custom",
    20: "off",
    0xFE: "direct",
}

MODE_ALIASES: Dict[str, int] = {name: code for code, name in MODES.items()}
MODE_ALIASES.update(
    {
        "static": 6,
        "wavebar": 13,
        "wave_bar": 13,
        "vortex": 3,
        "mix": 4,
        "mix_color": 4,
        "stone": 8,
        "zzcc": 17,
        "audio_wave": 0xFE,
        "shadow": 0xFE,
    }
)


class HidProtocolError(RuntimeError):
    """Raised when HID discovery or device communication fails."""


def find_all_hidraw() -> List[str]:
    """Return all /dev/hidrawN nodes belonging to 320F:5055."""
    nodes: List[str] = []
    for uevent_path in sorted(glob.glob("/sys/class/hidraw/hidraw*/device/uevent")):
        try:
            with open(uevent_path, "r", encoding="utf-8", errors="ignore") as f:
                uevent = f.read()
        except OSError:
            continue
        if f"HID_ID={EXPECTED_HID_ID}" in uevent:
            hidraw_name = os.path.basename(os.path.dirname(os.path.dirname(uevent_path)))
            nodes.append(f"/dev/{hidraw_name}")
    return nodes


def find_control_hidraw() -> str:
    """Locate the /dev/hidrawN node for 320F:5055 Interface 1 (0xFF1C:0x92)."""
    matches: List[str] = []
    for uevent_path in sorted(glob.glob("/sys/class/hidraw/hidraw*/device/uevent")):
        try:
            with open(uevent_path, "r", encoding="utf-8", errors="ignore") as f:
                uevent = f.read()
        except OSError:
            continue

        if f"HID_ID={EXPECTED_HID_ID}" not in uevent:
            continue

        sys_dev_dir = os.path.dirname(uevent_path)
        desc_path = os.path.join(sys_dev_dir, "report_descriptor")
        try:
            with open(desc_path, "rb") as f:
                desc = f.read()
        except OSError:
            continue

        if VENDOR_USAGE_SIG in desc and REPORT_ID_SIG in desc:
            hidraw_name = os.path.basename(os.path.dirname(sys_dev_dir))
            matches.append(f"/dev/{hidraw_name}")

    if not matches:
        raise HidProtocolError(
            "Could not find Yenkee Odyssey control interface "
            f"({VENDOR_ID:04x}:{PRODUCT_ID:04x}, Usage Page 0xFF1C / Usage 0x0092). "
            "Check USB connection or pass --device /dev/hidrawN."
        )
    return matches[0]


def make_packet(cmd: int, length: int = 0, offset: int = 0, payload: bytes = b"") -> bytes:
    """Build a 64-byte Report ID 0x04 EVision HID packet with 16-bit checksum."""
    if len(payload) > MAX_CHUNK_SIZE or length > MAX_CHUNK_SIZE:
        raise ValueError(f"Payload/length exceeds max chunk size {MAX_CHUNK_SIZE}")

    buf = bytearray(PACKET_SIZE)
    buf[0] = REPORT_ID
    buf[3] = cmd & 0xFF
    buf[4] = length & 0xFF
    buf[5] = offset & 0xFF
    buf[6] = (offset >> 8) & 0xFF
    buf[7] = 0x00
    if payload:
        buf[HEADER_SIZE : HEADER_SIZE + len(payload)] = payload

    checksum = sum(buf[3:PACKET_SIZE]) & 0xFFFF
    buf[1] = checksum & 0xFF
    buf[2] = (checksum >> 8) & 0xFF
    return bytes(buf)


def drain_input(fd: int) -> None:
    """Discard any queued input reports (e.g. NKRO keystrokes) before a command."""
    while True:
        ready, _, _ = select.select([fd], [], [], 0.0)
        if not ready:
            break
        try:
            data = os.read(fd, PACKET_SIZE)
            if not data:
                break
        except BlockingIOError:
            break


def transact(
    fd: int,
    pkt: bytes,
    timeout: float = 1.0,
    retries: int = 3,
    expect_reply: bool = True,
) -> bytes:
    """Send a 64-byte packet and wait for the matching Report ID 0x04 response."""
    cmd = pkt[3]
    for attempt in range(retries + 1):
        drain_input(fd)
        written = os.write(fd, pkt)
        if written != len(pkt):
            raise HidProtocolError(f"Short write to hidraw: {written}/{len(pkt)} bytes")

        if not expect_reply:
            return b""

        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise HidProtocolError(
                    f"Timed out waiting for reply to command 0x{cmd:02x}"
                )
            ready, _, _ = select.select([fd], [], [], remaining)
            if not ready:
                raise HidProtocolError(
                    f"Timed out waiting for reply to command 0x{cmd:02x}"
                )
            try:
                resp = os.read(fd, PACKET_SIZE)
            except BlockingIOError:
                continue

            if len(resp) >= HEADER_SIZE and resp[0] == REPORT_ID and resp[3] == cmd:
                if resp[7] in (0xFE, 0xFF):
                    if attempt < retries:
                        time.sleep(0.02)
                        break
                    raise HidProtocolError(
                        f"Device returned busy/error status 0x{resp[7]:02x} for cmd 0x{cmd:02x}"
                    )
                return resp
            # Otherwise ignore unrelated HID input reports (e.g. Report ID 0x01/0x03).

    raise HidProtocolError(f"Failed command 0x{cmd:02x} after {retries + 1} attempts")


def open_hidraw(device_path: Optional[str]) -> Tuple[int, str]:
    """Resolve and open the target hidraw device in non-blocking RW mode."""
    path = device_path or find_control_hidraw()
    try:
        fd = os.open(path, os.O_RDWR | os.O_NONBLOCK)
    except PermissionError as exc:
        raise HidProtocolError(
            f"Permission denied opening {path}. Ensure udev rule for "
            f"{VENDOR_ID:04x}:{PRODUCT_ID:04x} is active and replug the keyboard."
        ) from exc
    except OSError as exc:
        raise HidProtocolError(f"Failed to open {path}: {exc}") from exc
    return fd, path


def read_active_profile(fd: int) -> int:
    """Read active profile index (0..2) via cmd 0x05 len=1 off=0."""
    resp = transact(fd, make_packet(CMD_READ_CONFIG, 1, 0))
    return resp[8]


def read_config(fd: int, profile: int) -> bytearray:
    """Read the 34-byte profile configuration block."""
    resp = transact(fd, make_packet(CMD_READ_CONFIG, CONFIG_SIZE, profile * PROFILE_STRIDE))
    return bytearray(resp[HEADER_SIZE : HEADER_SIZE + CONFIG_SIZE])


def read_info(fd: int) -> bytes:
    """Read device info block via cmd 0x03."""
    resp = transact(fd, make_packet(CMD_READ_INFO, CONFIG_SIZE, 0))
    return resp[HEADER_SIZE : HEADER_SIZE + CONFIG_SIZE]


def write_config(fd: int, profile: int, cfg: bytes) -> None:
    """Write the 34-byte profile config wrapped in START (0x01) ... END (0x02)."""
    if len(cfg) != CONFIG_SIZE:
        raise ValueError(f"Config must be {CONFIG_SIZE} bytes, got {len(cfg)}")
    transact(fd, make_packet(CMD_START, 0, 0))
    try:
        transact(fd, make_packet(CMD_WRITE_CONFIG, CONFIG_SIZE, profile * PROFILE_STRIDE, cfg))
    finally:
        time.sleep(0.02)
        transact(fd, make_packet(CMD_END, 0, 0))


def write_rgb_chunks(
    fd: int,
    cmd: int,
    base_offset: int,
    rgb_data: bytes,
    use_transaction: bool,
    expect_reply: bool,
) -> None:
    """Send RGB triplet buffer in 56-byte chunks."""
    if use_transaction:
        transact(fd, make_packet(CMD_START, 0, 0))
    try:
        for pos in range(0, len(rgb_data), MAX_CHUNK_SIZE):
            chunk = rgb_data[pos : pos + MAX_CHUNK_SIZE]
            pkt = make_packet(cmd, len(chunk), base_offset + pos, chunk)
            transact(fd, pkt, expect_reply=expect_reply)
            if not expect_reply:
                time.sleep(0.002)
                drain_input(fd)
    finally:
        if use_transaction:
            time.sleep(0.02)
            transact(fd, make_packet(CMD_END, 0, 0))


def parse_mode(value: str) -> int:
    """Parse a mode name, alias, or numeric ID (decimal or hex)."""
    key = value.strip().lower()
    if key in MODE_ALIASES:
        return MODE_ALIASES[key]
    try:
        num = int(key, 0)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(
            f"Unknown mode '{value}'. Run 'list-modes' to see valid names/IDs."
        ) from exc
    if not (0 <= num <= 255):
        raise argparse.ArgumentTypeError(f"Mode ID out of range (0..255): {num}")
    return num


def parse_hex_color(value: str) -> Tuple[int, int, int]:
    """Parse RRGGBB or #RRGGBB hex string into (R, G, B)."""
    s = value.strip().lstrip("#")
    if len(s) != 6:
        raise argparse.ArgumentTypeError(f"Invalid hex color '{value}', expected RRGGBB")
    try:
        return int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"Invalid hex color '{value}'") from exc


def parse_led_override(value: str) -> Tuple[int, Tuple[int, int, int]]:
    """Parse IDX:RRGGBB LED color override."""
    if ":" not in value:
        raise argparse.ArgumentTypeError(f"Invalid --set '{value}', expected IDX:RRGGBB")
    idx_str, color_str = value.split(":", 1)
    try:
        idx = int(idx_str, 0)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"Invalid LED index in '{value}'") from exc
    if idx < 0:
        raise argparse.ArgumentTypeError(f"LED index must be >= 0: {idx}")
    return idx, parse_hex_color(color_str)


def format_mode(mode_id: int) -> str:
    name = MODES.get(mode_id, "unknown")
    return f"{mode_id} ({name})" if mode_id != 0xFE else f"0x{mode_id:02X} ({name})"


def sanitize_config(cfg: bytearray, profile: int) -> List[str]:
    """Repair uninitialized/invalid system bytes (e.g. factory 0xFF) before flashing."""
    warnings: List[str] = []
    cfg[0] = profile
    if cfg[19] not in (0, 1):
        warnings.append(f"Repaired WFlag (byte 19): 0x{cfg[19]:02x} -> 0x00")
        cfg[19] = 0
    if cfg[20] not in (0, 1):
        warnings.append(
            f"Repaired uninitialized Key6Flag (byte 20): 0x{cfg[20]:02x} -> 0x01"
        )
        cfg[20] = 1
    if cfg[21] not in (0, 1):
        warnings.append(f"Repaired WinFlag (byte 21): 0x{cfg[21]:02x} -> 0x00")
        cfg[21] = 0
    if cfg[22] not in POLLING_RATES:
        warnings.append(
            f"Repaired PollingRate (byte 22): 0x{cfg[22]:02x} -> 0x03 (1000 Hz)"
        )
        cfg[22] = 3
    return warnings


def emit_warnings(warnings: List[str]) -> None:
    for msg in warnings:
        print(f"Warning: {msg}", file=sys.stderr)


def print_config(device_path: str, profile: int, active_profile: int, cfg: bytes, info: bytes, raw: bool) -> None:
    mode_id = cfg[1]
    brightness = cfg[2]
    raw_speed = cfg[3]
    speed_str = f"{4 - raw_speed} (raw {raw_speed})" if 0 <= raw_speed <= 4 else f"raw {raw_speed}"
    direction = cfg[4]
    rainbow = bool(cfg[5])
    r, g, b = cfg[6], cfg[7], cfg[8]
    submode = cfg[9]
    w_flag = cfg[19]
    key6_flag = cfg[20]
    win_flag = cfg[21]
    poll_code = cfg[22]

    poll_str = (
        f"{POLLING_RATES[poll_code]} Hz (code {poll_code})"
        if poll_code in POLLING_RATES
        else f"INVALID (0x{poll_code:02x}) — run 'reset' or 'set' to repair!"
    )
    if key6_flag == 1:
        key6_str = "1 (enabled)"
    elif key6_flag == 0:
        key6_str = "0 (disabled)"
    else:
        key6_str = f"INVALID (0x{key6_flag:02x}) — run 'reset' or 'set' to repair!"

    print(f"Device:         {device_path} (VID:PID {VENDOR_ID:04x}:{PRODUCT_ID:04x})")
    print(f"Active profile: {active_profile}")
    print(f"Shown profile:  {profile}")
    print(f"Mode:           {format_mode(mode_id)}")
    print(f"Brightness:     {brightness} (0..5)")
    print(f"Speed:          {speed_str} (0=slowest..4=fastest)")
    print(f"Direction/Fx:   {direction} (0x{direction:02x})")
    print(f"Rainbow:        {rainbow}")
    print(f"Color:          #{r:02X}{g:02X}{b:02X} (R={r}, G={g}, B={b})")
    print(f"Submode (ZZCC): {submode}")
    print(f"Polling rate:   {poll_str}")
    print(f"Key6Flag:       {key6_str}")
    print(f"Win lock:       {bool(win_flag)} (raw 0x{win_flag:02x})")
    print(f"WASD swap:      {bool(w_flag)} (raw 0x{w_flag:02x})")
    if raw:
        print(f"Config hex:     {cfg.hex()}")
        print(f"Info hex:       {info.hex()}")


def build_rgb_buffer(
    led_count: int,
    base_color: Tuple[int, int, int],
    overrides: List[Tuple[int, Tuple[int, int, int]]],
) -> bytearray:
    if led_count <= 0:
        raise ValueError("LED count must be positive")
    buf = bytearray(led_count * 3)
    r0, g0, b0 = base_color
    for i in range(led_count):
        off = i * 3
        buf[off] = r0
        buf[off + 1] = g0
        buf[off + 2] = b0
    for idx, (r, g, b) in overrides:
        if idx >= led_count:
            raise ValueError(f"LED index {idx} out of range for --leds {led_count}")
        off = idx * 3
        buf[off] = r
        buf[off + 1] = g
        buf[off + 2] = b
    return buf


def cmd_list_modes(_args: argparse.Namespace) -> int:
    print("ID    Hex   Name        Aliases")
    print("----  ----  ----------  -----------------------------")
    rev_aliases: Dict[int, List[str]] = {code: [] for code in MODES}
    for alias, code in sorted(MODE_ALIASES.items()):
        if alias != MODES[code]:
            rev_aliases[code].append(alias)
    for code, name in MODES.items():
        aliases = ", ".join(rev_aliases[code]) or "-"
        print(f"{code:<4d}  0x{code:02X}  {name:<10s}  {aliases}")
    return 0


def cmd_status(args: argparse.Namespace) -> int:
    fd, path = open_hidraw(args.device)
    try:
        active = read_active_profile(fd)
        profile = active if args.profile is None else args.profile
        cfg = read_config(fd, profile)
        info = read_info(fd)
    finally:
        os.close(fd)
    print_config(path, profile, active, cfg, info, args.raw)
    return 0


def apply_config_edits(cfg: bytearray, args: argparse.Namespace) -> bytearray:
    updated = bytearray(cfg)
    if args.mode is not None:
        updated[1] = args.mode
    if args.brightness is not None:
        if not (0 <= args.brightness <= 5):
            raise ValueError("Brightness must be 0..5")
        updated[2] = args.brightness
    if args.speed is not None:
        if not (0 <= args.speed <= 4):
            raise ValueError("Speed must be 0..4")
        updated[3] = 4 - args.speed
    if args.direction is not None:
        if not (0 <= args.direction <= 255):
            raise ValueError("Direction must be 0..255")
        updated[4] = args.direction
    if args.color is not None:
        r, g, b = args.color
        updated[6] = r
        updated[7] = g
        updated[8] = b
        if args.rainbow is None:
            updated[5] = 0
    if args.rainbow is not None:
        updated[5] = 1 if args.rainbow else 0
    if args.submode is not None:
        if not (0 <= args.submode <= 255):
            raise ValueError("Submode must be 0..255")
        updated[9] = args.submode
    if args.wasd_swap is not None:
        updated[19] = 1 if args.wasd_swap else 0
    if args.win_lock is not None:
        updated[21] = 1 if args.win_lock else 0
    if args.polling_rate is not None:
        updated[22] = POLLING_RATE_TO_CODE[args.polling_rate]
    return updated


def cmd_set(args: argparse.Namespace) -> int:
    if all(
        v is None
        for v in (
            args.mode,
            args.color,
            args.rainbow,
            args.brightness,
            args.speed,
            args.direction,
            args.submode,
            args.polling_rate,
            args.win_lock,
            args.wasd_swap,
        )
    ):
        raise ValueError("Nothing to change; specify at least one setting flag.")

    fd, path = open_hidraw(args.device)
    try:
        active = read_active_profile(fd)
        profile = active if args.profile is None else args.profile
        current = read_config(fd, profile)
        repaired = bytearray(current)
        emit_warnings(sanitize_config(repaired, profile))
        updated = apply_config_edits(repaired, args)

        if args.dry_run:
            pkts = [
                ("START", make_packet(CMD_START, 0, 0)),
                (
                    "WRITE_CONFIG",
                    make_packet(CMD_WRITE_CONFIG, CONFIG_SIZE, profile * PROFILE_STRIDE, updated),
                ),
                ("END", make_packet(CMD_END, 0, 0)),
            ]
            print(f"[DRY-RUN] Target: {path}, profile {profile}")
            print(f"[DRY-RUN] Before: {current.hex()}")
            print(f"[DRY-RUN] After:  {updated.hex()}")
            for label, pkt in pkts:
                print(f"  TX {label:12s}: {pkt.hex()}")
            return 0

        write_config(fd, profile, updated)
        verify = read_config(fd, profile)
        info = read_info(fd)
    finally:
        os.close(fd)

    print_config(path, profile, active, verify, info, raw=False)
    return 0


def cmd_custom(args: argparse.Namespace) -> int:
    rgb = build_rgb_buffer(args.leds, args.color, args.set_led)
    fd, path = open_hidraw(args.device)
    try:
        active = read_active_profile(fd)
        profile = active if args.profile is None else args.profile
        base_off = profile * CUSTOM_PROFILE_STRIDE

        if args.dry_run:
            print(f"[DRY-RUN] Target: {path}, profile {profile}, LEDs={args.leds}, base_off=0x{base_off:x}")
            for pos in range(0, len(rgb), MAX_CHUNK_SIZE):
                chunk = rgb[pos : pos + MAX_CHUNK_SIZE]
                pkt = make_packet(CMD_WRITE_CUSTOM_RGB, len(chunk), base_off + pos, chunk)
                print(f"  TX CUSTOM @0x{base_off+pos:03x}: {pkt.hex()}")
            if args.switch:
                cfg = read_config(fd, profile)
                emit_warnings(sanitize_config(cfg, profile))
                cfg[1] = 19
                cfg[25] = profile
                print(
                    f"  TX SET_CUSTOM  : "
                    f"{make_packet(CMD_WRITE_CONFIG, CONFIG_SIZE, profile * PROFILE_STRIDE, cfg).hex()}"
                )
            return 0

        write_rgb_chunks(
            fd,
            CMD_WRITE_CUSTOM_RGB,
            base_off,
            bytes(rgb),
            use_transaction=False,
            expect_reply=True,
        )
        if args.switch:
            cfg = read_config(fd, profile)
            emit_warnings(sanitize_config(cfg, profile))
            cfg[1] = 19
            cfg[25] = profile
            write_config(fd, profile, cfg)
    finally:
        os.close(fd)

    print(
        f"Wrote {args.leds} custom RGB LEDs to profile {profile} on {path}"
        + (" and switched mode to 19 (custom)." if args.switch else ".")
    )
    return 0


def cmd_direct(args: argparse.Namespace) -> int:
    rgb = build_rgb_buffer(args.leds, args.color, args.set_led)
    fd, path = open_hidraw(args.device)
    try:
        if args.dry_run:
            print(f"[DRY-RUN] Target: {path}, direct volatile RAM mode, LEDs={args.leds}")
            if args.enter:
                active = read_active_profile(fd)
                cfg = read_config(fd, active)
                emit_warnings(sanitize_config(cfg, active))
                cfg[1] = 0xFE
                print(
                    f"  TX ENTER_DIRECT: "
                    f"{make_packet(CMD_WRITE_CONFIG, CONFIG_SIZE, active * PROFILE_STRIDE, cfg).hex()}"
                )
            for pos in range(0, len(rgb), MAX_CHUNK_SIZE):
                chunk = rgb[pos : pos + MAX_CHUNK_SIZE]
                pkt = make_packet(CMD_WRITE_DIRECT_RGB, len(chunk), pos, chunk)
                print(f"  TX DIRECT @0x{pos:03x}: {pkt.hex()}")
            return 0

        if args.enter:
            active = read_active_profile(fd)
            cfg = read_config(fd, active)
            if cfg[1] != 0xFE:
                emit_warnings(sanitize_config(cfg, active))
                cfg[27] = cfg[1]
                cfg[1] = 0xFE
                write_config(fd, active, cfg)

        write_rgb_chunks(
            fd,
            CMD_WRITE_DIRECT_RGB,
            0,
            bytes(rgb),
            use_transaction=False,
            expect_reply=True,
        )
    finally:
        os.close(fd)

    print(f"Streamed {args.leds} LEDs via direct mode (0x12) to {path}.")
    return 0


def cmd_reset(args: argparse.Namespace) -> int:
    """Write a known-good safe default 34-byte config (valid Key6Flag & PollingRate)."""
    if not (0 <= args.brightness <= 5):
        raise ValueError("Brightness must be 0..5")

    fd, path = open_hidraw(args.device)
    try:
        active = read_active_profile(fd)
        profile = active if args.profile is None else args.profile
        cfg = bytearray(SAFE_DEFAULT_CONFIG)
        cfg[0] = profile
        cfg[1] = args.mode
        cfg[2] = args.brightness
        cfg[5] = 0
        cfg[6], cfg[7], cfg[8] = args.color
        cfg[22] = POLLING_RATE_TO_CODE[args.polling_rate]

        if args.dry_run:
            print(f"[DRY-RUN] Target: {path}, profile {profile} (safe defaults)")
            print(f"[DRY-RUN] Config: {cfg.hex()}")
            print(f"  TX START       : {make_packet(CMD_START, 0, 0).hex()}")
            print(
                f"  TX WRITE_CONFIG: "
                f"{make_packet(CMD_WRITE_CONFIG, CONFIG_SIZE, profile * PROFILE_STRIDE, cfg).hex()}"
            )
            print(f"  TX END         : {make_packet(CMD_END, 0, 0).hex()}")
            return 0

        write_config(fd, profile, cfg)
        verify = read_config(fd, profile)
        info = read_info(fd)
    finally:
        os.close(fd)

    print_config(path, profile, active, verify, info, raw=True)
    return 0


def cmd_restore_hex(args: argparse.Namespace) -> int:
    raw_hex = args.hex_config.strip().replace(" ", "")
    try:
        cfg = bytes.fromhex(raw_hex)
    except ValueError as exc:
        raise ValueError(f"Invalid hex string: {exc}") from exc
    if len(cfg) != CONFIG_SIZE:
        raise ValueError(
            f"Expected {CONFIG_SIZE} bytes ({CONFIG_SIZE * 2} hex chars), got {len(cfg)} bytes"
        )
    if (cfg[20] not in (0, 1) or cfg[22] not in POLLING_RATES) and not args.force:
        raise ValueError(
            f"Refusing to write unsafe system bytes (Key6Flag=0x{cfg[20]:02x}, "
            f"PollingRate=0x{cfg[22]:02x}) which can disable USB typing. "
            "Use 'odyssey-rgb reset' for safe defaults, or pass --force to override."
        )

    fd, path = open_hidraw(args.device)
    try:
        active = read_active_profile(fd)
        profile = args.profile if args.profile is not None else (cfg[0] if cfg[0] <= 2 else active)
        if args.dry_run:
            print(f"[DRY-RUN] Target: {path}, profile {profile}")
            print(f"  TX START       : {make_packet(CMD_START, 0, 0).hex()}")
            print(
                f"  TX WRITE_CONFIG: "
                f"{make_packet(CMD_WRITE_CONFIG, CONFIG_SIZE, profile * PROFILE_STRIDE, cfg).hex()}"
            )
            print(f"  TX END         : {make_packet(CMD_END, 0, 0).hex()}")
            return 0

        write_config(fd, profile, cfg)
        verify = read_config(fd, profile)
        info = read_info(fd)
    finally:
        os.close(fd)

    print_config(path, profile, active, verify, info, raw=True)
    return 0


def cmd_unlock(args: argparse.Namespace) -> int:
    """Send END (0x02) to exit programming mode if the MCU is stuck."""
    fd, path = open_hidraw(args.device)
    try:
        time.sleep(0.02)
        resp = transact(fd, make_packet(CMD_END, 0, 0))
    finally:
        os.close(fd)
    status = resp[7]
    print(f"Sent END (0x02) to {path}: status=0x{status:02x}, rx={resp[:16].hex()}")
    return 0


def cmd_monitor(args: argparse.Namespace) -> int:
    """Read-only listener for raw HID reports across all 320f:5055 hidraw nodes."""
    if args.seconds <= 0:
        raise ValueError("--seconds must be positive")
    nodes = [args.device] if args.device else find_all_hidraw()
    if not nodes:
        raise HidProtocolError(
            f"No /dev/hidraw* nodes found for {VENDOR_ID:04x}:{PRODUCT_ID:04x}."
        )
    fds: Dict[int, str] = {}
    try:
        for node in nodes:
            try:
                fd = os.open(node, os.O_RDONLY | os.O_NONBLOCK)
            except PermissionError as exc:
                raise HidProtocolError(
                    f"Permission denied opening {node}. Ensure udev rule for "
                    f"{VENDOR_ID:04x}:{PRODUCT_ID:04x} is active."
                ) from exc
            fds[fd] = node

        print(f"Monitoring {', '.join(nodes)} for {args.seconds:.1f}s (press keys now)...")
        count = 0
        deadline = time.monotonic() + args.seconds
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            ready, _, _ = select.select(list(fds.keys()), [], [], remaining)
            for fd in ready:
                try:
                    data = os.read(fd, PACKET_SIZE)
                except BlockingIOError:
                    continue
                if data:
                    count += 1
                    print(f"  {fds[fd]} ({len(data):2d}B): {data.hex()}")
        print(f"Captured {count} HID report(s).")
    finally:
        for fd in fds:
            os.close(fd)
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Control Yenkee Odyssey (YKB 31, 320f:5055) RGB lighting via Linux hidraw.",
        epilog=(
            "Flash-wear note: 'set', 'custom', and 'restore-hex' write to onboard flash. "
            "Use 'direct' (RAM streaming, mode 0xFE) for frequent/real-time updates."
        ),
    )
    parser.add_argument(
        "--device",
        help="Override hidraw device path (default: auto-detect 320f:5055 Usage Page 0xFF1C).",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_list = sub.add_parser("list-modes", help="List supported onboard lighting mode names and IDs.")
    p_list.set_defaults(func=cmd_list_modes)

    p_status = sub.add_parser("status", help="Read and display current keyboard lighting configuration.")
    p_status.add_argument("--profile", type=int, choices=[0, 1, 2], help="Profile index (default: active).")
    p_status.add_argument("--raw", action="store_true", help="Also print raw 34-byte config & info hex.")
    p_status.set_defaults(func=cmd_status)

    p_set = sub.add_parser("set", help="Read-modify-write lighting settings on a profile.")
    p_set.add_argument("--profile", type=int, choices=[0, 1, 2], help="Profile index (default: active).")
    p_set.add_argument("--mode", type=parse_mode, help="Mode name, alias, or ID (e.g. normal, surmount, 6).")
    p_set.add_argument("--color", type=parse_hex_color, help="Hex RGB color RRGGBB (implies --no-rainbow).")
    rainbow_grp = p_set.add_mutually_exclusive_group()
    rainbow_grp.add_argument("--rainbow", dest="rainbow", action="store_true", default=None, help="Enable rainbow/multicolor.")
    rainbow_grp.add_argument("--no-rainbow", dest="rainbow", action="store_false", help="Use fixed RGB color.")
    p_set.add_argument("--brightness", type=int, help="Brightness level 0..5.")
    p_set.add_argument("--speed", type=int, help="Animation speed 0..4 (0=slowest, 4=fastest).")
    p_set.add_argument("--direction", type=int, help="Direction / Fx byte 0..255.")
    p_set.add_argument("--submode", type=int, help="ZZCC submode byte 0..255 (used by surmount).")
    p_set.add_argument("--polling-rate", type=int, choices=[125, 250, 500, 1000], help="USB polling rate in Hz.")
    win_grp = p_set.add_mutually_exclusive_group()
    win_grp.add_argument("--win-lock", dest="win_lock", action="store_true", default=None, help="Enable Win-key lock.")
    win_grp.add_argument("--no-win-lock", dest="win_lock", action="store_false", help="Disable Win-key lock.")
    wasd_grp = p_set.add_mutually_exclusive_group()
    wasd_grp.add_argument("--wasd-swap", dest="wasd_swap", action="store_true", default=None, help="Swap WASD and Arrow keys.")
    wasd_grp.add_argument("--no-wasd-swap", dest="wasd_swap", action="store_false", help="Restore normal WASD/Arrows.")
    p_set.add_argument("--dry-run", action="store_true", help="Print packets without writing to device.")
    p_set.set_defaults(func=cmd_set)

    p_reset = sub.add_parser("reset", help="Reset a profile to safe working defaults (Key6Flag=1, 1000 Hz).")
    p_reset.add_argument("--profile", type=int, choices=[0, 1, 2], help="Profile index (default: active).")
    p_reset.add_argument("--mode", type=parse_mode, default=6, help="Initial mode (default: normal).")
    p_reset.add_argument("--color", type=parse_hex_color, default=(255, 255, 255), help="Initial RRGGBB (default: FFFFFF).")
    p_reset.add_argument("--brightness", type=int, default=3, help="Initial brightness 0..5 (default: 3).")
    p_reset.add_argument("--polling-rate", type=int, choices=[125, 250, 500, 1000], default=1000, help="USB polling rate in Hz (default: 1000).")
    p_reset.add_argument("--dry-run", action="store_true", help="Print packets without writing to device.")
    p_reset.set_defaults(func=cmd_reset)

    p_custom = sub.add_parser("custom", help="Write per-key custom RGB table to flash (cmd 0x09).")
    p_custom.add_argument("--profile", type=int, choices=[0, 1, 2], help="Profile index (default: active).")
    p_custom.add_argument("--color", type=parse_hex_color, default=(0, 0, 0), help="Base RRGGBB fill (default: 000000).")
    p_custom.add_argument("--leds", type=int, default=DEFAULT_LED_COUNT, help=f"LED count (default: {DEFAULT_LED_COUNT}).")
    p_custom.add_argument("--set", dest="set_led", action="append", type=parse_led_override, default=[], metavar="IDX:RRGGBB", help="Override a single LED index.")
    p_custom.add_argument("--switch", action="store_true", help="Also switch profile mode to 19 (custom).")
    p_custom.add_argument("--dry-run", action="store_true", help="Print packets without writing to device.")
    p_custom.set_defaults(func=cmd_custom)

    p_direct = sub.add_parser("direct", help="Stream volatile per-key RGB to RAM (cmd 0x12, no flash wear).")
    p_direct.add_argument("--color", type=parse_hex_color, default=(0, 0, 0), help="Base RRGGBB fill (default: 000000).")
    p_direct.add_argument("--leds", type=int, default=DEFAULT_LED_COUNT, help=f"LED count (default: {DEFAULT_LED_COUNT}).")
    p_direct.add_argument("--set", dest="set_led", action="append", type=parse_led_override, default=[], metavar="IDX:RRGGBB", help="Override a single LED index.")
    p_direct.add_argument("--enter", action="store_true", help="Switch active profile mode to 0xFE (direct) first.")
    p_direct.add_argument("--dry-run", action="store_true", help="Print packets without writing to device.")
    p_direct.set_defaults(func=cmd_direct)

    p_restore = sub.add_parser("restore-hex", help="Restore an exact 34-byte (68 hex char) profile config.")
    p_restore.add_argument("hex_config", help="68-character hex string captured from 'status --raw'.")
    p_restore.add_argument("--profile", type=int, choices=[0, 1, 2], help="Target profile (default: byte 0 or active).")
    p_restore.add_argument("--force", action="store_true", help="Allow restoring configs with invalid Key6Flag/PollingRate bytes.")
    p_restore.add_argument("--dry-run", action="store_true", help="Print packets without writing to device.")
    p_restore.set_defaults(func=cmd_restore_hex)

    p_unlock = sub.add_parser("unlock", help="Send END (0x02) to exit programming mode if MCU is stuck.")
    p_unlock.set_defaults(func=cmd_unlock)

    p_mon = sub.add_parser("monitor", help="Read-only monitor of raw HID reports from 320f:5055 interfaces.")
    p_mon.add_argument("--seconds", type=float, default=5.0, help="Listen duration in seconds (default: 5.0).")
    p_mon.set_defaults(func=cmd_monitor)

    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    try:
        return args.func(args)
    except (HidProtocolError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
