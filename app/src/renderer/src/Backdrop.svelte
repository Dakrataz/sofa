<script lang="ts">
  import Cabin from './rooms/Cabin.svelte'
  import Cinema from './rooms/Cinema.svelte'
  import Orange from './rooms/Orange.svelte'
  import Rainy from './rooms/Rainy.svelte'

  interface Props {
    theme: number
    dark: boolean
    /** Behind the film nothing moves: it needs the whole computer */
    still: boolean
    /** the height of the header. Nothing hangs on the wall behind its text */
    top: number
  }
  let { theme, dark, still, top }: Props = $props()

  // In the order of texts.themes.names
  const rooms = [Orange, Rainy, Cinema, Cabin]
  const Room = $derived(rooms[theme] ?? Orange)
</script>

<div class={['wall', { still }]} aria-hidden="true" style:--top="{top}px"><Room /></div>
<div class={['night', { dark }]} aria-hidden="true"></div>

<style>
  .wall {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  .still :global(*) {
    animation-play-state: paused;
  }
  .night {
    position: absolute;
    inset: 0;
    background: var(--night);
    opacity: 0;
    transition: opacity 0.9s;
    pointer-events: none;
  }
  .night.dark {
    opacity: 0.72;
  }
</style>
