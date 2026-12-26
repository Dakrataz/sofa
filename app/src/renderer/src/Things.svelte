<script lang="ts">
  /** What lies on the sofa on the start screen. Press it to put it on, and press its empty place to put it back. */
  import Worn from './Worn.svelte'
  import { words } from './words.svelte.ts'

  let { look, wears = $bindable(), disabled }: { look: number; wears: number; disabled: boolean } = $props()

  const things = [
    { wears: 1, left: 26.6, width: 92, height: 63, box: '0 -4 120 82' },
    { wears: 2, left: 62.8, width: 84, height: 43, box: '14 8 92 47' },
    { wears: 3, left: 75.7, width: 74, height: 63, box: '30 -21 66 56' },
  ]
</script>

<div role="group" aria-label={words.texts.start.wear}>
  {#each things as thing, i (thing.wears)}
    <button
      type="button"
      class={{ on: wears === thing.wears }}
      aria-label={words.texts.start.wears[thing.wears]}
      aria-pressed={wears === thing.wears}
      {disabled}
      style:left="{thing.left}%"
      style:width="{thing.width + 16}px"
      onclick={() => (wears = wears === thing.wears ? 0 : thing.wears)}
    >
      <svg aria-hidden="true" viewBox={thing.box} width={thing.width} height={thing.height} style:--n={i}>
        <Worn {look} wears={thing.wears} alone />
      </svg>
    </button>
  {/each}
</div>

<style>
  button {
    position: absolute;
    bottom: 113px;
    height: 74px;
    padding: 0;
    border: 3px dashed transparent;
    border-radius: 16px;
    background: none;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .on {
    border-color: var(--couch);
  }
  svg {
    display: block;
    margin-bottom: -4px;
    transform-origin: 50% 100%;
    animation: invite 6s ease-in-out calc(var(--n) * -2s) infinite;
  }
  .on svg {
    visibility: hidden;
  }
  @keyframes invite {
    0%, 76%, 100% { transform: rotate(0); }
    82% { transform: rotate(-9deg); }
    88% { transform: rotate(9deg); }
    94% { transform: rotate(-5deg); }
  }
</style>
