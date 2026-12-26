<script lang="ts">
  import { words } from './words.svelte.ts'

  let { theme, disabled, onpick }: { theme: number; disabled: boolean; onpick: (theme: number) => void } = $props()
  const t = $derived(words.texts.themes)
</script>

<div role="group" aria-label={t.label}>
  {#each t.names as name, i (i)}
    <button type="button" aria-label={name} aria-pressed={theme === i} {disabled} onclick={() => onpick(i)}>
      <svg aria-hidden="true" viewBox="0 0 44 44" width="44" height="44">
        {#if i === 0}
          <rect width="44" height="44" fill="#FF8A4C" />
          <path d="M14 10 H30 L35 24 H9 Z" fill="#FFD23F" /><path d="M20 24 H24 V38 H20 Z M14 36 H30 V40 H14 Z" fill="#4A1E3D" />
        {:else if i === 1}
          <rect width="44" height="44" fill="#6C8BB4" />
          <path d="M12 24 a7 7 0 0 1 2 -13 a9 9 0 0 1 17 1 a6 6 0 0 1 1 12 Z" fill="#fff" />
          <path d="M15 29 l-3 7 M23 29 l-3 7 M31 29 l-3 7" stroke="#DCE9F7" stroke-width="3" stroke-linecap="round" />
        {:else if i === 2}
          <rect width="44" height="44" fill="#AE97E3" />
          <path d="M0 6 H18 C17 22 12 32 0 38 Z M44 6 H26 C27 22 32 32 44 38 Z" fill="#C2263F" /><path d="M0 7 H44" stroke="#FFD23F" stroke-width="4" />
        {:else}
          <rect width="44" height="44" fill="#8A512D" />
          <path d="M22 6 C30 18 36 22 33 31 C31 37 27 39 22 39 C17 39 12 37 11 31 C10 24 16 23 17 17 C20 18 21 13 22 6 Z" fill="#FF7A33" />
          <path d="M23 21 C28 28 29 30 27 34 C26 36 24 37 22 37 C19 37 16 35 16 31 C16 27 21 27 23 21 Z" fill="#FFD23F" />
        {/if}
      </svg>
    </button>
  {/each}
</div>

<style>
  div {
    display: flex;
    gap: 16px;
  }
  button {
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    overflow: hidden;
    background: #fff;
    box-shadow: 0 0 0 3px #fff;
  }
  button[aria-pressed='true'] {
    box-shadow:
      0 0 0 3px #fff,
      0 0 0 6px #2c5bd8;
  }
  button:focus-visible {
    outline-offset: 7px;
  }
  svg {
    display: block;
  }
</style>
