<script>
  import { onMount } from "svelte";
  import { KEYMAP, KNOB } from "../lib/keymap.js";
  import { computeKeyLed } from "../lib/preview.js";
  import { hexToRgb } from "../lib/protocol.js";
  import SegmentedControl from "./ui/SegmentedControl.svelte";

  const svgUid = $props.id();

  let {
    mode,
    colorHex,
    rainbow,
    brightness,
    speed,
    direction,
    winLock = false,
    finish = "white",
    customRgb,
    liveRamPreview = false,
    interactive = false,
    brushHex = "#FF7200",
    paintTool = "paint",
    onChangeFinish,
    onUpdateCustomRgb,
    onOpenPerKey = null,
  } = $props();

  const UNIT = 52;
  const PAD_X = 24;
  const PAD_TOP = 34;
  const GAP = 7;

  // Tapered mechanical keycap dish insets (narrower top dish, taller front slope)
  const INSET_X = 6.5;
  const INSET_TOP = 4.5;
  const INSET_BOTTOM = 10;

  const KEY_BY_LED = new Map(KEYMAP.map((k) => [k.led, k]));

  let tSec = $state(0);
  let painting = $state(false);
  let lastPaintedLed = null;
  let hoveredKey = $state(null);

  const isStaticMode = $derived(
    Number(mode) === 6 || Number(mode) === 19 || Number(mode) === 20 || Number(mode) === 0xfe
  );
  const isWhite = $derived(finish !== "black");

  onMount(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    let rafId = 0;
    const start = performance.now();

    function tick(now) {
      if (!isStaticMode && !reduced) {
        tSec = (now - start) / 1000;
      }
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);

    const stopPaint = () => {
      painting = false;
      lastPaintedLed = null;
    };
    window.addEventListener("pointerup", stopPaint);
    window.addEventListener("pointercancel", stopPaint);
    window.addEventListener("blur", stopPaint);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointerup", stopPaint);
      window.removeEventListener("pointercancel", stopPaint);
      window.removeEventListener("blur", stopPaint);
    };
  });

  function getBrushRgb(shiftKey = false) {
    if (paintTool === "off" || shiftKey) return [0, 0, 0];
    try {
      return hexToRgb(brushHex);
    } catch {
      return [255, 114, 0];
    }
  }

  function paintLeds(leds, rgb) {
    if (!onUpdateCustomRgb) return;
    const next = new Uint8Array(customRgb);
    for (const led of leds) {
      const off = led * 3;
      if (off + 2 < next.length) {
        next[off] = rgb[0];
        next[off + 1] = rgb[1];
        next[off + 2] = rgb[2];
      }
    }
    onUpdateCustomRgb(next);
  }

  function handleKeyPointerDown(event, key) {
    if (!interactive) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    painting = true;
    lastPaintedLed = key.led;
    paintLeds([key.led], getBrushRgb(event.shiftKey));
  }

  function handleKeyPointerEnter(event, key) {
    hoveredKey = key;
    if (interactive && painting && lastPaintedLed !== key.led) {
      lastPaintedLed = key.led;
      paintLeds([key.led], getBrushRgb(event.shiftKey));
    }
  }

  function handleSvgPointerMove(event) {
    if (!interactive || !painting) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.("[data-led]");
    if (!target) return;
    const led = Number(target.getAttribute("data-led"));
    if (!Number.isInteger(led)) return;
    const key = KEY_BY_LED.get(led);
    if (key) {
      hoveredKey = key;
    }
    if (led !== lastPaintedLed) {
      lastPaintedLed = led;
      paintLeds([led], getBrushRgb(event.shiftKey));
    }
  }

  function handleKeyDown(event, key) {
    if (!interactive) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      paintLeds([key.led], getBrushRgb(event.shiftKey));
    }
  }

  function keyLed(key) {
    return computeKeyLed(
      key,
      { mode, colorHex, rainbow, brightness, speed, direction },
      customRgb,
      tSec
    );
  }
</script>

<div class="kbd-card">
  <div class="kbd-topbar">
    <div class="kbd-meta">
      <span class="kbd-title">{interactive ? "Per-Key Painter" : "75% Layout Preview"}</span>
      {#if liveRamPreview}
        <span class="ram-pill">Live RAM active</span>
      {/if}
    </div>

    <div class="kbd-controls">
      {#if !interactive && onOpenPerKey}
        <button type="button" class="link-btn" onclick={onOpenPerKey}>
          Per-Key Editor →
        </button>
      {/if}
      <SegmentedControl
        name={interactive ? "kbd_finish_perkey" : "kbd_finish"}
        ariaLabel="Keyboard shell finish"
        options={[
          { value: "white", label: "White" },
          { value: "black", label: "Black" },
        ]}
        value={isWhite ? "white" : "black"}
        onchange={(v) => onChangeFinish?.(v)}
      />
    </div>
  </div>

  <div class="kbd-hint-bar" aria-live="polite">
    {#if hoveredKey}
      <code>{hoveredKey.label}</code> · LED #{hoveredKey.led}
    {:else if interactive}
      Click or drag keys to {paintTool === "off" ? "turn off" : "paint"} (Shift turns off)
    {:else}
      Hover any key for LED index
    {/if}
  </div>

  <svg
    class="kbd-svg"
    viewBox="0 0 900 385"
    role="group"
    aria-label="Yenkee Odyssey 75% keyboard RGB visualizer"
    onpointermove={interactive ? handleSvgPointerMove : undefined}
  >
    <defs>
      <filter id={`${svgUid}-led-glow`} x="-25%" y="-25%" width="150%" height="150%">
        <feGaussianBlur stdDeviation="5.2" />
      </filter>

      <linearGradient id={`${svgUid}-chassis-white`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#f2f4f8" />
        <stop offset="100%" stop-color="#dfe4ec" />
      </linearGradient>

      <linearGradient id={`${svgUid}-chassis-black`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#252a34" />
        <stop offset="100%" stop-color="#15181f" />
      </linearGradient>

      <linearGradient id={`${svgUid}-skirt-white`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#e7ebf2" />
        <stop offset="100%" stop-color="#cbd3df" />
      </linearGradient>

      <linearGradient id={`${svgUid}-skirt-black`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#2a303c" />
        <stop offset="100%" stop-color="#13161d" />
      </linearGradient>

      <linearGradient id={`${svgUid}-keycap-white`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff" />
        <stop offset="100%" stop-color="#eef2f7" />
      </linearGradient>

      <linearGradient id={`${svgUid}-keycap-black`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#303643" />
        <stop offset="100%" stop-color="#1f232c" />
      </linearGradient>
    </defs>

    <!-- Chassis & Switch Plate -->
    <rect
      x="6"
      y="6"
      width="888"
      height="373"
      rx="16"
      fill={`url(#${svgUid}-${isWhite ? "chassis-white" : "chassis-black"})`}
      stroke={isWhite ? "#c4cbd6" : "#3a4250"}
      stroke-width="1.5"
    />
    <rect
      x="16"
      y="26"
      width="868"
      height="343"
      rx="11"
      fill={isWhite ? "#cfd6e0" : "#0b0d11"}
      stroke={isWhite ? "#b8c1ce" : "#222732"}
      stroke-width="1"
    />

    <!-- Status LED indicators (CAPS, WIN, 2.4G, BT) -->
    <g aria-hidden="true" class="status-dots">
      {#each [
        { x: 700, label: "CAPS", active: false, color: "#7ee787" },
        { x: 742, label: "WIN", active: winLock, color: "#ff8c29" },
        { x: 784, label: "2.4G", active: false, color: "#58a6ff" },
        { x: 826, label: "BT", active: false, color: "#58a6ff" },
      ] as dot}
        <circle
          cx={dot.x}
          cy="16"
          r="2.6"
          fill={dot.active ? dot.color : (isWhite ? "#9ca6b5" : "#444c5c")}
        />
        <text
          x={dot.x + 6}
          y="16.5"
          dominant-baseline="middle"
          fill={isWhite ? "#5a6475" : "#7c8596"}
          class="dot-label"
        >
          {dot.label}
        </text>
      {/each}
    </g>

    <!-- Under-key SMD LED Glow Layer (bleeds cleanly through key channels) -->
    <g filter={`url(#${svgUid}-led-glow)`} pointer-events="none">
      {#each KEYMAP as key (key.led)}
        {@const led = keyLed(key)}
        {@const px = PAD_X + key.x * UNIT + GAP / 2}
        {@const py = PAD_TOP + key.y * UNIT + GAP / 2}
        {@const pw = key.w * UNIT - GAP}
        {@const ph = key.h * UNIT - GAP}
        {#if led.intensity > 0}
          <rect
            x={px - 3.5}
            y={py - 3.5}
            width={pw + 7}
            height={ph + 7}
            rx="8.5"
            fill={`rgb(${led.r}, ${led.g}, ${led.b})`}
            opacity={led.intensity * (isWhite ? 0.94 : 0.9)}
          />
        {/if}
      {/each}
    </g>

    {#snippet keycapVisual(key, led, px, py, pw, ph, dishX, dishY, dishW, dishH, rgbCss, bevelStroke, isHovered)}
      <!-- Full-cell hit target (covers key + half-gap margin with no dead zones) -->
      <rect
        x={px - GAP / 2}
        y={py - GAP / 2}
        width={key.w * UNIT}
        height={key.h * UNIT}
        fill="transparent"
        pointer-events="all"
      />

      <!-- Wide molded outer skirt -->
      <rect
        x={px}
        y={py}
        width={pw}
        height={ph}
        rx="6.5"
        fill={`url(#${svgUid}-${isWhite ? "skirt-white" : "skirt-black"})`}
        stroke={isHovered ? "var(--focus)" : (led.intensity > 0 ? rgbCss : (isWhite ? "#b7c0ce" : "#2f3542"))}
        stroke-opacity={isHovered ? 1 : (led.intensity > 0 ? 0.48 + 0.45 * led.intensity : 1)}
        stroke-width={isHovered ? 2 : 1}
        pointer-events="none"
      />

      <!-- Taper bevel lines from wide base to narrower top dish -->
      <line x1={px + 3} y1={py + 3} x2={dishX + 2} y2={dishY + 2} stroke={bevelStroke} stroke-width="0.9" pointer-events="none" />
      <line x1={px + pw - 3} y1={py + 3} x2={dishX + dishW - 2} y2={dishY + 2} stroke={bevelStroke} stroke-width="0.9" pointer-events="none" />
      <line x1={px + 3} y1={py + ph - 3} x2={dishX + 2} y2={dishY + dishH - 2} stroke={bevelStroke} stroke-width="0.9" pointer-events="none" />
      <line x1={px + pw - 3} y1={py + ph - 3} x2={dishX + dishW - 2} y2={dishY + dishH - 2} stroke={bevelStroke} stroke-width="0.9" pointer-events="none" />

      <!-- Narrower sculpted top dish -->
      <rect
        x={dishX}
        y={dishY}
        width={dishW}
        height={dishH}
        rx="4.5"
        fill={`url(#${svgUid}-${isWhite ? "keycap-white" : "keycap-black"})`}
        stroke={isWhite ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.08)"}
        stroke-width="0.8"
        pointer-events="none"
      />

      <!-- Subtle translucent LED sheen on white top dish -->
      {#if isWhite && led.intensity > 0}
        <rect
          x={dishX}
          y={dishY}
          width={dishW}
          height={dishH}
          rx="4.5"
          fill={rgbCss}
          opacity={led.intensity * 0.14}
          pointer-events="none"
        />
      {/if}

      <text
        x={dishX + dishW / 2}
        y={dishY + dishH / 2 + 0.5}
        text-anchor="middle"
        dominant-baseline="middle"
        fill={isWhite
          ? "#1e2430"
          : (led.intensity > 0 ? rgbCss : "#7b8494")}
        opacity={!isWhite && led.intensity > 0 ? 0.52 + 0.48 * led.intensity : 1}
        style={`font-size:${key.w === 1 && key.label.length >= 3 ? "8.6px" : "10px"}`}
        class="key-label"
        pointer-events="none"
      >
        {key.label}
      </text>
    {/snippet}

    <!-- Sculpted Tapered Mechanical Keycaps -->
    {#each KEYMAP as key (key.led)}
      {@const led = keyLed(key)}
      {@const px = PAD_X + key.x * UNIT + GAP / 2}
      {@const py = PAD_TOP + key.y * UNIT + GAP / 2}
      {@const pw = key.w * UNIT - GAP}
      {@const ph = key.h * UNIT - GAP}
      {@const dishX = px + INSET_X}
      {@const dishY = py + INSET_TOP}
      {@const dishW = pw - INSET_X * 2}
      {@const dishH = ph - INSET_TOP - INSET_BOTTOM}
      {@const rgbCss = `rgb(${led.r}, ${led.g}, ${led.b})`}
      {@const bevelStroke = isWhite ? "rgba(100,116,139,0.22)" : "rgba(255,255,255,0.09)"}
      {@const isHovered = interactive && hoveredKey?.led === key.led}
      {#if interactive}
        <g
          class="key-group interactive"
          data-led={key.led}
          role="button"
          tabindex="0"
          aria-label={`${key.label} (LED ${key.led})`}
          onpointerdown={(e) => handleKeyPointerDown(e, key)}
          onpointerenter={(e) => handleKeyPointerEnter(e, key)}
          onpointerleave={() => { hoveredKey = null; }}
          onkeydown={(e) => handleKeyDown(e, key)}
        >
          {@render keycapVisual(key, led, px, py, pw, ph, dishX, dishY, dishW, dishH, rgbCss, bevelStroke, isHovered)}
        </g>
      {:else}
        <g
          class="key-group"
          role="presentation"
          onpointerenter={(e) => handleKeyPointerEnter(e, key)}
          onpointerleave={() => { hoveredKey = null; }}
        >
          {@render keycapVisual(key, led, px, py, pw, ph, dishX, dishY, dishW, dishH, rgbCss, bevelStroke, false)}
        </g>
      {/if}
    {/each}

    <!-- Rotary Volume Knob (LED 14 = press) -->
    <g pointer-events="none">
      <circle
        cx={PAD_X + KNOB.cx * UNIT}
        cy={PAD_TOP + KNOB.cy * UNIT}
        r={KNOB.r * UNIT}
        fill={isWhite ? "#d6dce5" : "#242934"}
        stroke={isWhite ? "#9ea8b8" : "#495264"}
        stroke-width="1.5"
      />
      <circle
        cx={PAD_X + KNOB.cx * UNIT}
        cy={PAD_TOP + KNOB.cy * UNIT}
        r={KNOB.r * UNIT - 6}
        fill={isWhite ? "#eef1f6" : "#171a21"}
        stroke={isWhite ? "#bac3d1" : "#343b49"}
        stroke-width="1"
      />
      <text
        x={PAD_X + KNOB.cx * UNIT}
        y={PAD_TOP + KNOB.cy * UNIT + 0.5}
        text-anchor="middle"
        dominant-baseline="middle"
        fill={isWhite ? "#475569" : "#98a2b3"}
        class="knob-label"
      >
        {KNOB.label}
      </text>
    </g>
  </svg>
</div>

<style>
  .kbd-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.75rem 0.9rem;
  }

  .kbd-topbar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
    margin-block-end: 0.25rem;
  }

  .kbd-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
  }

  .kbd-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
  }

  .kbd-title {
    font-weight: 600;
    font-size: 0.92rem;
  }

  .kbd-hint-bar {
    min-height: 1.45rem;
    line-height: 1.45rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 0.82rem;
    color: var(--text-muted);
    margin-block-end: 0.45rem;
  }

  .ram-pill {
    padding: 0.1rem 0.48rem;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 600;
    background: var(--ok-bg);
    border: 1px solid var(--ok-border);
    color: var(--ok-text);
  }

  .link-btn {
    min-height: 34px;
    padding: 0.25rem 0.6rem;
    font-size: 0.82rem;
    background: transparent;
    border-color: var(--border);
    color: var(--text-muted);
  }

  .link-btn:hover:not(:disabled) {
    color: var(--text);
    background: var(--surface-alt);
  }

  .kbd-svg {
    width: 100%;
    height: auto;
    display: block;
    touch-action: none;
    user-select: none;
  }

  .dot-label {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 7.5px;
    font-weight: 600;
    user-select: none;
  }

  .key-group.interactive {
    cursor: pointer;
  }

  .key-group.interactive:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }

  .key-label {
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
    font-weight: 600;
    user-select: none;
  }

  .knob-label {
    font-size: 9.5px;
    font-weight: 600;
    user-select: none;
  }
</style>
