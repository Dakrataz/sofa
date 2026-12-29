<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { Pose, Tone } from '../../shared/types.ts'
  import Character from './Character.svelte'
  import { words } from './words.svelte.ts'

  export interface Seat {
    id: string
    name: string
    look: number
    wears: number
    pose: Pose
    beat: number
    status: string
    tone: Tone
    older: boolean
    canPoke: boolean
  }
  interface Props {
    seats: Seat[]
    /** what lies on the sofa next to the people */
    children?: Snippet
  }
  let { seats, children }: Props = $props()
</script>

<div class="sofa">
  <ul>
    {#each seats as seat, i (seat.id)}
      {#snippet character()}
        {#key seat.beat}
          <Character look={seat.look} wears={seat.wears} pose={seat.pose} late={i * 0.9} width={112} height={138} shine />
        {/key}
      {/snippet}
      <li>
        <div class="tag">
          <div class="name">{seat.name}</div>
          <div class="status {seat.tone}">{seat.status}</div>
          {#if seat.older}<div class="status plain">{words.texts.status.older}</div>{/if}
        </div>
        {#if seat.canPoke}
          <button aria-label={words.texts.poke.label(seat.name)} onclick={() => window.sofa.poke(seat.id)}>
            {@render character()}
            <span aria-hidden="true">{words.texts.poke.short}</span>
          </button>
        {:else}
          {@render character()}
        {/if}
      </li>
    {/each}
  </ul>
  {@render children?.()}
  <div class="couch" aria-hidden="true">
    <div class="arm left"></div>
    <div class="back"><i></i><i></i><i></i></div>
    <div class="arm right"></div>
  </div>
</div>

<style>
  .sofa {
    position: relative;
    flex: none;
    width: min(940px, 100%);
    margin: 0 auto;
  }
  ul {
    display: flex;
    justify-content: center;
    align-items: flex-end;
    gap: 6px;
    margin: 0 0 -36px;
    padding: 0 64px;
    list-style: none;
  }
  li {
    flex: 1 1 0;
    min-width: 0;
    max-width: 190px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }
  .tag {
    max-width: 100%;
    padding: 5px 14px 6px;
    border-radius: 14px;
    background: #fff;
    text-align: center;
    line-height: 1.25;
  }
  .name {
    font-weight: 800;
    overflow-wrap: anywhere;
  }
  .status {
    font-size: 14px;
    font-weight: 700;
    text-wrap: balance;
  }
  .good {
    color: var(--good);
  }
  .busy {
    color: var(--busy);
  }
  .plain {
    color: var(--soft);
  }
  button {
    position: relative;
    max-width: 100%;
    padding: 0;
    border: 0;
    border-radius: 24px;
    background: none;
  }
  /* Says what a click does, so nobody has to guess */
  button span {
    position: absolute;
    left: 50%;
    top: 46px;
    padding: 3px 14px;
    border-radius: 16px;
    background: var(--yellow);
    font-weight: 800;
    transform: translateX(-50%);
    opacity: 0;
  }
  button:hover span,
  button:focus-visible span {
    opacity: 1;
  }
  .couch {
    position: relative;
    height: 112px;
    display: flex;
    align-items: flex-end;
  }
  .arm {
    flex: none;
    width: 54px;
    height: 92px;
    background: var(--couch-light);
  }
  .left {
    border-radius: 26px 10px 0 0;
  }
  .right {
    border-radius: 10px 26px 0 0;
  }
  .back {
    flex: 1;
    min-width: 0;
    height: 112px;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border-radius: 30px 30px 0 0;
    background: var(--couch);
    overflow: hidden;
  }
  .back i {
    border-top: 10px solid var(--couch-light);
    border-right: 4px solid var(--couch-dark);
  }
  .back i:last-child {
    border-right: 0;
  }
</style>
