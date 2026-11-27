<script>
  import { KEYMAP, KEY_GROUPS } from "../lib/keymap.js";
  import { hexToRgb } from "../lib/protocol.js";
  import KeyboardSvg from "./KeyboardSvg.svelte";

  let {
    connected,
    busy,
    finish = "white",
    formState = $bindable(),
    customRgb = $bindable(),
    brushHex = $bindable("#FF7200"),
    liveRamPreview = false,
    flashWriteCount = 0,
    onChangeFinish,
    onUpdateCustomRgb,
    onToggleLiveRam,
    onSaveCustom,
  } = $props();

  let paintTool = $state("paint");

  const SWATCHES = [
    { hex: "#FF7200", label: "Odyssey Orange" },
    { hex: "#FFFFFF", label: "White" },
    { hex: "#0088FF", label: "Blue" },
    { hex: "#FF2020", label: "Red" },
    { hex: "#00E060", label: "Green" },
    { hex: "#8000FF", label: "Purple" },
  ];

  function parseBrushRgb() {
    if (paintTool === "off") return [0, 0, 0];
    try {
      return hexToRgb(brushHex);
    } catch {
      return [255, 114, 0];
    }
  }

  function paintLeds(leds, rgb) {
    const next = new Uint8Array(customRgb);
    for (const led of leds) {
      const off = led * 3;
      if (off + 2 < next.length) {
        next[off] = rgb[0];
        next[off + 1] = rgb[1];
        next[off + 2] = rgb[2];
      }
    }
    if (onUpdateCustomRgb) {
      onUpdateCustomRgb(next);
    } else {
      customRgb = next;
    }
  }

  function handlePickerInput(e) {
    brushHex = e.target.value.toUpperCase();
    paintTool = "paint";
  }

  function handleHexInput(e) {
    e.target.setCustomValidity("");
    const val = e.target.value.trim();
    if (/^#?[0-9a-fA-F]{6}$/.test(val)) {
      brushHex = val.startsWith("#") ? val.toUpperCase() : `#${val.toUpperCase()}`;
      paintTool = "paint";
    }
  }

  function handleHexBlur(e) {
    const val = e.target.value.trim();
    if (!/^#?[0-9a-fA-F]{6}$/.test(val)) {
      e.target.setCustomValidity("Enter a 6-digit hex color like #FF7200.");
    } else {
      e.target.setCustomValidity("");
      brushHex = val.startsWith("#") ? val.toUpperCase() : `#${val.toUpperCase()}`;
    }
  }

  function pickSwatch(hex) {
    brushHex = hex;
    paintTool = "paint";
  }
</script>

<div class="studio-grid">
  <div class="studio-preview">
    <KeyboardSvg
      mode={19}
      colorHex={brushHex}
      rainbow={false}
      brightness={formState.brightness}
      speed={formState.speed}
      direction={formState.direction}
      winLock={formState.winLock}
      {finish}
      {customRgb}
      {liveRamPreview}
      interactive={true}
      {brushHex}
      {paintTool}
      {onChangeFinish}
      onUpdateCustomRgb={(next) => (onUpdateCustomRgb ? onUpdateCustomRgb(next) : (customRgb = next))}
    />

    <section class="card sync-card" aria-label="Per-key live preview and save">
      <div class="sync-row">
        <label class="switch-row" for="perkey-live-ram">
          <input
            id="perkey-live-ram"
            type="checkbox"
            role="switch"
            class="switch-input"
            checked={liveRamPreview}
            disabled={!connected}
            onchange={(e) => onToggleLiveRam(e.currentTarget.checked)}
          />
          Live Preview (RAM)
        </label>
        <span class="hint">Zero flash wear · session writes: <code>{flashWriteCount}</code></span>
      </div>

      <div class="actions">
        <button type="button" class="primary" disabled={!connected || busy} onclick={onSaveCustom}>
          Save Custom (Flash)
        </button>
        <span class="hint">
          Writes your painted key map to Profile {formState.profile} and sets mode to Custom (19).
        </span>
      </div>
    </section>
  </div>

  <div class="studio-controls">
    <fieldset>
      <legend>Brush Tool</legend>

      <div class="field">
        <div class="segmented" role="radiogroup" aria-label="Key brush mode">
          <label class="seg-option">
            <input type="radio" name="paint_tool" value="paint" bind:group={paintTool} />
            Paint Color
          </label>
          <label class="seg-option">
            <input type="radio" name="paint_tool" value="off" bind:group={paintTool} />
            Turn Off Key
          </label>
        </div>
        <p class="hint">Click or drag keys on the keyboard. Hold <strong>Shift</strong> anytime to turn a key off.</p>
      </div>

      <div class="field">
        <label for="brush-picker">Brush Color</label>
        <div class="color-row">
          <input
            id="brush-picker"
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(brushHex) ? brushHex : "#FF7200"}
            oninput={handlePickerInput}
            aria-label="Pick per-key brush color"
          />
          <input
            id="brush-hex"
            type="text"
            class="hex-input"
            bind:value={brushHex}
            oninput={handleHexInput}
            onblur={handleHexBlur}
            pattern="^#?[0-9a-fA-F]{6}$"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            aria-label="Brush hex color"
          />
          <div class="swatches" aria-label="Preset brush colors">
            {#each SWATCHES as s}
              <button
                type="button"
                class="swatch"
                style={`background:${s.hex}`}
                title={`${s.label} ${s.hex}`}
                aria-label={s.label}
                onclick={() => pickSwatch(s.hex)}
              ></button>
            {/each}
          </div>
        </div>
      </div>
    </fieldset>

    <fieldset>
      <legend>Quick Regions</legend>
      <div class="region-grid">
        <button
          type="button"
          onclick={() => paintLeds(KEYMAP.map((k) => k.led), parseBrushRgb())}
        >
          Fill All
        </button>
        <button
          type="button"
          onclick={() => paintLeds(KEYMAP.map((k) => k.led), [0, 0, 0])}
        >
          Clear All (Off)
        </button>
        <button type="button" onclick={() => paintLeds(KEY_GROUPS.WASD, parseBrushRgb())}>
          WASD
        </button>
        <button type="button" onclick={() => paintLeds(KEY_GROUPS.ARROWS, parseBrushRgb())}>
          Arrows
        </button>
        <button type="button" onclick={() => paintLeds(KEY_GROUPS.FROW, parseBrushRgb())}>
          F-Row
        </button>
        <button type="button" onclick={() => paintLeds(KEY_GROUPS.MODIFIERS, parseBrushRgb())}>
          Modifiers
        </button>
      </div>
    </fieldset>

    <fieldset>
      <legend>Per-Key Brightness</legend>
      <div class="field">
        <div class="field-header">
          <label for="perkey-brightness">Brightness</label>
          <output for="perkey-brightness">{formState.brightness} / 5</output>
        </div>
        <input
          id="perkey-brightness"
          type="range"
          min="0"
          max="5"
          step="1"
          bind:value={formState.brightness}
        />
      </div>
    </fieldset>
  </div>
</div>

<style>
  .sync-card {
    margin-block-end: 0;
    padding: 0.85rem 1rem;
  }

  .sync-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-block-end: 0.65rem;
  }

  .color-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
  }

  input[type="color"] {
    width: 44px;
    min-height: 38px;
    padding: 3px;
    border-radius: 8px;
    border: 1px solid var(--border-strong);
    background: var(--surface-alt);
    cursor: pointer;
  }

  .hex-input {
    width: 7.6rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    text-transform: uppercase;
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .swatch {
    min-width: 30px;
    min-height: 30px;
    padding: 0;
    border-radius: 6px;
    border: 1px solid var(--border-strong);
  }

  .region-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.45rem;
  }

  .region-grid button {
    min-height: 36px;
    padding: 0.3rem 0.65rem;
    font-size: 0.86rem;
  }
</style>
