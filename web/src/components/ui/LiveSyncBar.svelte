<script>
  import ToggleSwitch from "./ToggleSwitch.svelte";

  let {
    id,
    connected = false,
    liveRamPreview = false,
    onToggleLiveRam,
    profile = 0,
    flashWriteCount = 0,
    statusText = "",
    statusKind = "muted",
    hint = "",
    actions = null,
  } = $props();
</script>

<section class="card sync-bar" aria-label="Live preview and keyboard commit">
  <div class="sync-top">
    <ToggleSwitch
      {id}
      label="Live Preview (RAM)"
      checked={liveRamPreview}
      disabled={!connected}
      onchange={onToggleLiveRam}
    />

    <div class="sync-meta">
      {#if statusText}
        <span class="status-pill" data-kind={statusKind}>{statusText}</span>
      {/if}
      <span class="hint">Profile {profile} · {flashWriteCount} flash writes</span>
    </div>
  </div>

  {#if actions}
    <div class="actions">
      {@render actions()}
    </div>
  {/if}

  {#if hint}
    <p class="hint sync-hint">{hint}</p>
  {/if}
</section>

<style>
  .sync-bar {
    margin-block-end: 0;
    padding: 0.85rem 1rem;
  }

  .sync-top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-block-end: 0.6rem;
  }

  .sync-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .status-pill {
    padding: 0.12rem 0.52rem;
    border-radius: 999px;
    font-size: 0.78rem;
    font-weight: 600;
    border: 1px solid var(--border);
    background: var(--surface-alt);
    color: var(--text-muted);
  }

  .status-pill[data-kind="warn"] {
    background: var(--warn-bg);
    border-color: var(--warn-border);
    color: var(--warn-text);
  }

  .status-pill[data-kind="ok"] {
    background: var(--ok-bg);
    border-color: var(--ok-border);
    color: var(--ok-text);
  }

  .sync-hint {
    margin-block-start: 0.45rem;
  }
</style>
