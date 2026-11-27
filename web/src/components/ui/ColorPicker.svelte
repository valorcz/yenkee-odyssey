<script>
  const HEX_PATTERN = "#?[0-9a-fA-F]{6}";

  const SWATCHES = [
    { hex: "#FF7200", label: "Odyssey Orange" },
    { hex: "#FFFFFF", label: "White" },
    { hex: "#0088FF", label: "Blue" },
    { hex: "#FF2020", label: "Red" },
    { hex: "#00E060", label: "Green" },
    { hex: "#8000FF", label: "Purple" },
  ];

  let {
    idPrefix,
    label = "Color",
    value = $bindable("#FF7200"),
    required = false,
    onPick = null,
  } = $props();

  let hexInputEl = null;

  function normalizeHex(raw) {
    const trimmed = String(raw || "").trim();
    if (!/^#?[0-9a-fA-F]{6}$/.test(trimmed)) return null;
    return (trimmed.startsWith("#") ? trimmed : `#${trimmed}`).toUpperCase();
  }

  function handlePickerInput(e) {
    const next = e.currentTarget.value.toUpperCase();
    value = next;
    hexInputEl?.setCustomValidity("");
    onPick?.(next);
  }

  function handleHexInput(e) {
    e.currentTarget.setCustomValidity("");
    const normalized = normalizeHex(e.currentTarget.value);
    if (normalized) {
      value = normalized;
      onPick?.(normalized);
    }
  }

  function handleHexBlur(e) {
    const normalized = normalizeHex(e.currentTarget.value);
    if (normalized) {
      e.currentTarget.setCustomValidity("");
      value = normalized;
    } else {
      e.currentTarget.setCustomValidity("Enter a 6-digit hex color like #FF7200.");
    }
  }

  function pickSwatch(hex) {
    value = hex;
    hexInputEl?.setCustomValidity("");
    onPick?.(hex);
  }
</script>

<div class="field">
  <label for={`${idPrefix}-picker`}>{label}</label>
  <div class="color-row">
    <input
      id={`${idPrefix}-picker`}
      type="color"
      value={normalizeHex(value) || "#FF7200"}
      oninput={handlePickerInput}
      aria-label={`Pick ${label}`}
    />
    <input
      bind:this={hexInputEl}
      id={`${idPrefix}-hex`}
      type="text"
      class="hex-input"
      bind:value
      oninput={handleHexInput}
      onblur={handleHexBlur}
      pattern={HEX_PATTERN}
      autocorrect="off"
      autocapitalize="none"
      spellcheck="false"
      {required}
      aria-label={`${label} hex value`}
    />
    <div class="swatches" aria-label="Preset colors">
      {#each SWATCHES as s (s.hex)}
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

<style>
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
</style>
