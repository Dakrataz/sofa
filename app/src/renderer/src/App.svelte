<script lang="ts">
  import { onMount } from 'svelte'
  import { texts } from '../../shared/texts.ts'
  import type { AppState, Profile, VideoResult } from '../../shared/types.ts'
  import Backdrop from './Backdrop.svelte'
  import Drawings from './Drawings.svelte'
  import Problem from './Problem.svelte'
  import Sofa, { type Seat } from './Sofa.svelte'
  import StartScreen from './StartScreen.svelte'
  import WaitingRoom from './WaitingRoom.svelte'

  let app = $state.raw<AppState>()
  let profile = $state<Profile>()
  let looking = $state(false)
  let unreadable = $state(false)
  let copied = $state(false)
  let copyTimer: ReturnType<typeof setTimeout> | undefined

  const inRoom = $derived(app !== undefined && app.phase !== 'start' && app.phase !== 'seating')
  const dark = $derived(app?.phase === 'counting' || app?.phase === 'film')
  const seats = $derived.by((): Seat[] => {
    if (!app || !profile) return []
    if (inRoom) return app.people
    const name = profile.name.trim() || texts.start.you
    return [{ id: 'me', name, look: profile.look, status: texts.start.thatIsYou, tone: 'plain' }]
  })

  onMount(() => {
    void window.sofa.getProfile().then((p) => (profile = p))
    return window.sofa.onState((state) => (app = state))
  })

  async function look(work: Promise<VideoResult>): Promise<void> {
    looking = true
    const result = await work.catch((): VideoResult => ({ ok: false, reason: 'unreadable' }))
    looking = false
    if (result.ok) unreadable = false
    else if (result.reason !== 'cancelled') unreadable = result.reason === 'unreadable'
  }

  function choose(): void {
    if (!looking) void look(window.sofa.chooseVideo())
  }

  /** A video may be dropped anywhere in the window. A small target is hard to hit. */
  function drop(e: DragEvent): void {
    e.preventDefault()
    const file = e.dataTransfer?.files[0]
    if (file && !looking && (app?.phase === 'start' || app?.phase === 'waiting')) void look(window.sofa.useDroppedVideo(file))
  }

  async function copy(): Promise<void> {
    await window.sofa.copyInvite()
    copied = true
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => (copied = false), 1800)
  }
</script>

<svelte:window ondragover={(e) => e.preventDefault()} ondrop={drop} />

<Drawings />
{#if app && profile}
  <div class="room">
    <Backdrop {dark} />
    <header class={{ dark }}>
      <div class="logo">{texts.app}</div>
      {#if inRoom}
        <div class="tools">
          <button class="link" onclick={() => window.sofa.leave()}>{texts.room.leave}</button>
          <div class="where">{texts.room.label(app.room)}</div>
          <button class="pill" onclick={copy}><span aria-live="polite">{copied ? texts.room.copied : texts.room.copy}</span></button>
        </div>
      {/if}
    </header>

    <main>
      <div class={['tv', { wide: inRoom }]}>
        {#if app.problem}
          <Problem code={app.problem} onchoose={choose} />
        {:else if inRoom}
          <WaitingRoom room={app} onchoose={choose} />
        {:else}
          <StartScreen
            bind:profile
            video={app.video}
            {looking}
            {unreadable}
            seating={app.phase === 'seating'}
            onchoose={choose}
            onsit={() => profile && window.sofa.takeSeat($state.snapshot(profile))}
            onback={() => window.sofa.leave()}
          />
        {/if}
      </div>
    </main>

    <Sofa {seats} />
  </div>
{/if}

<style>
  .room {
    position: relative;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--orange);
  }
  header {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 20px;
    padding: 18px 28px 14px;
  }
  header.dark {
    color: #fff;
  }
  .logo {
    font: 400 28px/1 var(--title);
  }
  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }
  .where {
    font-weight: 700;
    user-select: text;
  }
  main {
    position: relative;
    flex: 1 0 auto;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 0 16px 24px;
  }
  .tv {
    align-self: center;
    display: flex;
    flex-direction: column;
    width: min(880px, 100%);
    padding: 14px;
    border-radius: 26px;
    background: var(--frame);
    box-shadow: 0 14px 0 #c9531f;
  }
  .tv.wide {
    align-self: stretch;
    max-height: 428px;
  }
</style>
