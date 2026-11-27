<script>
  import { MODES } from "../lib/protocol.js";
  import KeyboardSvg from "./KeyboardSvg.svelte";

  let {
    connected,
    busy,
    finish = "white",
    formState = $bindable(),
    customRgb = $bindable(),
    liveRamPreview = $bindable(),
    autoApply = $bindable(),
    isDirty = false,
    differsFromInitial = false,
    flashWriteCount = 0,
    onChangeFinish,
    onToggleLiveRam,
    onProfileChange,
    onApply,
    onRevertSaved,
    onRevertInitial,
    onReset,
    onOpenPerKey,
  } = $props();

  const SWATCHES = [
    { hex: "#FF7200", label: "Odyssey Orange" },
    { hex: "#FFFFFF", label: "White" },
    { hex: "#0088FF", label: "Blue" },
    { hex: "#FF2020", label: "Red" },
    { hex: "#00E060", label: "Green" },
    { hex: "#8000FF", label: "Purple" },
  ];

  const modeNum = $derived(Number(formState.mode));
  const showColor = $derived(modeNum !== 20 && modeNum !== 4 && modeNum !== 19);
  const showBrightness = $derived(modeNum !== 20);
  const showSpeed = $derived(
    modeNum !== 6 && modeNum !== 19 && modeNum !== 20 && modeNum !== 0xfe
  );
  const showSubmode = $derived(modeNum === 17);

  function handlePickerInput(e) {
    formState.colorHex = e.target.value.toUpperCase();
    formState.rainbow = false;
  }

  function handleHexInput(e) {
    e.target.setCustomValidity("");
    const val = e.target.value.trim();
    if (/^#?[0-9a-fA-F]{6}$/.test(val)) {
      formState.colorHex = val.startsWith("#") ? val.toUpperCase() : `#${val.toUpperCase()}`;
      formState.rainbow = false;
    }
  }

  function handleHexBlur(e) {
    const val = e.target.value.trim();
    if (!/^#?[0-9a-fA-F]{6}$/.test(val)) {
      e.target.setCustomValidity("Enter a 6-digit hex color like #FF7200.");
    } else {
      e.target.setCustomValidity("");
      formState.colorHex = val.startsWith("#") ? val.toUpperCase() : `#${val.toUpperCase()}`;
    }
  }

  function pickSwatch(hex) {
    formState.colorHex = hex;
    formState.rainbow = false;
  }

  function handleSubmit(e) {
    e.preventDefault();
    const hexEl = e.currentTarget.querySelector("#color-hex");
    if (hexEl && !/^#?[0-9a-fA-F]{6}$/.test(formState.colorHex.trim())) {
      hexEl.setCustomValidity("Enter a 6-digit hex color like #FF7200.");
      hexEl.reportValidity();
      hexEl.focus();
      return;
    }
    onApply();
  }
</script>

<form onsubmit={handleSubmit} aria-label="Profile and lighting settings">
  <div class="studio-grid">
    <div class="studio-preview">
      <KeyboardSvg
        mode={formState.mode}
        colorHex={formState.colorHex}
        rainbow={formState.rainbow}
        brightness={formState.brightness}
        speed={formState.speed}
        direction={formState.direction}
        winLock={formState.winLock}
        {finish}
        {customRgb}
        {liveRamPreview}
        interactive={false}
        {onChangeFinish}
        {onOpenPerKey}
      />

      <section class="card action-card" aria-label="Live sync and commit actions">
        <div class="actions-header">
          <label class="switch-row" for="live-ram-check">
            <input
              id="live-ram-check"
              type="checkbox"
              role="switch"
              class="switch-input"
              checked={liveRamPreview}
              disabled={!connected}
              onchange={(e) => onToggleLiveRam(e.currentTarget.checked)}
            />
            Live Preview (RAM · zero flash wear)
          </label>
          {#if isDirty}
            <span class="dirty-pill">Unsaved changes</span>
          {:else if connected}
            <span class="hint">In sync with saved</span>
          {/if}
        </div>

        <div class="actions">
          <button type="submit" class="primary" disabled={!connected || busy}>
            Save to Keyboard
          </button>
          <button
            type="button"
            disabled={!connected || busy || (!isDirty && !liveRamPreview)}
            onclick={onRevertSaved}
          >
            Revert to Saved
          </button>
          <button
            type="button"
            disabled={!connected || busy || !differsFromInitial}
            onclick={onRevertInitial}
          >
            Revert to Initial
          </button>
        </div>
      </section>
    </div>

    <div class="studio-controls">
      <fieldset>
        <legend>Profile</legend>
        <div class="field">
          <div class="segmented" role="radiogroup" aria-label="Profile slot">
            {#each [0, 1, 2] as p}
              <label class="seg-option">
                <input
                  type="radio"
                  name="profile"
                  value={p}
                  checked={formState.profile === p}
                  onchange={() => onProfileChange(p)}
                />
                Profile {p}{p === 0 ? " (Default)" : ""}
              </label>
            {/each}
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend>Lighting</legend>

        <div class="field">
          <label for="mode-select">Effect Mode</label>
          <select id="mode-select" name="mode" bind:value={formState.mode}>
            {#each MODES as m (m.id)}
              <option value={m.id}>{m.name} ({m.id})</option>
            {/each}
          </select>
          {#if modeNum === 19 && onOpenPerKey}
            <div class="inline-callout">
              <span class="hint">Uses your painted per-key color table.</span>
              <button type="button" class="mini-btn" onclick={onOpenPerKey}>
                Open Per-Key Colors tab →
              </button>
            </div>
          {/if}
        </div>

        {#if showColor}
          <div class="field">
            <label for="color-picker">Color</label>
            <div class="color-row">
              <input
                id="color-picker"
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(formState.colorHex) ? formState.colorHex : "#FF7200"}
                oninput={handlePickerInput}
                aria-label="Pick RGB color"
              />
              <input
                id="color-hex"
                name="color_hex"
                type="text"
                class="hex-input"
                bind:value={formState.colorHex}
                oninput={handleHexInput}
                onblur={handleHexBlur}
                pattern="^#?[0-9a-fA-F]{6}$"
                autocorrect="off"
                autocapitalize="none"
                spellcheck="false"
                required
              />
              <div class="swatches" aria-label="Preset colors">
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

          <div class="field">
            <label class="checkbox-row" for="rainbow-check">
              <input id="rainbow-check" name="rainbow" type="checkbox" bind:checked={formState.rainbow} />
              Multi-color / Rainbow
            </label>
          </div>
        {/if}

        {#if showBrightness}
          <div class="field">
            <div class="field-header">
              <label for="brightness-range">Brightness</label>
              <output for="brightness-range">{formState.brightness} / 5</output>
            </div>
            <input
              id="brightness-range"
              name="brightness"
              type="range"
              min="0"
              max="5"
              step="1"
              bind:value={formState.brightness}
            />
          </div>
        {/if}

        {#if showSpeed}
          <div class="field">
            <div class="field-header">
              <label for="speed-range">Animation Speed</label>
              <output for="speed-range">{formState.speed} / 4</output>
            </div>
            <input
              id="speed-range"
              name="speed"
              type="range"
              min="0"
              max="4"
              step="1"
              bind:value={formState.speed}
            />
          </div>
        {/if}

        {#if showSubmode}
          <div class="field">
            <label for="submode-live-input">Surmount Submode / ZZCC (0–255)</label>
            <input
              id="submode-live-input"
              type="number"
              min="0"
              max="255"
              bind:value={formState.submode}
            />
          </div>
        {/if}
      </fieldset>

      <fieldset>
        <legend>Keyboard &amp; USB</legend>

        <div class="field">
          <span class="field-label">USB Report Rate</span>
          <div class="segmented" role="radiogroup" aria-label="USB Report Rate">
            {#each [125, 250, 500, 1000] as hz}
              <label class="seg-option">
                <input
                  type="radio"
                  name="polling_rate"
                  value={hz}
                  bind:group={formState.pollingRate}
                />
                {hz} Hz
              </label>
            {/each}
          </div>
        </div>

        <div class="inline-checks">
          <label class="checkbox-row" for="win-lock-check">
            <input id="win-lock-check" name="win_lock" type="checkbox" bind:checked={formState.winLock} />
            Windows Lock
          </label>
          <label class="checkbox-row" for="wasd-swap-check">
            <input id="wasd-swap-check" name="wasd_swap" type="checkbox" bind:checked={formState.wasdSwap} />
            Swap WASD / Arrows
          </label>
        </div>
      </fieldset>

      <details class="adv-details">
        <summary>Advanced &amp; Sync Options</summary>

        <div class="field">
          <label for="direction-input">Direction / Fx (0–255)</label>
          <input
            id="direction-input"
            name="direction"
            type="number"
            min="0"
            max="255"
            bind:value={formState.direction}
          />
          <div class="fx-presets">
            <button type="button" onclick={() => { formState.direction = 0; }}>0 (Left→Right)</button>
            <button type="button" onclick={() => { formState.direction = 1; }}>1 (Right→Left)</button>
            <button type="button" onclick={() => { formState.direction = 255; }}>255 (Default)</button>
          </div>
        </div>

        <div class="field">
          <label for="submode-input">Surmount Submode / ZZCC (0–255)</label>
          <input
            id="submode-input"
            name="submode"
            type="number"
            min="0"
            max="255"
            bind:value={formState.submode}
          />
        </div>

        <div class="field">
          <label class="checkbox-row" for="auto-apply-check">
            <input
              id="auto-apply-check"
              type="checkbox"
              bind:checked={autoApply}
              disabled={!connected || liveRamPreview}
            />
            Auto-apply preset changes (650 ms debounce)
          </label>
          <p class="hint">
            Writes firmware changes automatically after you pause. Session flash writes:
            <code>{flashWriteCount}</code>.
          </p>
        </div>

        <div class="field">
          <button type="button" class="danger" disabled={!connected || busy} onclick={onReset}>
            Reset to Safe Defaults
          </button>
          <p class="hint">
            Uninitialized factory bytes (<code>Key6Flag = 0xFF</code>) are automatically repaired on save.
          </p>
        </div>
      </details>
    </div>
  </div>
</form>

<style>
  .action-card {
    margin-block-end: 0;
    padding: 0.85rem 1rem;
  }

  .actions-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-block-end: 0.65rem;
  }

  .inline-callout {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem;
    margin-block-start: 0.25rem;
  }

  .mini-btn {
    min-height: 32px;
    padding: 0.2rem 0.6rem;
    font-size: 0.82rem;
  }

  .color-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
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
    gap: 0.32rem;
  }

  .swatch {
    min-width: 30px;
    min-height: 30px;
    padding: 0;
    border-radius: 6px;
    border: 1px solid var(--border-strong);
  }

  .inline-checks {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.15rem;
  }

  .fx-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-block-start: 0.25rem;
  }

  .fx-presets button {
    min-height: 32px;
    padding: 0.2rem 0.55rem;
    font-size: 0.82rem;
  }

  .adv-details {
    margin-block-end: 0;
  }

  .dirty-pill {
    padding: 0.12rem 0.52rem;
    border-radius: 999px;
    font-size: 0.78rem;
    font-weight: 600;
    background: var(--warn-bg);
    border: 1px solid var(--warn-border);
    color: var(--warn-text);
  }
</style>
