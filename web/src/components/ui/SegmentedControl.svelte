<script>
  let {
    name,
    ariaLabel,
    options = [],
    value,
    onchange,
  } = $props();
</script>

<div class="segmented" role="radiogroup" aria-label={ariaLabel}>
  {#each options as opt (opt.value)}
    <label class="seg-option">
      <input
        type="radio"
        {name}
        value={opt.value}
        checked={value === opt.value}
        onchange={() => onchange?.(opt.value)}
      />
      {opt.label}
    </label>
  {/each}
</div>
