<script>
  let {
    id,
    label,
    checked = false,
    disabled = false,
    onchange,
  } = $props();
</script>

<label class="switch-row" for={id}>
  <input
    {id}
    type="checkbox"
    role="switch"
    class="switch-input"
    {checked}
    {disabled}
    onchange={(e) => onchange?.(e.currentTarget.checked)}
  />
  <span>{label}</span>
</label>
