<script lang="ts">
  import type { AppState } from '../../shared/types.ts'
  import Break from './Break.svelte'
  import Reactions from './Reactions.svelte'
  import { words } from './words.svelte.ts'

  let { room, onchoose }: { room: AppState; onchoose: () => void } = $props()

  const t = $derived(words.texts.room)
  const title = $derived(room.video?.title ?? '')
  const note = $derived(room.note ?? room.lonely)
</script>

<div class={['screen', { asking: room.more && !room.solo }]}>
  <svg class="scene" aria-hidden="true"><use href="#scene" /></svg>
  <svg class="crane one" aria-hidden="true"><use href="#crane" /></svg>
  <svg class="crane two" aria-hidden="true"><use href="#crane" /></svg>

  <div class="note" role="status">{#if note}<span>{note}</span>{/if}</div>

  <div class={['count', { counting: room.phase === 'counting' }]} role="status">
    {room.phase === 'counting' ? room.count : ''}
  </div>

  {#if room.rest}
    <div class="rest"><Break rest={room.rest} disabled={!room.canReact} /></div>
  {/if}
  {#if room.phase === 'waiting' && !room.solo}
    <div class="reactions"><Reactions disabled={!room.canReact} /></div>
  {/if}

  {#if room.more}
    <div class="bar" role="group" aria-labelledby="more">
      <div class="film">
        <h1 id="more">{room.more.title}</h1>
        <div class="more">
          <span role="status">{room.more.text} {room.more.hint}</span>
          <button class="link" onclick={onchoose}>{t.otherVideo}</button>
        </div>
      </div>
      <div class="buttons">
        {#if room.more.find}
          <button class={room.more.answers.length > 0 ? 'other' : 'big'} onclick={() => void window.sofa.findNext()}>{words.texts.more.find}</button>
        {/if}
        {#each room.more.answers as { wish, label, on } (wish)}
          <button
            class={[wish === 'more' ? 'big' : 'other', { on }]}
            aria-pressed={on}
            disabled={!room.more.enabled}
            onclick={() => window.sofa.wish(wish)}
          >
            {#if on}<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M4 13 L10 19 L20 6" /></svg>{/if}{label}
          </button>
        {/each}
      </div>
    </div>
  {:else}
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
          <button class="other" onclick={() => window.sofa.startWithout()}>{room.startWithout}</button>
        {/if}
        <button
          class={['big', { undo: room.button.action === 'undo' }]}
          aria-pressed={room.button.action === 'undo' ? true : undefined}
          disabled={!room.button.enabled}
          onclick={() => window.sofa.press(room.button.action)}>{room.button.label}</button
        >
      </div>
    </div>
  {/if}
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
  /* The card is so high that note and reactions are next to each other */
  @media (max-width: 1000px) {
    .asking .note {
      right: 310px;
      text-align: left;
    }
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
  .rest {
    position: relative;
    align-self: center;
    margin: auto 0;
    padding-top: 56px;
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
  .other {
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
  .big.on,
  .other.on {
    background: #fff;
    color: var(--ink);
  }
  .on svg {
    margin-right: 8px;
    vertical-align: -3px;
    fill: none;
    stroke: currentColor;
    stroke-width: 4;
    stroke-linecap: round;
    stroke-linejoin: round;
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
