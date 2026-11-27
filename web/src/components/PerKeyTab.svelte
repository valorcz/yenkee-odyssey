<script>
  import { KEYMAP, KEY_GROUPS } from "../lib/keymap.js";
  import { hexToRgb } from "../lib/protocol.js";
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
    brushHex = $bindable("#FF7200"),
    liveRamPreview = false,
    flashWriteCount = 0,
    onChangeFinish,
    onUpdateCustomRgb,
    onToggleLiveRam,
    onSaveCustom,
  } = $props();

  let paintTool = $state("paint");

  const TOOL_OPTIONS = [
    { value: "paint", label: "Paint Color" },
    { value: "off", label: "Turn Off Key" },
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
</script>

<div class="studio-grid studio-wide">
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

    <LiveSyncBar
      id="perkey-live-ram"
      {connected}
      {liveRamPreview}
      {onToggleLiveRam}
      profile={formState.profile}
      {flashWriteCount}
      statusText={liveRamPreview ? "Live RAM" : ""}
      statusKind="ok"
      hint={`Writes your painted key map to Profile ${formState.profile} and sets mode to Custom (19). Zero flash wear while Live Preview is active.`}
    >
      {#snippet actions()}
        <button type="button" class="primary" disabled={!connected || busy} onclick={onSaveCustom}>
          Save Custom (Flash)
        </button>
      {/snippet}
    </LiveSyncBar>
  </div>

  <div class="studio-controls">
    <fieldset>
      <legend>Brush Tool</legend>

      <div class="field">
        <SegmentedControl
          name="paint_tool"
          ariaLabel="Key brush mode"
          options={TOOL_OPTIONS}
          value={paintTool}
          onchange={(v) => { paintTool = v; }}
        />
        <p class="hint">Click or drag keys on the keyboard. Hold <strong>Shift</strong> anytime to turn a key off.</p>
      </div>

      <ColorPicker
        idPrefix="brush-color"
        label="Brush Color"
        bind:value={brushHex}
        onPick={() => { paintTool = "paint"; }}
      />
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
      <RangeSlider
        id="perkey-brightness"
        label="Brightness"
        min={0}
        max={5}
        bind:value={formState.brightness}
      />
    </fieldset>
  </div>
</div>

<style>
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
