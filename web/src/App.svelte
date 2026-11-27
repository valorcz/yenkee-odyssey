<script>
  import { onMount } from "svelte";
  import {
    CUSTOM_RGB_BYTES,
    OdysseyHID,
    POLLING_RATES,
    POLLING_RATE_TO_CODE,
    SAFE_DEFAULT_CONFIG,
    bytesToHex,
    hexToRgb,
    rgbToHex,
    sanitizeConfig,
  } from "./lib/protocol.js";
  import { KEYMAP } from "./lib/keymap.js";
  import { buildPreviewFrame } from "./lib/preview.js";
  import { loadUserPresets, saveUserPresets } from "./lib/presets.js";
  import ConnectTab from "./components/ConnectTab.svelte";
  import ConfigTab from "./components/ConfigTab.svelte";
  import PerKeyTab from "./components/PerKeyTab.svelte";
  import LayoutsTab from "./components/LayoutsTab.svelte";
  import DiagnosticsTab from "./components/DiagnosticsTab.svelte";

  const TABS = [
    { id: "connect", label: "1. Connection" },
    { id: "config", label: "2. Lighting & Settings" },
    { id: "perkey", label: "3. Per-Key Colors" },
    { id: "layouts", label: "4. Layouts & Share" },
    { id: "diag", label: "5. Diagnostics" },
  ];

  const FINISH_STORAGE_KEY = "odyssey_kbd_finish";

  const webHidSupported = typeof navigator !== "undefined" && "hid" in navigator;
  const isLinux =
    typeof navigator !== "undefined" && navigator.userAgent.toLowerCase().includes("linux");

  let activeTab = $state("connect");
  let connected = $state(false);
  let productName = $state("");
  let busy = $state(false);
  let forceOpenUdev = $state(false);
  let statusMsg = $state("Click Connect Keyboard and select ODYSSEY in the browser prompt.");
  let statusKind = $state("info");
  let connBadgeState = $state("idle");

  let finish = $state(
    typeof localStorage !== "undefined" && localStorage.getItem(FINISH_STORAGE_KEY) === "black"
      ? "black"
      : "white"
  );

  let formState = $state({
    profile: 0,
    mode: 6,
    colorHex: "#FF7200",
    rainbow: false,
    brightness: 3,
    speed: 2,
    direction: 255,
    submode: 0,
    pollingRate: 1000,
    winLock: false,
    wasdSwap: false,
  });

  function makeInitialCustomRgb() {
    const buf = new Uint8Array(CUSTOM_RGB_BYTES);
    for (const k of KEYMAP) {
      const off = k.led * 3;
      buf[off] = 255;
      buf[off + 1] = 114;
      buf[off + 2] = 0;
    }
    return buf;
  }

  let customRgb = $state(makeInitialCustomRgb());
  let brushHex = $state("#FF7200");
  let userPresets = $state(loadUserPresets());
  let liveRamPreview = $state(false);
  let autoApply = $state(false);
  let flashWriteCount = $state(0);

  let initialSnapshots = $state({ 0: null, 1: null, 2: null });
  let savedSnapshots = $state({ 0: null, 1: null, 2: null });

  let key6Health = $state("—");
  let diagActiveProfile = $state("—");
  let diagCfgHex = $state("—");
  let diagInfoHex = $state("—");
  let packetLog = $state([]);

  // Guard flags to prevent reactive sync loops during hardware reads/resets
  const STATIC_PREVIEW_MODES = new Set([6, 19, 20, 0xfe]);
  let suppressSync = false;
  let lastStreamSignature = "";
  let lastAutoSignature = "";
  let ramTimer = 0;
  let ramKeepaliveTimer = 0;
  let ramLoopToken = 0;
  let ramStartMs = 0;
  let inHardwareDirectMode = false;
  let prefersReducedMotion = false;
  let autoTimer = 0;

  function stopRamLoop() {
    ramLoopToken += 1;
    clearTimeout(ramTimer);
    clearTimeout(ramKeepaliveTimer);
  }

  const hid = new OdysseyHID((dir, cmd, bytes) => {
    const ts = new Date().toLocaleTimeString();
    const line = `[${ts}] ${dir} cmd=0x${cmd.toString(16).padStart(2, "0")}: ${bytesToHex(bytes.slice(0, 42))}`;
    packetLog = [line, ...packetLog].slice(0, 25);
  });

  function setStatus(msg, kind = "info") {
    statusMsg = msg;
    statusKind = kind;
  }

  function handleChangeFinish(nextFinish) {
    finish = nextFinish;
    try {
      localStorage.setItem(FINISH_STORAGE_KEY, nextFinish);
    } catch {
      // ignore storage failure
    }
  }

  function buildTargetConfig(baseCfg, state) {
    const { config, warnings } = sanitizeConfig(
      baseCfg && baseCfg.length === 34 ? baseCfg : SAFE_DEFAULT_CONFIG,
      state.profile
    );
    let rgb = [255, 114, 0];
    try {
      rgb = hexToRgb(state.colorHex);
    } catch {
      // fallback
    }
    config[1] = Number(state.mode);
    config[2] = Math.min(5, Math.max(0, Number(state.brightness)));
    config[3] = 4 - Math.min(4, Math.max(0, Number(state.speed)));
    config[4] = Math.min(255, Math.max(0, Number(state.direction) || 0));
    config[5] = state.rainbow ? 1 : 0;
    config[6] = rgb[0];
    config[7] = rgb[1];
    config[8] = rgb[2];
    config[9] = Math.min(255, Math.max(0, Number(state.submode) || 0));
    config[19] = state.wasdSwap ? 1 : 0;
    config[21] = state.winLock ? 1 : 0;
    config[22] = POLLING_RATE_TO_CODE[state.pollingRate] ?? 3;
    return { config, warnings };
  }

  function configsEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  const currentSignature = $derived.by(() =>
    JSON.stringify([
      formState.profile,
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
    ])
  );

  const customSignature = $derived(bytesToHex(customRgb));

  const isDirty = $derived.by(() => {
    const saved = savedSnapshots[formState.profile];
    if (!saved) return false;
    const { config } = buildTargetConfig(saved, formState);
    return !configsEqual(config, saved);
  });

  const differsFromInitial = $derived.by(() => {
    const init = initialSnapshots[formState.profile];
    if (!init) return false;
    const { config } = buildTargetConfig(init, formState);
    return !configsEqual(config, init);
  });

  function applyConfigToUi(cfg, activeProfile, info) {
    suppressSync = true;
    try {
      formState.mode = cfg[1];
      formState.brightness = Math.min(5, Math.max(0, cfg[2]));
      formState.speed = cfg[3] <= 4 ? 4 - cfg[3] : 2;
      formState.direction = cfg[4];
      formState.rainbow = cfg[5] !== 0;
      formState.colorHex = rgbToHex(cfg[6], cfg[7], cfg[8]);
      formState.submode = cfg[9];
      formState.wasdSwap = cfg[19] === 1;
      formState.winLock = cfg[21] === 1;
      formState.pollingRate = POLLING_RATES[cfg[22]] || 1000;

      diagActiveProfile = String(activeProfile);
      diagCfgHex = bytesToHex(cfg);
      diagInfoHex = bytesToHex(info);

      const k6 = cfg[20];
      const pCode = cfg[22];
      if (k6 !== 0 && k6 !== 1) {
        key6Health = `INVALID (0x${k6.toString(16).padStart(2, "0")}) — Save or Reset will repair`;
        connBadgeState = "warn";
      } else if (!(pCode in POLLING_RATES)) {
        key6Health = `OK (${k6}), PollingRate invalid (0x${pCode.toString(16).padStart(2, "0")})`;
        connBadgeState = "warn";
      } else {
        key6Health = `OK (${k6}), Polling=${POLLING_RATES[pCode]} Hz`;
        connBadgeState = "connected";
      }
      lastAutoSignature = JSON.stringify([
        formState.profile,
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
      ]);
    } finally {
      queueMicrotask(() => {
        suppressSync = false;
      });
    }
  }

  async function loadProfile(profile, { recordInitial = false, recordSaved = true } = {}) {
    const { activeProfile, cfg, info } = await hid.readProfile(profile);
    if (recordInitial && !initialSnapshots[profile]) {
      initialSnapshots = { ...initialSnapshots, [profile]: new Uint8Array(cfg) };
    }
    if (recordSaved) {
      savedSnapshots = { ...savedSnapshots, [profile]: new Uint8Array(cfg) };
    }
    applyConfigToUi(cfg, activeProfile, info);
    return cfg;
  }

  async function commitConfigToFlash(profile, cfg, label) {
    await hid.writeConfig(profile, cfg);
    flashWriteCount += 1;
    await loadProfile(profile, { recordSaved: true });
    setStatus(label, "ok");
  }

  async function handleConnect() {
    busy = true;
    try {
      const dev = await hid.requestAndConnect();
      if (!dev) {
        setStatus("Device selection cancelled.", "info");
        return;
      }
      connected = true;
      productName = dev.productName || "ODYSSEY";
      liveRamPreview = false;
      const cfg = await loadProfile(formState.profile, { recordInitial: true, recordSaved: true });
      if (cfg[20] !== 0 && cfg[20] !== 1) {
        setStatus(
          `Connected (Profile ${formState.profile}). Warning: Key6Flag is 0x${cfg[20].toString(16).padStart(2, "0")} — Save or Reset will repair it.`,
          "warn"
        );
      } else {
        setStatus(`Connected to ${productName} (Profile ${formState.profile} loaded).`, "ok");
      }
      activeTab = "config";
    } catch (err) {
      connected = false;
      connBadgeState = "error";
      if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
        forceOpenUdev = true;
      }
      setStatus(`Failed to connect: ${err.message}`, "error");
    } finally {
      busy = false;
    }
  }

  async function handleDisconnect() {
    stopRamLoop();
    clearTimeout(autoTimer);
    busy = true;
    try {
      await hid.disconnect();
    } finally {
      connected = false;
      liveRamPreview = false;
      inHardwareDirectMode = false;
      productName = "";
      connBadgeState = "idle";
      setStatus("Disconnected.", "info");
      busy = false;
    }
  }

  async function handleRefresh() {
    busy = true;
    try {
      await loadProfile(formState.profile, { recordSaved: true });
      setStatus(`Reloaded Profile ${formState.profile} from keyboard.`, "ok");
    } catch (err) {
      setStatus(`Read failed: ${err.message}`, "error");
    } finally {
      busy = false;
    }
  }

  async function handleProfileChange(nextProfile) {
    stopRamLoop();
    clearTimeout(autoTimer);
    formState.profile = nextProfile;
    if (!hid.isConnected) return;
    busy = true;
    try {
      liveRamPreview = false;
      inHardwareDirectMode = false;
      const cfg = await loadProfile(nextProfile, { recordInitial: true, recordSaved: true });
      if (cfg[20] !== 0 && cfg[20] !== 1) {
        setStatus(
          `Loaded Profile ${nextProfile}. Note: Key6Flag is uninitialized (0x${cfg[20].toString(16)}); saving will repair it.`,
          "warn"
        );
      } else {
        setStatus(`Loaded Profile ${nextProfile}.`, "ok");
      }
    } catch (err) {
      setStatus(`Failed to read profile: ${err.message}`, "error");
    } finally {
      busy = false;
    }
  }

  async function handleApply() {
    if (!hid.isConnected) return;
    stopRamLoop();
    clearTimeout(autoTimer);
    busy = true;
    const profile = formState.profile;
    try {
      liveRamPreview = false;
      inHardwareDirectMode = false;
      const { cfg: fresh } = await hid.readProfile(profile);
      const { config, warnings } = buildTargetConfig(fresh, formState);
      const note = warnings.length ? ` (${warnings.join("; ")})` : "";
      await commitConfigToFlash(profile, config, `Saved changes to Profile ${profile}${note}.`);
    } catch (err) {
      setStatus(`Failed to write config: ${err.message}`, "error");
    } finally {
      busy = false;
    }
  }

  async function handleRevertSaved() {
    stopRamLoop();
    clearTimeout(autoTimer);
    const profile = formState.profile;
    const saved = savedSnapshots[profile];
    if (!saved) return;
    if (!hid.isConnected) {
      liveRamPreview = false;
      inHardwareDirectMode = false;
      applyConfigToUi(saved, profile, new Uint8Array());
      return;
    }
    busy = true;
    try {
      const wasRam = liveRamPreview || inHardwareDirectMode;
      liveRamPreview = false;
      inHardwareDirectMode = false;
      const { config, warnings } = sanitizeConfig(saved, profile);
      if (wasRam) {
        await hid.writeConfig(profile, config);
        flashWriteCount += 1;
      }
      applyConfigToUi(config, profile, new Uint8Array());
      const note = warnings.length ? ` (${warnings.join("; ")})` : "";
      setStatus(`Reverted Profile ${profile} to last saved state${note}.`, "ok");
    } catch (err) {
      setStatus(`Revert failed: ${err.message}`, "error");
    } finally {
      busy = false;
    }
  }

  async function handleRevertInitial() {
    stopRamLoop();
    clearTimeout(autoTimer);
    const profile = formState.profile;
    const init = initialSnapshots[profile];
    if (!init || !hid.isConnected) return;
    busy = true;
    try {
      liveRamPreview = false;
      inHardwareDirectMode = false;
      const { config, warnings } = sanitizeConfig(init, profile);
      const note = warnings.length ? ` (${warnings.join("; ")})` : "";
      await commitConfigToFlash(
        profile,
        config,
        `Restored Profile ${profile} to initial session state${note}.`
      );
    } catch (err) {
      setStatus(`Revert to initial failed: ${err.message}`, "error");
    } finally {
      busy = false;
    }
  }

  async function handleReset() {
    if (!hid.isConnected) return;
    stopRamLoop();
    clearTimeout(autoTimer);
    busy = true;
    const profile = formState.profile;
    try {
      liveRamPreview = false;
      inHardwareDirectMode = false;
      const cfg = new Uint8Array(SAFE_DEFAULT_CONFIG);
      cfg[0] = profile;
      await commitConfigToFlash(
        profile,
        cfg,
        `Reset Profile ${profile} to safe defaults (Normal, #FFFFFF, Brightness 3, Key6Flag=1, 1000 Hz).`
      );
    } catch (err) {
      setStatus(`Reset failed: ${err.message}`, "error");
    } finally {
      busy = false;
    }
  }

  async function handleUnlock() {
    if (!hid.isConnected) return;
    busy = true;
    try {
      const rx = await hid.unlock();
      setStatus(
        `Sent END (0x02) unlock command: status=0x${rx[6].toString(16).padStart(2, "0")}.`,
        "ok"
      );
    } catch (err) {
      setStatus(`Unlock failed: ${err.message}`, "error");
    } finally {
      busy = false;
    }
  }

  async function handleSaveCustom() {
    if (!hid.isConnected) return;
    stopRamLoop();
    clearTimeout(autoTimer);
    busy = true;
    const profile = formState.profile;
    try {
      liveRamPreview = false;
      inHardwareDirectMode = false;
      await hid.writeCustomRgb(profile, customRgb);
      flashWriteCount += 1;
      const { cfg: fresh } = await hid.readProfile(profile);
      const { config, warnings } = sanitizeConfig(fresh, profile);
      config[1] = 19;
      config[25] = profile;
      flashWriteCount += 1;
      await hid.writeConfig(profile, config);
      await loadProfile(profile, { recordSaved: true });
      const note = warnings.length ? ` (${warnings.join("; ")})` : "";
      setStatus(`Saved per-key Custom RGB table to Profile ${profile} flash${note}.`, "ok");
    } catch (err) {
      setStatus(`Failed to save custom RGB: ${err.message}`, "error");
    } finally {
      busy = false;
    }
  }

  function handleLoadLayout(layout) {
    if (!layout) return;
    const s = layout.settings || {};
    formState.mode = Number(s.mode ?? formState.mode);
    if (s.colorHex) formState.colorHex = s.colorHex;
    if (s.rainbow !== undefined) formState.rainbow = Boolean(s.rainbow);
    if (s.brightness !== undefined) formState.brightness = Number(s.brightness);
    if (s.speed !== undefined) formState.speed = Number(s.speed);
    if (s.direction !== undefined) formState.direction = Number(s.direction);
    if (s.submode !== undefined) formState.submode = Number(s.submode);
    if (s.pollingRate !== undefined) formState.pollingRate = Number(s.pollingRate);
    if (s.winLock !== undefined) formState.winLock = Boolean(s.winLock);
    if (s.wasdSwap !== undefined) formState.wasdSwap = Boolean(s.wasdSwap);
    if (layout.customRgb) {
      customRgb = new Uint8Array(layout.customRgb);
    }
    setStatus(
      `Loaded layout "${layout.name}".` +
        (liveRamPreview ? " Live Preview updated." : " Enable Live Preview or save to flash."),
      "ok"
    );
  }

  function handleSaveUserLayout({ name, description }) {
    const cleanName = name.trim();
    const existingIdx = userPresets.findIndex(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase()
    );
    const entry = {
      id: existingIdx >= 0 ? userPresets[existingIdx].id : `user-${Date.now()}`,
      name: cleanName,
      description: description || "",
      updatedAt: new Date().toISOString(),
      builtin: false,
      settings: {
        mode: formState.mode,
        colorHex: formState.colorHex,
        rainbow: formState.rainbow,
        brightness: formState.brightness,
        speed: formState.speed,
        direction: formState.direction,
        submode: formState.submode,
        pollingRate: formState.pollingRate,
        winLock: formState.winLock,
        wasdSwap: formState.wasdSwap,
      },
      customRgb: new Uint8Array(customRgb),
    };
    const next = [...userPresets];
    if (existingIdx >= 0) {
      next[existingIdx] = entry;
    } else {
      next.unshift(entry);
    }
    userPresets = next;
    saveUserPresets(next);
    setStatus(`Saved layout "${cleanName}" to browser library.`, "ok");
  }

  function handleDeleteUserLayout(id) {
    const target = userPresets.find((p) => p.id === id);
    const next = userPresets.filter((p) => p.id !== id);
    userPresets = next;
    saveUserPresets(next);
    setStatus(`Deleted saved layout${target ? ` "${target.name}"` : ""}.`, "info");
  }

  async function handleApplyLayoutToFlash() {
    if (Number(formState.mode) === 19) {
      await handleSaveCustom();
    } else {
      await handleApply();
    }
  }

  function handleUpdateCustomRgb(next) {
    customRgb = next;
  }

  function getPreviewState() {
    return activeTab === "perkey" ? { ...formState, mode: 19 } : formState;
  }

  function getRamTickMs() {
    const mode = Number(getPreviewState().mode);
    if (!prefersReducedMotion && !STATIC_PREVIEW_MODES.has(mode)) {
      return 100;
    }
    return 350;
  }

  async function streamFrameToRam(tSec = 0) {
    if (!hid.isConnected) return;
    const frame = buildPreviewFrame(KEYMAP, getPreviewState(), customRgb, tSec);
    await hid.writeDirectRgb(frame);
  }

  function scheduleNextRamTick(token, delayMs) {
    clearTimeout(ramKeepaliveTimer);
    ramKeepaliveTimer = setTimeout(async () => {
      if (token !== ramLoopToken || !liveRamPreview || !hid.isConnected) return;
      if (!busy) {
        try {
          const tSec = (performance.now() - ramStartMs) / 1000;
          await streamFrameToRam(tSec);
        } catch (err) {
          if (token === ramLoopToken && liveRamPreview) {
            setStatus(`RAM stream error: ${err.message}`, "error");
          }
        }
      }
      if (token === ramLoopToken && liveRamPreview && hid.isConnected) {
        scheduleNextRamTick(token, getRamTickMs());
      }
    }, delayMs);
  }

  function startRamLoop() {
    stopRamLoop();
    const myToken = ramLoopToken;
    ramStartMs = performance.now();
    scheduleNextRamTick(myToken, getRamTickMs());
  }

  async function handleToggleLiveRam(enabled) {
    if (!hid.isConnected) {
      stopRamLoop();
      liveRamPreview = false;
      inHardwareDirectMode = false;
      return;
    }
    const profile = formState.profile;
    if (enabled) {
      clearTimeout(autoTimer);
      stopRamLoop();
      liveRamPreview = true;
      autoApply = false;
      busy = true;
      try {
        const { cfg: fresh } = await hid.readProfile(profile);
        const { config, warnings } = sanitizeConfig(fresh, profile);
        const savedMode = savedSnapshots[profile]?.[1];
        const prevMode =
          config[1] !== 0xfe
            ? config[1]
            : savedMode !== undefined && savedMode !== 0xfe
              ? savedMode
              : 6;
        config[27] = prevMode;
        config[1] = 0xfe;
        if (warnings.length || fresh[1] !== 0xfe || fresh[27] !== prevMode) {
          await hid.writeConfig(profile, config);
          flashWriteCount += 1;
        }
        inHardwareDirectMode = true;
        await streamFrameToRam(0);
        lastStreamSignature = `${currentSignature}|${customSignature}`;
        setStatus(
          "Live Preview (RAM) active — streaming continuously with zero flash wear.",
          "ok"
        );
      } catch (err) {
        stopRamLoop();
        liveRamPreview = false;
        inHardwareDirectMode = false;
        setStatus(`Could not start Live Preview (RAM): ${err.message}`, "error");
      } finally {
        busy = false;
      }
      if (liveRamPreview && hid.isConnected) {
        startRamLoop();
      }
    } else {
      stopRamLoop();
      liveRamPreview = false;
      if (!inHardwareDirectMode) return;
      const saved = savedSnapshots[profile];
      if (!saved) {
        inHardwareDirectMode = false;
        return;
      }
      busy = true;
      try {
        const { config } = sanitizeConfig(saved, profile);
        await hid.writeConfig(profile, config);
        flashWriteCount += 1;
        inHardwareDirectMode = false;
        setStatus(
          `Live Preview stopped; keyboard restored to saved Profile ${profile}.` +
            (isDirty ? " Click Save to Keyboard to keep your edits." : ""),
          "ok"
        );
      } catch (err) {
        setStatus(`Could not restore hardware profile: ${err.message}`, "error");
      } finally {
        busy = false;
      }
    }
  }

  // Immediate throttled RAM stream on UI/tab change while liveRamPreview is enabled
  $effect(() => {
    const sig = `${activeTab}|${currentSignature}|${customSignature}`;
    if (suppressSync || !liveRamPreview || !connected || busy) return;
    if (sig === lastStreamSignature) return;
    clearTimeout(ramTimer);
    const tokenAtSchedule = ramLoopToken;
    ramTimer = setTimeout(async () => {
      if (tokenAtSchedule !== ramLoopToken || !liveRamPreview || !hid.isConnected || busy) return;
      lastStreamSignature = sig;
      try {
        const tSec = (performance.now() - ramStartMs) / 1000;
        await streamFrameToRam(tSec);
        if (tokenAtSchedule === ramLoopToken && liveRamPreview && hid.isConnected) {
          scheduleNextRamTick(tokenAtSchedule, getRamTickMs());
        }
      } catch (err) {
        setStatus(`RAM stream error: ${err.message}`, "error");
      }
    }, 35);
  });

  // Optional debounced auto-apply for preset modes
  $effect(() => {
    const sig = currentSignature;
    if (suppressSync || !autoApply || liveRamPreview || !connected || busy || !isDirty) return;
    if (sig === lastAutoSignature) return;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(async () => {
      if (!autoApply || liveRamPreview || !hid.isConnected || busy) return;
      lastAutoSignature = sig;
      await handleApply();
    }, 650);
  });

  function handleTabKeydown(e, idx) {
    let next = idx;
    if (e.key === "ArrowRight") next = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    activeTab = TABS[next].id;
    document.getElementById(`tab-${TABS[next].id}`)?.focus();
  }

  onMount(() => {
    prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    if (!webHidSupported) {
      setStatus("WebHID is unavailable in this browser.", "error");
      return;
    }

    const onDisconnect = (event) => {
      if (hid.device && event.device === hid.device) {
        stopRamLoop();
        clearTimeout(autoTimer);
        hid.device = null;
        connected = false;
        liveRamPreview = false;
        inHardwareDirectMode = false;
        productName = "";
        connBadgeState = "idle";
        setStatus("Keyboard disconnected.", "warn");
      }
    };
    navigator.hid.addEventListener("disconnect", onDisconnect);

    hid.findAuthorized().then(async (match) => {
      if (!match) return;
      try {
        await hid.attach(match);
        connected = true;
        productName = match.productName || "ODYSSEY";
        await loadProfile(formState.profile, { recordInitial: true, recordSaved: true });
        setStatus(`Connected to ${productName} (Profile ${formState.profile} loaded).`, "ok");
      } catch {
        // user can click Connect
      }
    });

    return () => {
      stopRamLoop();
      clearTimeout(autoTimer);
      navigator.hid.removeEventListener("disconnect", onDisconnect);
    };
  });
</script>

<main class="container">
  <header class="app-header">
    <div>
      <h1>Yenkee Odyssey</h1>
      <p class="subtitle">
        Local WebHID configurator · <code>320f:5055</code> · No telemetry, no install
      </p>
    </div>
    <span class="badge" data-state={connBadgeState}>
      {connected ? `Connected · ${productName}` : "Disconnected"}
    </span>
  </header>

  <div class="status-banner" data-kind={statusKind} role="status" aria-live="polite">
    {statusMsg}
  </div>

  <div role="tablist" aria-label="Configurator sections">
    {#each TABS as tab, idx (tab.id)}
      <button
        type="button"
        role="tab"
        id={`tab-${tab.id}`}
        aria-selected={activeTab === tab.id}
        tabindex={activeTab === tab.id ? 0 : -1}
        onclick={() => { activeTab = tab.id; }}
        onkeydown={(e) => handleTabKeydown(e, idx)}
      >
        {tab.label}
      </button>
    {/each}
  </div>

  <div
    role="tabpanel"
    id="panel-connect"
    aria-labelledby="tab-connect"
    hidden={activeTab !== "connect"}
    tabindex={activeTab === "connect" ? 0 : undefined}
  >
    <ConnectTab
      {webHidSupported}
      {connected}
      {productName}
      {busy}
      {isLinux}
      {forceOpenUdev}
      onConnect={handleConnect}
      onDisconnect={handleDisconnect}
      onRefresh={handleRefresh}
      onReset={handleReset}
      onUnlock={handleUnlock}
      onGoToConfig={() => { activeTab = "config"; }}
      onStatus={setStatus}
    />
  </div>

  <div
    role="tabpanel"
    id="panel-config"
    aria-labelledby="tab-config"
    hidden={activeTab !== "config"}
    tabindex={activeTab === "config" ? 0 : undefined}
  >
    <ConfigTab
      {connected}
      {busy}
      {finish}
      bind:formState
      bind:customRgb
      bind:liveRamPreview
      bind:autoApply
      {isDirty}
      {differsFromInitial}
      {flashWriteCount}
      onChangeFinish={handleChangeFinish}
      onToggleLiveRam={handleToggleLiveRam}
      onProfileChange={handleProfileChange}
      onApply={handleApply}
      onRevertSaved={handleRevertSaved}
      onRevertInitial={handleRevertInitial}
      onReset={handleReset}
      onOpenPerKey={() => { activeTab = "perkey"; }}
    />
  </div>

  <div
    role="tabpanel"
    id="panel-perkey"
    aria-labelledby="tab-perkey"
    hidden={activeTab !== "perkey"}
    tabindex={activeTab === "perkey" ? 0 : undefined}
  >
    <PerKeyTab
      {connected}
      {busy}
      {finish}
      bind:formState
      bind:customRgb
      bind:brushHex
      {liveRamPreview}
      {flashWriteCount}
      onChangeFinish={handleChangeFinish}
      onUpdateCustomRgb={handleUpdateCustomRgb}
      onToggleLiveRam={handleToggleLiveRam}
      onSaveCustom={handleSaveCustom}
    />
  </div>

  <div
    role="tabpanel"
    id="panel-layouts"
    aria-labelledby="tab-layouts"
    hidden={activeTab !== "layouts"}
    tabindex={activeTab === "layouts" ? 0 : undefined}
  >
    <LayoutsTab
      {connected}
      {busy}
      {finish}
      {formState}
      {customRgb}
      {liveRamPreview}
      {flashWriteCount}
      {userPresets}
      onChangeFinish={handleChangeFinish}
      onToggleLiveRam={handleToggleLiveRam}
      onLoadLayout={handleLoadLayout}
      onSaveUserLayout={handleSaveUserLayout}
      onDeleteUserLayout={handleDeleteUserLayout}
      onApplyToFlash={handleApplyLayoutToFlash}
      onStatus={setStatus}
    />
  </div>

  <div
    role="tabpanel"
    id="panel-diag"
    aria-labelledby="tab-diag"
    hidden={activeTab !== "diag"}
    tabindex={activeTab === "diag" ? 0 : undefined}
  >
    <DiagnosticsTab
      {key6Health}
      activeProfile={diagActiveProfile}
      {flashWriteCount}
      cfgHex={diagCfgHex}
      infoHex={diagInfoHex}
      {packetLog}
    />
  </div>
</main>

<style>
  .app-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
    margin-block-end: 0.55rem;
  }

  h1 {
    margin: 0 0 0.1rem;
    font-size: 1.3rem;
    line-height: 1.2;
  }

  .subtitle {
    margin: 0;
    font-size: 0.84rem;
    color: var(--text-muted);
  }
</style>
