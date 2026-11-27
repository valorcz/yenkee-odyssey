<script>
  let {
    key6Health,
    activeProfile,
    flashWriteCount,
    cfgHex,
    infoHex,
    packetLog,
  } = $props();
</script>

<section class="card" aria-labelledby="diag-title">
  <h2 id="diag-title" style="margin-top:0; font-size:1.15rem">Diagnostics &amp; Raw Inspector</h2>

  <div class="diag-grid">
    <div class="diag-item">
      <span class="diag-label">Key6Flag Health (byte 20)</span>
      <span class="diag-val">{key6Health}</span>
    </div>
    <div class="diag-item">
      <span class="diag-label">Active Profile in Flash</span>
      <span class="diag-val">{activeProfile}</span>
    </div>
    <div class="diag-item">
      <span class="diag-label">Flash Writes This Session</span>
      <span class="diag-val">{flashWriteCount}</span>
    </div>
  </div>

  <div class="diag-item" style="margin-bottom:0.75rem">
    <span class="diag-label">34-byte Config Hex</span>
    <span class="diag-val">{cfgHex}</span>
  </div>

  <div class="diag-item" style="margin-bottom:0.75rem">
    <span class="diag-label">Device Info Hex (cmd 0x03)</span>
    <span class="diag-val">{infoHex}</span>
  </div>

  <label for="pkt-log">TX / RX Packet Log</label>
  <pre id="pkt-log">{packetLog.length ? packetLog.join("\n") : "No packets sent yet."}</pre>
</section>

<style>
  .diag-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 0.65rem;
    margin-block-end: 0.75rem;
  }

  .diag-item {
    padding: 0.6rem 0.8rem;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--surface-alt);
  }

  .diag-label {
    display: block;
    font-size: 0.8rem;
    color: var(--text-muted);
  }

  .diag-val {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.88rem;
    font-weight: 600;
    word-break: break-all;
  }
</style>
