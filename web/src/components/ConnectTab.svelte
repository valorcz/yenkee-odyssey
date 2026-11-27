<script>
  let {
    webHidSupported,
    connected,
    productName,
    busy,
    isLinux,
    forceOpenUdev,
    onConnect,
    onDisconnect,
    onRefresh,
    onReset,
    onUnlock,
    onGoToConfig,
    onStatus,
  } = $props();

  const UDEV_SNIPPET = `sudo tee /etc/udev/rules.d/60-yenkee-odyssey.rules >/dev/null <<'EOF'
SUBSYSTEMS=="usb|hidraw", ATTRS{idVendor}=="320f", ATTRS{idProduct}=="5055", TAG+="uaccess"
EOF

sudo udevadm control --reload-rules
sudo udevadm trigger`;

  async function copyUdev() {
    try {
      await navigator.clipboard.writeText(UDEV_SNIPPET);
      onStatus("Copied Linux udev command to clipboard.", "ok");
    } catch {
      onStatus("Copy failed — select and copy the command block manually.", "warn");
    }
  }
</script>

<section class="card" aria-labelledby="conn-title">
  <h2 id="conn-title" style="margin-top:0; font-size:1.15rem">Device Connection</h2>
  <p class="hint" style="margin-bottom:0.9rem">
    Connects over WebHID to <strong>Yenkee Odyssey (YKB 31)</strong>
    (<code>320f:5055</code>, Usage Page <code>0xFF1C</code>, Usage <code>0x0092</code>) and loads the
    keyboard's current profile automatically. Standard typing is never intercepted.
  </p>

  {#if !webHidSupported}
    <p class="status-banner" data-kind="error" role="alert">
      WebHID is unavailable in this browser or context. Open this page in a Chromium-based browser
      (Chrome, Edge, Brave, Vivaldi, or Opera) over <code>https://</code> or <code>http://localhost</code>.
    </p>
  {/if}

  <div class="actions">
    <button
      type="button"
      class="primary"
      disabled={!webHidSupported || connected || busy}
      onclick={onConnect}
    >
      Connect Keyboard
    </button>
    <button type="button" disabled={!connected || busy} onclick={onDisconnect}>
      Disconnect
    </button>
    <button type="button" disabled={!connected || busy} onclick={onRefresh}>
      Reload from Keyboard
    </button>
    {#if connected}
      <button type="button" onclick={onGoToConfig}>
        Open Lighting &amp; Settings →
      </button>
    {/if}
  </div>

  {#if connected}
    <p class="hint" style="margin-top:0.8rem">
      Active device: <strong>{productName || "Telink ODYSSEY"}</strong>
    </p>
  {/if}
</section>

<details open={isLinux || forceOpenUdev}>
  <summary>Linux Setup Hint: Granting HID Permissions (udev rule)</summary>
  <p class="hint" style="margin-bottom:0.5rem">
    On Windows and macOS, WebHID works out of the box. On <strong>Linux</strong>, Chromium needs read/write
    access to <code>/dev/hidraw*</code>. Run these commands once in a terminal, then replug if needed:
  </p>
  <pre>{UDEV_SNIPPET}</pre>
  <div class="actions">
    <button type="button" onclick={copyUdev}>Copy Linux udev Command</button>
    <span class="hint">Ensure the keyboard's physical switch is in <strong>Wired</strong> mode.</span>
  </div>
</details>

<section class="card" aria-labelledby="recovery-title">
  <h2 id="recovery-title" style="margin-top:0; font-size:1.1rem">Recovery Tools</h2>
  <p class="hint" style="margin-bottom:0.85rem">
    If typing ever stalls due to an interrupted write or uninitialized factory
    <code>Key6Flag = 0xFF</code> flash bytes, unlock or reset the active profile to safe defaults
    (<code>Normal</code>, <code>#FFFFFF</code>, <code>1000 Hz</code>, <code>Key6Flag = 1</code>).
  </p>
  <div class="actions">
    <button type="button" class="danger" disabled={!connected || busy} onclick={onReset}>
      Reset to Safe Defaults
    </button>
    <button type="button" disabled={!connected || busy} onclick={onUnlock}>
      Unlock (Send END 0x02)
    </button>
  </div>
</section>
