<script lang="ts">
  import type { Tone } from '../../shared/types.ts'
  import Character from './Character.svelte'

  export interface Seat {
    id: string
    name: string
    look: number
    status: string
    tone: Tone
  }
  let { seats }: { seats: Seat[] } = $props()
</script>

<div class="sofa">
  <ul>
    {#each seats as seat (seat.id)}
      <li>
        <div class="tag">
          <div class="name">{seat.name}</div>
          <div class="status {seat.tone}">{seat.status}</div>
        </div>
        <Character look={seat.look} width={112} height={138} shine />
      </li>
    {/each}
  </ul>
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
    padding: 0 40px;
    list-style: none;
  }
  li {
    flex: 1 1 0;
    min-width: 0;
    max-width: 190px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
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
    background: var(--plum-light);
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
    background: var(--plum);
    overflow: hidden;
  }
  .back i {
    border-top: 10px solid var(--plum-light);
    border-right: 4px solid var(--plum-dark);
  }
  .back i:last-child {
    border-right: 0;
  }
</style>
