# Yenkee Odyssey (YKB 31) — USB HID Protocol & Reverse-Engineering Notes

Technical protocol specification for the **Yenkee Odyssey (YKB 31)** mechanical keyboard (`320f:5055`), reconstructed from `YENKEE ODYSSEY.EXE` (`CEevisionKeyboardDevice`) and verified against live hardware. For user setup and CLI / WebHID usage, see [README.md](../README.md).

---

## 1. USB & HID Device Layout

The Yenkee Odyssey (`YKB 31`, OEM board string `-RDR-IK75-ODYSSEY`, `VS11K09A` EVision MCU) enumerates as USB Full Speed (`12 Mbps`) **`VID 0x320F`, `PID 0x5055`** (`Telink ODYSSEY`):

| USB Interface | Endpoints | Purpose | Report Descriptor Highlights |
| :--- | :--- | :--- | :--- |
| **Interface 0** (`hidraw1` typical) | `EP 1 IN` (8B) | Boot Keyboard (6KRO) + Lock LEDs | Usage Page `0x01` / Usage `0x06`, 64-byte Feature report (Usage Page `0x0C`) |
| **Interface 1** (`hidraw2` typical) | `EP 2 IN` (64B), `EP 5 OUT` (64B) | NKRO, Media, Mouse macros, **Vendor Config** | Report IDs `0x01` (NKRO), `0x02` (System), `0x03` (Consumer), **`0x04` (Vendor `0xFF1C:0x0092`, 63B+ID = 64B IN/OUT)**, `0x05` (32B), `0x06` (Mouse) |

> **Important:** Both interfaces share `VID 0x320F` / `PID 0x5055`. Control tools must match the `hidraw` node whose `report_descriptor` contains Usage Page `0xFF1C`, Usage `0x0092` (`06 1c ff 09 92`) and Report ID `0x04` (`85 04`).

## 2. EVision V1 Packet Framing

All configuration packets are **64 bytes** on Report ID `0x04` (over WebHID, `sendReport(0x04, pkt63)` passes Report ID `0x04` separately followed by bytes `1..63`):

```text
Offset  Size  Field
------  ----  ---------------------------------------------------------
0       1     Report ID = 0x04
1..2    2     16-bit little-endian checksum = sum(pkt[3:64]) & 0xFFFF
3       1     Command opcode
4       1     Payload length (0..56, max chunk 0x38)
5..6    2     16-bit little-endian flash/memory offset
7       1     Reserved (0x00 on TX; 0xFE/0xFF = busy/error on RX)
8..63   56    Payload bytes (zero-padded to 64 bytes)
```

## 3. Command Opcodes

| Opcode | Name | Len / Offset | Transaction | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `0x01` | `START` | `len=0, off=0` | — | Enter programming mode before persistent flash writes |
| `0x02` | `END` | `len=0, off=0` | — | Commit & exit programming mode (official software sleeps ≥10 ms prior) |
| `0x03` | `READ_INFO` | `len=0x22, off=0` | No | Read device/matrix info (`aa55000006801800...0f320050...`) |
| `0x05` | `READ_CONFIG` | `len=1, off=0` or `len=0x22, off=p*0x40` | No | Read active profile byte or 34-byte profile config block |
| `0x06` | `WRITE_CONFIG` | `len=0x22, off=profile*0x40` | `START`…`END` | Write 34-byte profile config to flash |
| `0x07` | `READ_KEYMAP` | `len=0x38, off=chunk` | No | Read onboard key assignment table |
| `0x09` | `WRITE_KEYMAP` | `len<=0x38, off=pos` | `START`…`END` | Write onboard key assignment table (not RGB!) |
| `0x0B` | `WRITE_CUSTOM_RGB` | `len<=0x38, off=CustomGroup*0x200+pos` | No | Write per-key custom RGB triplets (`R, G, B`) to flash |
| `0x12` | `WRITE_DIRECT_RGB` | `len<=0x38, off=pos` | No | Stream volatile per-key RGB triplets to RAM (mode `0xFE`) |
| `0x1B` | `READ_LED_MAP` | `len<=0x38, off=pos` | No | Read LED matrix index mapping table (`0x00..0x59`) |

## 4. Flash Layout & 34-Byte Profile Config (`0x22` bytes)

- **Profile config slots (`cmd 0x05` / `cmd 0x06`):** `0x40`-byte stride:
  - Profile 0: `0x000..0x021` (followed by `0xFF` padding at `0x022..0x03F`)
  - Profile 1: `0x040..0x061`
  - Profile 2: `0x080..0x0A1`
- **Custom per-key RGB slots (`cmd 0x0B`):** `CustomGroup * 0x200` (matching `cfg[25]`), packed as `[R0, G0, B0, R1, G1, B1, ...]`.

Byte map of the 34-byte profile structure (reconstructed from `CEevisionKeyboardDevice` in `YENKEE ODYSSEY.exe`):

| Byte | Field | Notes |
| :--- | :--- | :--- |
| `0` | `Profile` | Profile index (`0..2`) |
| `1` | `LedMode` | Mode ID (`1..20`, `0xFE` = direct RAM mode; `29`/`30` mapped to `0xFE` by OEM app) |
| `2` | `Light` | Brightness (`0..5`, official default `4`) |
| `3` | `Speed` | Stored inverted as `4 - speed` (`speed` in `0..4`, `0` = slowest, `4` = fastest) |
| `4` | `Fx` | Direction / effect parameter (`0x00`, `0x01`, `0xFF`, etc.) |
| `5` | `MultiColor` | `0` = fixed RGB color (`[6..8]`), `1` = rainbow/multicolor |
| `6` | `Red` | `0..255` |
| `7` | `Green` | `0..255` |
| `8` | `Blue` | `0..255` |
| `9` | `ZZCCLedMode` | Submode for `surmount` (mode `17`) |
| `10..15` | — | Reserved / zeroed |
| `16` | — | Always `0x00` |
| `17` | `AudioMode` | Audio reactive mode index (if used) |
| `18` | `Repeat` | Key repeat parameter (`0x03` observed) |
| `19` | `WFlag` | WASD ↔ Arrow keys swap (`0` = normal, `1` = swapped) |
| `20` | `Key6Flag` | Key output enable flag (`1` = normal; **`0xFF` in uninitialized factory flash breaks USB key output**) |
| `21` | `WinFlag` | Windows key lock (`0` = unlocked, `1` = locked) |
| `22` | `PollingRate` | `0` = 125 Hz, `1` = 250 Hz, `2` = 500 Hz, `3` = 1000 Hz |
| `23..24` | — | Reserved (`0x00`) |
| `25` | `CustomGroup` | Custom lighting group index |
| `26` | — | Always `0x00` |
| `27` | `OldLedmode` | Previous non-streaming mode |
| `28..33` | — | Firmware/side-LED bytes (`03 01 00 00 00 00` observed) |

## 5. Lighting Mode IDs

| ID | Hex | CLI Name | OEM Label |
| :--- | :--- | :--- | :--- |
| `1` | `0x01` | `corrugated` | Corrugated (Wave) |
| `2` | `0x02` | `cloud` | Cloud |
| `3` | `0x03` | `serpentine` | Serpentine (Vortex) |
| `4` | `0x04` | `spectrum` | Spectrum (Mix color) |
| `5` | `0x05` | `breath` | Breath |
| `6` | `0x06` | `normal` (`static` alias) | Normal |
| `7` | `0x07` | `reaction` | Reaction |
| `8` | `0x08` | `ripples` | Ripples (Stone) |
| `9` | `0x09` | `traverse` | Traverse |
| `10` | `0x0A` | `stars` | Stars |
| `11` | `0x0B` | `flowers` | Flowers |
| `12` | `0x0C` | `roll` | Roll |
| `13` | `0x0D` | `wave` | Wave (Wave bar) |
| `14` | `0x0E` | `cartoon` | Cartoon |
| `15` | `0x0F` | `rain` | Rain |
| `16` | `0x10` | `scan` | Scan |
| `17` | `0x11` | `surmount` | Surmount (ZZCC) |
| `18` | `0x12` | `speed` | Speed |
| `19` | `0x13` | `custom` | Custom (per-key flash) |
| `20` | `0x14` | `off` | Off |
| `254` | `0xFE` | `direct` | Audio wave / Shadow (RAM stream `cmd 0x12`) |

## 6. Per-Key RGB (`Custom`, `Direct`, `Audio wave`, `Shadow`) & LED Matrix

The `VS11K09A` microcontroller supports individual RGB control for up to **128 LED slots** (`Info[5] = 0x80`, i.e., `128 * 3 = 384` bytes), packed sequentially as `[R0, G0, B0, R1, G1, B1, ...]`:

1. **Persistent per-key (`Custom`, mode `19` / `0x13`):**
   - Uses **`cmd 0x0B`** (verified from `YENKEE ODYSSEY.exe` `0x47af10` / `0x49f5b0` and live hardware: `rx[3] == 0x0B`, `rx[7] == 0x00`, **no** `START`/`END` wrapper required) with `offset = CustomGroup * 0x200 + byte_pos`. *(Note: `cmd 0x09` is `WRITE_KEYMAP` — never send `0x09` for RGB colors.)*
   - Set both `cfg[1] = 19` (`Custom`) and `cfg[25] = CustomGroup` (matching the written `CustomGroup` slot) when committing via `cmd 0x06`, so the firmware displays that stored per-key table across power cycles.
2. **Volatile RAM streaming (`Direct`, mode `0xFE`):**
   - Uses `cmd 0x12` with `offset = byte_pos` and **no** `START`/`END` transaction, updating RAM directly with **zero flash wear**.
   - Each 56-byte `cmd 0x12` chunk returns a matching Report ID `0x04` ACK (`rx[3] == 0x12`, status `rx[7] == 0x00`; verified against live `320f:5055` hardware and `YENKEE ODYSSEY.exe` `0x47b1b0` / `0x4796e0`).
   - When switching `LedMode` (byte `1`) to `0xFE`, the OEM software preserves the previous non-streaming mode in `OldLedmode` (byte `27`) and keeps streaming `cmd 0x12` frames at a regular cadence.
   - Used by the Windows app's **Audio wave** (value `29`, real-time audio spectrum visualizer) and **Shadow** (value `30`, `light_mode_capturecolor_text` — real-time screen-color capture / Ambilight sync), both of which switch `LedMode` to `0xFE` and stream `cmd 0x12` frames.

### Keymap & LED Index Lookup (`cmd 0x07` and `cmd 0x1B`)

- `cmd 0x07` reads the 128 × 3-byte key assignment table from the keyboard.
- `cmd 0x1B` reads the 256-byte LED mapping table (`0x00..0x59` identity mapping for indices `0..89`).

Complete 82-key ANSI 75% Yenkee Odyssey LED index map (verified against live `cmd 0x07` / `cmd 0x1B` and `Skin/XML/DeviceXml/keyboarddevice.xml`):

| Row | Keys → LED Index |
| :--- | :--- |
| **Row 0 (F-row)** | `Esc`=0, `F1`=1, `F2`=2, `F3`=3, `F4`=4, `F5`=5, `F6`=6, `F7`=7, `F8`=8, `F9`=9, `F10`=10, `F11`=11, `F12`=12, `Del`=13, `Knob press`=14 |
| **Row 1 (Numbers)** | `` ` ``=15, `1`=16, `2`=17, `3`=18, `4`=19, `5`=20, `6`=21, `7`=22, `8`=23, `9`=24, `0`=25, `-`=26, `=`=27, `Backspace`=28, `Home`=29 |
| **Row 2 (QWERTY)** | `Tab`=30, `Q`=31, `W`=32, `E`=33, `R`=34, `T`=35, `Y`=36, `U`=37, `I`=38, `O`=39, `P`=40, `[`=41, `]`=42, `\`=43, `End`=44 |
| **Row 3 (Home)** | `CapsLock`=45, `A`=46, `S`=47, `D`=48, `F`=49, `G`=50, `H`=51, `J`=52, `K`=53, `L`=54, `;`=55, `'`=56, *(ISO `#`=57)*, `Enter`=58, `PgUp`=59 |
| **Row 4 (Shift)** | `LShift`=60, *(ISO `\`=61)*, `Z`=62, `X`=63, `C`=64, `V`=65, `B`=66, `N`=67, `M`=68, `,`=69, `.`=70, `/`=71, `RShift`=72, `Up`=73, `PgDn`=74 |
| **Row 5 (Bottom)** | `LCtrl`=75, `Win`=76, `LAlt`=77, `Space`=81, `RAlt`=84, `Fn`=85, `RCtrl`=86, `Left`=87, `Down`=88, `Right`=89 |

*(Indices `78..80`, `82..83` are unpopulated regional slots; `90..127` cover remaining matrix/side-LED slots.)*

## 7. Notes for OpenRGB Integration

OpenRGB's `EVisionKeyboardController` (`DetectEVisionKeyboards`) already uses this exact `0xFF1C` / `0x0092` protocol for several `0x320F:0x50xx` devices (`5000`, `502A`, `505B`, `5064`, `5078`, `5084`). Registering `VID 0x320F`, `PID 0x5055` (Interface `1`, Usage Page `0xFF1C`, Usage `0x0092`) along with `Key6Flag`/`PollingRate` preservation is the primary step needed for upstream OpenRGB support.
