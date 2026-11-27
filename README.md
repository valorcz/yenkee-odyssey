# Yenkee Odyssey (YKB 31) Linux RGB Controller

Standalone, zero-dependency Python 3 CLI tool (`odyssey-rgb`) to inspect and configure the **Yenkee Odyssey (YKB 31)** mechanical keyboard (`320f:5055`, *Telink ODYSSEY*) directly over Linux `/dev/hidraw` using the EVision V1 HID protocol reverse-engineered from `YENKEE ODYSSEY.EXE`.

---

## User Guide

### 1. Permissions (`udev` rule)

Linux exposes `/dev/hidraw*` as root-only by default. Create a `udev` rule so your desktop user can access the keyboard without `sudo`:

```bash
sudo tee /etc/udev/rules.d/60-yenkee-odyssey.rules >/dev/null <<'EOF'
SUBSYSTEMS=="usb|hidraw", ATTRS{idVendor}=="320f", ATTRS{idProduct}=="5055", TAG+="uaccess"
EOF

sudo udevadm control --reload-rules
sudo udevadm trigger
```

If permissions still do not update on an already-plugged keyboard, unplug and replug the USB cable.

### 2. Installation & Running (`uv`)

Run directly from this directory with [`uv`](https://docs.astral.sh/uv/):

```bash
uv run odyssey-rgb status
```

Or install it globally as a `uv` tool:

```bash
uv tool install /path/to/yenkee-odyssey
odyssey-rgb status
```

You can also run the script directly with Python 3 (no third-party packages required):

```bash
./odyssey_rgb.py status
```

### 3. WebHID Browser Configurator (Svelte App)

Use the hosted configurator directly over HTTPS in any Chromium-based browser (Chrome, Edge, Brave, Vivaldi, or Opera) with no install or build required:

- **Live app (GitHub Pages):** **https://valorcz.github.io/yenkee-odyssey/**

It features a live 75% SVG keyboard visualizer, per-key RGB painting, saved color layouts (e.g., *Programming*, *Gaming*), and YAML import/export. *(Automatically deployed from `web/` on pushes to `main` via [deploy-pages.yml](.github/workflows/deploy-pages.yml); requires **Settings → Pages → Source: GitHub Actions** enabled once on GitHub.)*

To run or rebuild locally from source:

```bash
cd web && npm install && npm run build
python3 -m http.server -d dist 8080
# Then open http://localhost:8080
```

For live development (`npm run dev` inside `web/`):

```bash
cd web
npm install
npm run dev     # Vite dev server
npm run check   # Run protocol, keymap, and YAML preset tests
npm run build   # Outputs single static web/dist/index.html
```

- **5 focused tabs:**
  1. **Connection** (WebHID connect/disconnect, Linux `udev` hint, Unlock/Reset recovery)
  2. **Lighting & Settings** (side-by-side live preview, profiles `0–2`, modes, colors, USB polling rate, Win-lock, WASD swap)
  3. **Per-Key Colors** (interactive click/drag key painter, Paint Color / Turn Off Key tool, quick regions, brightness, `Save Custom (Flash)` via `cmd 0x0B`)
  4. **Layouts & Share** (starter presets, browser-saved named layouts, and human-readable `yenkee-odyssey/v1` YAML export/import)
  5. **Diagnostics** (`Key6Flag` health, session flash write count, TX/RX packet inspector)
- **Windows & macOS:** Works out of the box with no extra setup.
- **Linux:** Uses the same `udev` rule from Step 1; the **Connection** tab displays a copyable `udev` setup guide.
- **Mode names & flash safety:** Matches the original Windows software (`Normal`, `Surmount`, `Corrugated`, `Serpentine`, etc.). Changes are only written to flash when you click **Save to Keyboard**, **Save Custom (Flash)**, or **Reset to Safe Defaults**; **Live Preview (RAM)** streams continuously via `cmd 0x12` (`0xFE`) with zero flash wear.

### 4. Command Reference

#### Inspect status & available modes

```bash
# Show active profile, RGB settings, polling rate, and system flags
uv run odyssey-rgb status --raw

# Inspect another profile slot (0, 1, or 2)
uv run odyssey-rgb status --profile 1 --raw

# List all supported lighting modes and aliases
uv run odyssey-rgb list-modes
```

#### Reset to safe working defaults

Writes a known-good 34-byte baseline (`normal`, `#FFFFFF`, brightness `3`, `Key6Flag=1`, `1000 Hz` polling rate, Win-lock off, WASD swap off). Useful for initializing a profile or recovering from broken/uninitialized flash bytes:

```bash
uv run odyssey-rgb reset
uv run odyssey-rgb reset --mode normal --color ff7200 --brightness 2 --polling-rate 1000
```

#### Change lighting & system settings (`set`)

`set` performs a read-modify-write on the selected profile (`0` by default) and automatically sanitizes any uninitialized factory flash bytes (`Key6Flag`, `PollingRate`) before writing:

```bash
# Fixed color Normal (static) mode
uv run odyssey-rgb set --mode normal --color 0088ff --brightness 3

# Animated rainbow mode
uv run odyssey-rgb set --mode wave --rainbow --brightness 4 --speed 3 --direction 0

# Turn backlight off
uv run odyssey-rgb set --mode off

# Configure polling rate, Win-key lock, or WASD/Arrow swap
uv run odyssey-rgb set --polling-rate 1000 --no-win-lock --no-wasd-swap

# Preview raw HID packets without writing to flash
uv run odyssey-rgb set --mode normal --color 0088ff --dry-run
```

Valid ranges:
- `--brightness`: `0..5`
- `--speed`: `0..4` (`0` = slowest, `4` = fastest)
- `--direction`: `0..255`
- `--submode`: `0..255` (used by `surmount` / mode `17`)
- `--polling-rate`: `125`, `250`, `500`, `1000` (Hz)

#### Per-key custom RGB (`custom` & `direct`)

```bash
# Write persistent per-key colors to flash (cmd 0x0B) and switch to custom mode (19)
uv run odyssey-rgb custom --color 101020 --set 0:ff0000 --set 1:00ff00 --switch

# Stream volatile per-key colors to RAM (cmd 0x12, mode 0xFE — no flash wear)
uv run odyssey-rgb direct --enter --color 002040 --set 0:ff8800
```

#### Recovery & Diagnostics

```bash
# Exit programming mode (sends END 0x02) if the MCU is stuck after an interrupted write
uv run odyssey-rgb unlock

# Read-only raw HID report listener across all 320f:5055 interfaces (press keys while running)
uv run odyssey-rgb monitor --seconds 5

# Restore an exact 34-byte (68 hex char) dump captured from `status --raw`
uv run odyssey-rgb restore-hex <68-hex-chars>
```

### 5. Safety Notes & Troubleshooting

- **Flash wear warning:** `set`, `custom`, `reset`, and `restore-hex` commit configuration changes to the keyboard's onboard flash memory via `START (0x01)` … `END (0x02)` transactions. Do **not** call them inside high-frequency loops or animations; use `direct` (RAM mode `0xFE`) for frequent updates.
- **Factory-uninitialized `Key6Flag` (`0xFF`) gotcha:** Some units ship from the factory with `0xFF` in `Key6Flag` (byte `20`) and `0x00` in `PollingRate` (byte `22`) in flash. Writing those raw `0xFF` bytes back to the active profile can disable USB keystroke output until fixed. `odyssey-rgb` now automatically repairs invalid `Key6Flag` (`-> 1`) and `PollingRate` (`-> 3`, 1000 Hz) values before any write, and `restore-hex` refuses unsafe dumps unless `--force` is passed. If typing ever stops, run:
  ```bash
  uv run odyssey-rgb unlock
  uv run odyssey-rgb reset
  ```
- **Tri-mode switch:** Make sure the keyboard's physical connectivity switch is set to **Wired / USB** when using it over USB-C. In wireless modes while charging over USB-C, the device can still enumerate `320f:5055` for configuration while routing keystrokes over Bluetooth/2.4 GHz.
- **Internal battery:** Because the keyboard has an internal battery, unplugging USB does not reset the MCU unless the power switch is turned OFF for several seconds.

---

## Technical Documentation

Reverse-engineering notes, USB HID descriptors, EVision V1 packet framing, command opcodes, flash memory layout, the 34-byte config byte map, and OpenRGB integration details are documented in [docs/protocol.md](docs/protocol.md).
