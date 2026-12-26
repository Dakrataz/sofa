<script lang="ts">
  import { texts } from '../../shared/texts.ts'
  import type { AppState } from '../../shared/types.ts'
  import Reactions from './Reactions.svelte'

  let { room, onchoose }: { room: AppState; onchoose: () => void } = $props()

  const t = texts.room
  const title = $derived(room.video?.title ?? '')
</script>

<div class="screen">
  <svg class="scene" aria-hidden="true"><use href="#scene" /></svg>
  <svg class="crane one" aria-hidden="true"><use href="#crane" /></svg>
  <svg class="crane two" aria-hidden="true"><use href="#crane" /></svg>

  <div class="note" role="status">{#if room.note}<span>{room.note}</span>{/if}</div>

  <div class={['count', { counting: room.phase === 'counting' }]} role="status">
    {room.phase === 'counting' ? room.count : ''}
  </div>

  {#if room.phase === 'waiting'}
    <div class="reactions"><Reactions disabled={!room.canReact} /></div>
  {/if}

  <div class="bar">
    <div class="film">
      <h1 class={{ long: title.length > 34 }}>{title}</h1>
      <div class="more">
        <span>{room.subtitle}</span>
        {#if room.phase === 'waiting'}
          <button class="link" onclick={onchoose}>{t.otherVideo}</button>
          {#if room.canStartOver}
            <button class="link" onclick={() => window.sofa.startOver()}>{t.startOver}</button>
          {/if}
        {/if}
      </div>
    </div>
    <div class="buttons">
      {#if room.startWithout}
        <button class="without" onclick={() => window.sofa.startWithout()}>{room.startWithout}</button>
      {/if}
      <button
        class={['big', { undo: room.button.action === 'undo' }]}
        aria-pressed={room.button.action === 'undo' ? true : undefined}
        disabled={!room.button.enabled}
        onclick={() => window.sofa.press(room.button.action)}>{room.button.label}</button
      >
    </div>
  </div>
</div>

<style>
  .screen {
    position: relative;
    flex: 1 0 auto;
    min-height: 280px;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    border-radius: 14px;
    background: #27408f;
    overflow: hidden;
  }
  .scene {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .crane {
    position: absolute;
  }
  .one {
    left: 38%;
    top: 16%;
    width: 130px;
    height: 85px;
  }
  .two {
    left: 56%;
    top: 9%;
    width: 74px;
    height: 48px;
  }
  .note {
    position: absolute;
    inset: 16px 16px auto;
    text-align: center;
  }
  .note span {
    display: inline-block;
    padding: 8px 18px;
    border-radius: 20px;
    background: #fff;
    color: var(--ink);
    font-weight: 800;
  }
  .count {
    display: none;
  }
  .count.counting {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--night);
    color: var(--yellow);
    font: 400 200px/1 var(--title);
  }
  .reactions {
    position: relative;
    align-self: flex-end;
    margin: 0 24px 18px;
  }
  .bar {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 14px 24px;
    padding: 18px 24px 20px;
    background: var(--ink);
    color: #fff;
  }
  .film {
    flex: 1 1 320px;
    min-width: 0;
  }
  h1 {
    font-size: 28px;
    line-height: 1.15;
    overflow-wrap: anywhere;
  }
  h1.long {
    font-size: 21px;
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 16px;
    margin-top: 4px;
    color: var(--mist);
  }
  .more .link {
    min-height: 0;
    padding: 0;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }
  .without {
    min-height: 48px;
    padding: 0 18px;
    border: 2px solid var(--mist);
    border-radius: 26px;
    background: transparent;
    color: #fff;
    font-weight: 800;
  }
  .big {
    padding: 0 30px;
  }
  .big.undo {
    background: var(--plum-light);
    color: #fff;
  }
  .big:disabled {
    background: var(--plum);
    color: var(--mist);
  }
</style>
