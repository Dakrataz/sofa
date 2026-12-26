<script lang="ts">
  import { texts } from '../../shared/texts.ts'

  let { light, onlight }: { light: boolean; onlight: (on: boolean) => void } = $props()
  const t = texts.settings
</script>

<button type="button" class="gear" popovertarget="settings" aria-label={t.label}>
  <svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26">
    <g stroke="currentColor" fill="none">
      <circle cx="12" cy="12" r="5.6" stroke-width="3.6" />
      <path
        d="M12 1.5 V4.5 M12 19.5 V22.5 M1.5 12 H4.5 M19.5 12 H22.5 M4.6 4.6 L6.7 6.7 M17.3 17.3 L19.4 19.4 M19.4 4.6 L17.3 6.7 M6.7 17.3 L4.6 19.4"
        stroke-width="3.8"
        stroke-linecap="round"
      />
    </g>
  </svg>
</button>

<div id="settings" popover aria-label={t.label}>
  <label>
    <span class="words">
      <span class="what">{t.light}</span>
      <span id="light-hint" class="hint">{t.lightHint}</span>
    </span>
    <input
      type="checkbox"
      role="switch"
      aria-label={t.light}
      aria-describedby="light-hint"
      checked={light}
      onchange={(e) => onlight(e.currentTarget.checked)}
    />
  </label>
</div>

<style>
  .gear {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: #fff;
    color: var(--plum);
    anchor-name: --gear;
  }
  [popover] {
    position-anchor: --gear;
    inset: auto;
    top: calc(anchor(bottom) + 12px);
    right: anchor(right);
    margin: 0;
    white-space: normal;
    width: min(360px, calc(100vw - 32px));
    padding: 0;
    border: 4px solid var(--frame);
    border-radius: 22px;
    background: #fff;
    color: var(--ink);
  }
  label {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 18px 20px;
    cursor: pointer;
  }
  .words {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .what {
    font-size: 18px;
    font-weight: 800;
  }
  .hint {
    font-weight: 700;
    color: var(--soft);
  }
  input {
    flex: none;
    appearance: none;
    position: relative;
    width: 64px;
    height: 36px;
    margin: 0;
    border-radius: 18px;
    background: #8b7485;
    cursor: pointer;
    transition: background 0.15s;
  }
  input::before {
    content: '';
    position: absolute;
    inset: 4px auto auto 4px;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: #fff;
    transition: translate 0.15s;
  }
  input:checked {
    background: var(--good);
  }
  input:checked::before {
    translate: 28px;
  }
</style>
