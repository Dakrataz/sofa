<script lang="ts">
  import { looks } from './looks.ts'

  interface Props {
    look: number
    width: number
    height: number
    /** the light on the hair, for the big ones on the sofa */
    shine?: boolean
  }
  let { look, width, height, shine = false }: Props = $props()
  const l = $derived(looks[look] ?? looks[0])
</script>

<svg aria-hidden="true" viewBox="0 -18 120 148" {width} {height}>
  <path d="M10 130 C10 104 34 96 60 96 C86 96 110 104 110 130 Z" fill={l.shirt} />
  <path
    d="M48 80 H72 V104 H48 Z M14 60 a8 9 0 1 0 16 0 a8 9 0 1 0 -16 0 M90 60 a8 9 0 1 0 16 0 a8 9 0 1 0 -16 0"
    fill={l.skin}
  />
  <path d={l.hair} fill={l.hairColor} />
  {#if l.cap}
    <path d="M22 54 C20 22 42 7 60 7 C78 7 100 22 98 54 C80 47 40 47 22 54 Z" fill={l.cap} />
  {/if}
  {#if shine}
    <path d="M82 22 C92 32 96 44 95 58" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".3" />
  {/if}
</svg>

<style>
  svg {
    display: block;
    max-width: 100%;
  }
</style>
