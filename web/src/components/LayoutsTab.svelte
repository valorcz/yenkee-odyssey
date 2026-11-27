<script>
  import { MODES } from "../lib/protocol.js";
  import {
    BUILT_IN_PRESETS,
    parseLayoutYaml,
    serializeLayoutYaml,
  } from "../lib/presets.js";
  import KeyboardSvg from "./KeyboardSvg.svelte";

  let {
    connected,
    busy,
    finish = "white",
    formState,
    customRgb,
    liveRamPreview = false,
    flashWriteCount = 0,
    userPresets = [],
    onChangeFinish,
    onToggleLiveRam,
    onLoadLayout,
    onSaveUserLayout,
    onDeleteUserLayout,
    onApplyToFlash,
    onStatus,
  } = $props();

  let layoutName = $state("");
  let layoutDesc = $state("");
  let yamlText = $state("");
  let yamlEdited = $state(false);
  let fileInputEl = null;

  function currentAsYaml(nameOverride) {
    return serializeLayoutYaml({
      name: nameOverride || layoutName.trim() || "My Odyssey Layout",
      description: layoutDesc.trim(),
      settings: formState,
      customRgb,
    });
  }

  $effect(() => {
    const _deps = [
      formState.mode,
      formState.colorHex,
      formState.rainbow,
      formState.brightness,
      formState.speed,
      formState.direction,
      formState.submode,
      formState.pollingRate,
      formState.winLock,
      formState.wasdSwap,
      customRgb,
    ];
    if (!yamlEdited && _deps) {
      yamlText = currentAsYaml();
    }
  });

  function modeSummary(preset) {
    const id = Number(preset.settings?.mode ?? 6);
    const label = MODES.find((m) => m.id === id)?.name || `Mode ${id}`;
    const b = preset.settings?.brightness ?? 3;
    const hz = preset.settings?.pollingRate ?? 1000;
    return `${label} · Brightness ${b}/5 · ${hz} Hz`;
  }

  function handleSaveSubmit(e) {
    e.preventDefault();
    const trimmed = layoutName.trim();
    if (!trimmed) {
      onStatus?.("Enter a layout name before saving.", "warn");
      return;
    }
    onSaveUserLayout?.({ name: trimmed, description: layoutDesc.trim() });
    yamlEdited = false;
    yamlText = currentAsYaml(trimmed);
  }

  function handleLoadPreset(preset) {
    layoutName = preset.builtin ? `${preset.name} Copy` : preset.name;
    layoutDesc = preset.description || "";
    yamlEdited = false;
    onLoadLayout?.(preset);
  }

  async function copyPresetYaml(preset) {
    const text = serializeLayoutYaml({
      name: preset.name,
      description: preset.description,
      settings: preset.settings,
      customRgb: preset.customRgb,
    });
    try {
      await navigator.clipboard.writeText(text);
      onStatus?.(`Copied "${preset.name}" YAML to clipboard.`, "ok");
    } catch {
      yamlText = text;
      yamlEdited = true;
      onStatus?.("Clipboard unavailable — YAML loaded into the editor below.", "warn");
    }
  }

  async function copyCurrentYaml() {
    try {
      await navigator.clipboard.writeText(yamlText);
      onStatus?.("Copied layout YAML to clipboard.", "ok");
    } catch {
      onStatus?.("Copy failed — select and copy the YAML text manually.", "warn");
    }
  }

  function downloadYaml() {
    const slug = (layoutName.trim() || "odyssey-layout")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "odyssey-layout";
    const blob = new Blob([yamlText], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}.yaml`;
    a.click();
    URL.revokeObjectURL(url);
    onStatus?.(`Downloaded ${slug}.yaml.`, "ok");
  }

  function applyYamlString(text, sourceLabel = "YAML") {
    try {
      const parsed = parseLayoutYaml(text);
      layoutName = parsed.name;
      layoutDesc = parsed.description || "";
      yamlEdited = false;
      onLoadLayout?.(parsed);
      onStatus?.(`Imported "${parsed.name}" from ${sourceLabel}.`, "ok");
    } catch (err) {
      onStatus?.(`Import error: ${err.message}`, "error");
    }
  }

  function handleFileSelected(e) {
    const file = e.currentTarget.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      yamlText = text;
      yamlEdited = true;
      applyYamlString(text, file.name);
    };
    reader.readAsText(file);
    e.currentTarget.value = "";
  }

  function refreshYamlFromCurrent() {
    yamlEdited = false;
    yamlText = currentAsYaml();
  }
</script>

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
    />

    <section class="card sync-card" aria-label="Layout hardware sync">
      <div class="sync-row">
        <label class="switch-row" for="layouts-live-ram">
          <input
            id="layouts-live-ram"
            type="checkbox"
            role="switch"
            class="switch-input"
            checked={liveRamPreview}
            disabled={!connected}
            onchange={(e) => onToggleLiveRam(e.currentTarget.checked)}
          />
          Live Preview (RAM · zero flash wear)
        </label>
        <span class="hint">Flash writes: <code>{flashWriteCount}</code></span>
      </div>

      <div class="actions">
        <button type="button" class="primary" disabled={!connected || busy} onclick={onApplyToFlash}>
          Save Active Layout to Keyboard (Flash)
        </button>
        <span class="hint">Profile {formState.profile}</span>
      </div>
    </section>

    <form class="card save-card" onsubmit={handleSaveSubmit} aria-label="Save current layout">
      <h2 class="card-heading">Save Current Layout</h2>
      <div class="save-fields">
        <div class="field">
          <label for="layout-name-input">Layout Name</label>
          <input
            id="layout-name-input"
            type="text"
            placeholder="e.g. Programming, Gaming, Work"
            bind:value={layoutName}
            required
          />
        </div>
        <div class="field">
          <label for="layout-desc-input">Description (optional)</label>
          <input
            id="layout-desc-input"
            type="text"
            placeholder="Short note"
            bind:value={layoutDesc}
          />
        </div>
      </div>
      <div class="actions">
        <button type="submit">Save to Browser Library</button>
        <span class="hint">Captures your current lighting mode, USB flags, and per-key RGB map.</span>
      </div>
    </form>
  </div>

  <div class="studio-controls">
    <fieldset>
      <legend>Your Saved Layouts ({userPresets.length})</legend>
      {#if userPresets.length === 0}
        <p class="hint">
          No saved layouts yet. Customize colors or load a starter preset, then save it on the left.
        </p>
      {:else}
        <ul class="preset-list">
          {#each userPresets as preset (preset.id)}
            <li class="preset-item">
              <div class="preset-info">
                <strong>{preset.name}</strong>
                <span class="preset-meta">{modeSummary(preset)}</span>
                {#if preset.description}
                  <span class="preset-desc">{preset.description}</span>
                {/if}
              </div>
              <div class="preset-btns">
                <button type="button" class="mini-btn" onclick={() => handleLoadPreset(preset)}>
                  Load
                </button>
                <button type="button" class="mini-btn" onclick={() => copyPresetYaml(preset)}>
                  YAML
                </button>
                <button
                  type="button"
                  class="mini-btn danger"
                  onclick={() => onDeleteUserLayout?.(preset.id)}
                >
                  Delete
                </button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </fieldset>

    <fieldset>
      <legend>Starter Presets</legend>
      <ul class="preset-list">
        {#each BUILT_IN_PRESETS as preset (preset.id)}
          <li class="preset-item">
            <div class="preset-info">
              <strong>{preset.name}</strong>
              <span class="preset-meta">{modeSummary(preset)}</span>
              <span class="preset-desc">{preset.description}</span>
            </div>
            <div class="preset-btns">
              <button type="button" class="mini-btn" onclick={() => handleLoadPreset(preset)}>
                Load
              </button>
              <button type="button" class="mini-btn" onclick={() => copyPresetYaml(preset)}>
                YAML
              </button>
            </div>
          </li>
        {/each}
      </ul>
    </fieldset>

    <fieldset>
      <legend>Share / Export / Import (YAML)</legend>
      <div class="field">
        <div class="field-header">
          <label for="yaml-box">Layout YAML (<code>yenkee-odyssey/v1</code>)</label>
          <button type="button" class="mini-btn" onclick={refreshYamlFromCurrent}>
            Refresh from Current
          </button>
        </div>
        <textarea
          id="yaml-box"
          class="yaml-box"
          rows="11"
          bind:value={yamlText}
          oninput={() => { yamlEdited = true; }}
          spellcheck="false"
        ></textarea>
      </div>

      <input
        bind:this={fileInputEl}
        type="file"
        accept=".yaml,.yml,.json,text/plain"
        style="display:none"
        onchange={handleFileSelected}
      />

      <div class="actions">
        <button type="button" class="mini-btn" onclick={copyCurrentYaml}>Copy YAML</button>
        <button type="button" class="mini-btn" onclick={downloadYaml}>Download .yaml</button>
        <button type="button" class="mini-btn" onclick={() => fileInputEl?.click()}>
          Import File…
        </button>
        <button
          type="button"
          class="mini-btn primary"
          onclick={() => applyYamlString(yamlText, "pasted YAML")}
        >
          Apply YAML
        </button>
      </div>
    </fieldset>
  </div>
</div>

<style>
  .sync-card,
  .save-card {
    margin-block-end: 0;
    padding: 0.85rem 1rem;
  }

  .card-heading {
    margin: 0 0 0.6rem;
    font-size: 0.96rem;
    font-weight: 600;
  }

  .sync-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-block-end: 0.6rem;
  }

  .save-fields {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.65rem;
    margin-block-end: 0.65rem;
  }

  @media (min-width: 600px) {
    .save-fields {
      grid-template-columns: 1fr 1fr;
    }
  }

  .save-fields .field {
    margin-block-end: 0;
  }

  .preset-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .preset-item {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.55rem 0.7rem;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--surface-alt);
  }

  .preset-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 0.1rem;
  }

  .preset-meta {
    font-size: 0.78rem;
    color: var(--text-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  .preset-desc {
    font-size: 0.82rem;
    color: var(--text-muted);
  }

  .preset-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .mini-btn {
    min-height: 32px;
    padding: 0.2rem 0.6rem;
    font-size: 0.82rem;
  }

  .yaml-box {
    width: 100%;
    padding: 0.65rem 0.75rem;
    border-radius: 8px;
    border: 1px solid var(--border-strong);
    background: var(--surface-alt);
    color: var(--text);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.82rem;
    line-height: 1.45;
    resize: vertical;
  }

  .yaml-box:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
</style>
