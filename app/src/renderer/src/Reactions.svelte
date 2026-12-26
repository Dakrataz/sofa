<script lang="ts">
  import Emoji from './Emoji.svelte'
  import { words } from './words.svelte.ts'

  let { disabled }: { disabled: boolean } = $props()
  const t = $derived(words.texts.reactions)
  /** One at a time, as on top of the film. Every one of them is a message to everybody. */
  const PAUSE = 700
  let tired = $state(false)

  function react(kind: number): void {
    if (tired) return
    tired = true
    setTimeout(() => (tired = false), PAUSE)
    window.sofa.react(kind)
  }
</script>

<div role="group" class={{ tired }} aria-label={t.label}>
  {#each t.names as name, i (i)}
    <button aria-label={name} {disabled} onclick={() => react(i + 1)}>
      <svg aria-hidden="true" viewBox="0 0 48 48" width="36" height="36"><Emoji kind={i + 1} /></svg>
    </button>
  {/each}
</div>

<style>
  div {
    display: flex;
    gap: 4px;
    padding: 5px 8px;
    border-radius: 30px;
    background: #fff;
  }
  button {
    width: 46px;
    height: 46px;
    padding: 5px;
    border: 0;
    border-radius: 50%;
    background: none;
  }
  button:not(:disabled):hover {
    background: var(--peach);
  }
  .tired button,
  button:disabled {
    opacity: 0.4;
  }
  svg {
    display: block;
  }
</style>
