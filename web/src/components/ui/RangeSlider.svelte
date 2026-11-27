<script>
  let {
    id,
    name = undefined,
    label,
    min = 0,
    max = 5,
    step = 1,
    value = $bindable(),
  } = $props();
</script>

<div class="field">
  <div class="field-header">
    <label for={id}>{label}</label>
    <output for={id}>{value} / {max}</output>
  </div>
  <input
    {id}
    {name}
    type="range"
    {min}
    {max}
    {step}
    bind:value
  />
</div>
