<script lang="ts">
  import { words } from './words.svelte.ts'

  interface Props {
    /** the room of the invite */
    there: string
    /** null: alone, in no room at all */
    here: string | null
  }
  let { there, here }: Props = $props()

  const t = $derived(words.texts.invited)
  let stay = $state<HTMLButtonElement>()

  // Not the other one: somebody may be typing or pressing something right now, and would leave their friends
  $effect(() => stay?.focus())
</script>

<div class="screen" role="alertdialog" aria-labelledby="invited" aria-describedby="where">
  <h1 id="invited">{here === null ? t.titleAlone : t.title}</h1>
  <p id="where">{here === null ? t.textAlone(there) : t.text(there, here)}</p>
  <div class="buttons">
    <button class="big" onclick={() => window.sofa.answerInvite(true)}>{t.go}</button>
    <button class="other" bind:this={stay} onclick={() => window.sofa.answerInvite(false)}>{t.stay}</button>
  </div>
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
    overflow-wrap: anywhere;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 12px 24px;
    margin-top: 10px;
  }
  .big {
    box-shadow: 0 5px 0 var(--yellow-dark);
  }
  .other {
    min-height: 56px;
    padding: 0 28px;
    border: 2px solid var(--plum);
    border-radius: 28px;
    background: #fff;
    font-size: 18px;
    font-weight: 800;
  }
</style>
