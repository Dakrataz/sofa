<svelte:options namespace="svg" />

<script lang="ts">
  import { reactions } from './looks.ts'

  /** 1 to 5. Draws into the svg around it, 48 x 48 */
  let { kind }: { kind: number } = $props()
  const r = $derived(reactions[kind - 1])
</script>

{#if r}
  <path d={r.a} fill={r.ac} />
  <path d={r.b} fill={r.bc} />
  {#each r.more ?? [] as { d, colour } (d)}<path {d} fill={colour} />{/each}
  {#if r.line}<path d={r.line} fill="none" stroke="#2A1226" stroke-width="3" stroke-linecap="round" />{/if}
{/if}
