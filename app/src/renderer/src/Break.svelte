<script lang="ts">
  import type { Rest } from '../../shared/types.ts'
  import { words } from './words.svelte.ts'

  let { rest, disabled }: { rest: Rest; disabled: boolean } = $props()
  const t = $derived(words.texts.rest)
</script>

<div class="break" role="group" aria-label={rest.title}>
  <button aria-label={t.less} disabled={disabled || !rest.less} onclick={() => window.sofa.stretchBreak(false)}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24"><path d="M5 12 H19" /></svg>
  </button>
  <div class="what">
    <div role="status">{rest.title}</div>
    <div class="time" role="timer">{rest.time}</div>
  </div>
  <button aria-label={t.more} disabled={disabled || !rest.more} onclick={() => window.sofa.stretchBreak(true)}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24"><path d="M5 12 H19 M12 5 V19" /></svg>
  </button>
</div>

<style>
  .break {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 8px 12px;
    border-radius: 24px;
    background: #fff;
    color: var(--ink);
    text-align: center;
  }
  .what {
    min-width: 132px;
    font-weight: 800;
    line-height: 1.2;
  }
  .time {
    font: 400 34px/1.1 var(--title);
  }
  button {
    flex: none;
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--yellow);
  }
  button:disabled {
    background: var(--peach);
    opacity: 0.5;
  }
  path {
    fill: none;
    stroke: currentColor;
    stroke-width: 4;
    stroke-linecap: round;
  }
</style>
