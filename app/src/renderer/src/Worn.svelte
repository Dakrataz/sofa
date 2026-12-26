<svelte:options namespace="svg" />

<script lang="ts">
  import { looks, wearables, wornBy } from './looks.ts'

  interface Props {
    look: number
    wears: number
    /** nobody has it on, it lies somewhere */
    alone?: boolean
  }
  let { look, wears, alone = false }: Props = $props()
  const l = $derived(looks[look] ?? looks[0])
  const colours = $derived({ main: l.main, dark: l.dark, white: '#FFFFFF' })
</script>

{#each alone ? (wearables[wears] ?? []) : wornBy(l, wears) as { d, paint, line } (d)}
  {#if line}
    <path {d} fill="none" stroke={colours[paint]} stroke-width={line} stroke-linecap="round" />
  {:else}
    <path {d} fill={colours[paint]} />
  {/if}
{/each}
