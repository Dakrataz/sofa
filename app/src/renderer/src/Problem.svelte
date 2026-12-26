<script lang="ts">
  import type { ProblemCode } from '../../shared/types.ts'
  import Report from './Report.svelte'
  import { words } from './words.svelte.ts'

  interface Props {
    code: ProblemCode
    onchoose: () => void
  }
  let { code, onchoose }: Props = $props()

  const t = $derived(words.texts.problem)
  const linux = navigator.userAgent.includes('Linux')
  const title = $derived(t[code].title)
  const text = $derived(code === 'player_missing' && linux ? t.playerForLinux : t[code].text)
  let main = $state<HTMLButtonElement>()

  $effect(() => main?.focus())
</script>

<div class="screen" role="alertdialog" aria-labelledby="problem" aria-describedby="what">
  <h1 id="problem">{title}</h1>
  <p id="what">{text}</p>
  <div class="buttons">
    {#if code === 'file_unreadable'}
      <button class="big" bind:this={main} onclick={onchoose}>{words.texts.room.otherVideo}</button>
    {:else}
      <button class="big" bind:this={main} onclick={() => window.sofa.retry()}>{t.retry}</button>
      <button class="link" onclick={() => window.sofa.dismiss()}>{t.back}</button>
    {/if}
    <button class="link" onclick={() => window.sofa.openLogFolder()}>{t.logs}</button>
  </div>
  <div class="report"><Report /></div>
</div>

<style>
  .screen {
    flex: 1 0 auto;
    min-height: 280px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 14px;
    padding: 24px 28px;
    border-radius: 14px;
    background: #fff;
    text-align: center;
  }
  h1 {
    font-size: 34px;
    line-height: 1.15;
  }
  p {
    max-width: 34em;
    margin: 0;
    font-size: 18px;
    text-wrap: balance;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 12px 24px;
    margin-top: 10px;
  }
  .report {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: baseline;
    gap: 0 10px;
  }
  .big {
    box-shadow: 0 5px 0 var(--yellow-dark);
  }
</style>
