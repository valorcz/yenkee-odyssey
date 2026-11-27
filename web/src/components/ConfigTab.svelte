<script>
  import { MODES } from "../lib/protocol.js";
  import KeyboardSvg from "./KeyboardSvg.svelte";
  import ColorPicker from "./ui/ColorPicker.svelte";
  import LiveSyncBar from "./ui/LiveSyncBar.svelte";
  import RangeSlider from "./ui/RangeSlider.svelte";
  import SegmentedControl from "./ui/SegmentedControl.svelte";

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

  const PROFILE_OPTIONS = [
    { value: 0, label: "Profile 0 (Default)" },
    { value: 1, label: "Profile 1" },
    { value: 2, label: "Profile 2" },
  ];

  const POLLING_OPTIONS = [125, 250, 500, 1000].map((hz) => ({
    value: hz,
    label: `${hz} Hz`,
  }));

  const modeNum = $derived(Number(formState.mode));
  const showColor = $derived(modeNum !== 20 && modeNum !== 4 && modeNum !== 19);
  const showBrightness = $derived(modeNum !== 20);
  const showSpeed = $derived(
    modeNum !== 6 && modeNum !== 19 && modeNum !== 20 && modeNum !== 0xfe
  );
  const showSubmode = $derived(modeNum === 17);

  function handleSubmit(e) {
    e.preventDefault();
    if (showColor) {
      const hexEl = e.currentTarget.querySelector("#preset-color-hex");
      const trimmed = formState.colorHex.trim();
      if (!/^#?[0-9a-fA-F]{6}$/.test(trimmed)) {
        hexEl?.setCustomValidity("Enter a 6-digit hex color like #FF7200.");
        hexEl?.reportValidity();
        hexEl?.focus();
        return;
      }
      hexEl?.setCustomValidity("");
      formState.colorHex = (trimmed.startsWith("#") ? trimmed : `#${trimmed}`).toUpperCase();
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

      <LiveSyncBar
        id="config-live-ram"
        {connected}
        {liveRamPreview}
        {onToggleLiveRam}
        profile={formState.profile}
        {flashWriteCount}
        statusText={isDirty ? "Unsaved changes" : (connected ? "In sync" : "")}
        statusKind={isDirty ? "warn" : "ok"}
      >
        {#snippet actions()}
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
        {/snippet}
      </LiveSyncBar>
    </div>

    <div class="studio-controls">
      <fieldset>
        <legend>Profile</legend>
        <div class="field">
          <SegmentedControl
            name="profile"
            ariaLabel="Profile slot"
            options={PROFILE_OPTIONS}
            value={formState.profile}
            onchange={onProfileChange}
          />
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
          <ColorPicker
            idPrefix="preset-color"
            label="Color"
            bind:value={formState.colorHex}
            required={true}
            onPick={() => { formState.rainbow = false; }}
          />

          <div class="field">
            <label class="checkbox-row" for="rainbow-check">
              <input id="rainbow-check" name="rainbow" type="checkbox" bind:checked={formState.rainbow} />
              Multi-color / Rainbow
            </label>
          </div>
        {/if}

        {#if showBrightness}
          <RangeSlider
            id="brightness-range"
            name="brightness"
            label="Brightness"
            min={0}
            max={5}
            bind:value={formState.brightness}
          />
        {/if}

        {#if showSpeed}
          <RangeSlider
            id="speed-range"
            name="speed"
            label="Animation Speed"
            min={0}
            max={4}
            bind:value={formState.speed}
          />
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
          <SegmentedControl
            name="polling_rate"
            ariaLabel="USB Report Rate"
            options={POLLING_OPTIONS}
            value={formState.pollingRate}
            onchange={(hz) => { formState.pollingRate = hz; }}
          />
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
            Writes firmware changes automatically after you pause.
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
</style>
