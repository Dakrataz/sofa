<script lang="ts">
  import { onMount } from 'svelte'
  import type { AppState, Language, Profile, VideoResult } from '../../shared/types.ts'
  import Backdrop from './Backdrop.svelte'
  import Drawings from './Drawings.svelte'
  import Invited from './Invited.svelte'
  import { move } from './motion.ts'
  import Problem from './Problem.svelte'
  import Settings from './Settings.svelte'
  import Sofa, { type Seat } from './Sofa.svelte'
  import StartScreen from './StartScreen.svelte'
  import ThemePicker from './ThemePicker.svelte'
  import Things from './Things.svelte'
  import WaitingRoom from './WaitingRoom.svelte'
  import { words } from './words.svelte.ts'

  let app = $state.raw<AppState>()
  let profile = $state<Profile>()
  let looking = $state(false)
  let unreadable = $state(false)
  let copied = $state(false)
  let newSofa = $state<string | null>(null)
  /** the room of the invite somebody clicked on */
  let invitedTo = $state<string | null>(null)
  let headerHeight = $state(0)
  let copyTimer: ReturnType<typeof setTimeout> | undefined

  const inRoom = $derived(app !== undefined && app.phase !== 'start' && app.phase !== 'seating')
  /** Nothing moves behind the film. It needs the whole computer */
  const still = $derived(app?.phase === 'film')
  /** for a slow computer */
  const light = $derived(profile?.light === true)
  const dark = $derived(still || app?.phase === 'counting')
  /** Mine until I sit, then the one of the room */
  const theme = $derived((inRoom ? app?.theme : profile?.theme) ?? 0)
  const seats = $derived.by((): Seat[] => {
    if (!app || !profile) return []
    if (inRoom) return app.people
    const name = profile.name.trim() || words.texts.start.you
    const { look, wears } = profile
    return [{ id: 'me', name, look, wears, pose: 'sit', beat: 0, status: words.texts.start.thatIsYou, tone: 'plain', older: false, canPoke: false }]
  })

  onMount(() => {
    let stop: (() => void) | undefined
    // The profile first: an invite changes the room in it
    void window.sofa.getProfile().then((p) => {
      profile = p
      stop = window.sofa.onState(show)
    })
    void window.sofa.getUpdate().then((version) => (newSofa = version))
    return () => stop?.()
  })

  function show(state: AppState): void {
    app = state
    if (state.phase !== 'start' || !state.invited || !profile) return
    profile.room = invitedTo = state.invited
    profile.solo = false
    window.sofa.answerInvite(false)
  }

  $effect(() => {
    if (!still && !light) return move()
  })
  // The whole page, because a hair of it can show next to the room
  $effect(() => {
    document.documentElement.className = `theme-${theme}${light ? ' light' : ''}`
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

  function pickTheme(next: number): void {
    if (profile) profile.theme = next
    if (inRoom) window.sofa.pickTheme(next)
  }

  function setLight(on: boolean): void {
    if (profile) profile.light = on
    window.sofa.setLight(on)
  }

  function setLanguage(language: Language): void {
    if (profile) profile.language = language
    words.say(language)
    window.sofa.setLanguage(language)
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
  <div class={['room', { dark }]}>
    <Backdrop {theme} {dark} {still} top={headerHeight} />
    <header class={{ dark }} bind:offsetHeight={headerHeight}>
      <div class="logo">{words.texts.app}</div>
      <ThemePicker {theme} disabled={app.phase === 'seating'} onpick={pickTheme} />
      <div class="tools">
        {#if inRoom}
          <button class="link" onclick={() => window.sofa.leave()}>{app.solo ? words.texts.problem.back : words.texts.room.leave}</button>
          {#if !app.solo}
            <div class="where" title={app.room}>{words.texts.room.label(app.room)}</div>
            <button class="pill" onclick={copy}><span aria-live="polite">{copied ? words.texts.room.copied : words.texts.room.copy}</span></button>
          {/if}
        {:else if newSofa}
          <div class="where" role="status">{words.texts.start.newSofa(newSofa)}</div>
          <button class="pill" onclick={() => window.sofa.openDownload()}>{words.texts.start.getIt}</button>
        {/if}
        <Settings {light} onlight={setLight} onlanguage={setLanguage} />
      </div>
    </header>

    <main>
      <div class={['tv', { wide: inRoom }]}>
        {#if app.problem}
          <Problem code={app.problem} onchoose={choose} />
        {:else if inRoom && app.invited}
          <Invited there={app.invited} here={app.solo ? null : app.room} />
        {:else if inRoom}
          <WaitingRoom room={app} onchoose={choose} />
        {:else}
          <StartScreen
            bind:profile
            video={app.video}
            {looking}
            {unreadable}
            invited={invitedTo !== null && profile.room === invitedTo}
            seating={app.phase === 'seating'}
            onchoose={choose}
            onsit={() => profile && window.sofa.takeSeat($state.snapshot(profile))}
            onback={() => window.sofa.leave()}
          />
        {/if}
      </div>
    </main>

    <Sofa {seats}>
      {#if !inRoom}<Things look={profile.look} bind:wears={profile.wears} disabled={app.phase === 'seating'} />{/if}
    </Sofa>
  </div>
{/if}

<style>
  .room {
    position: relative;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--wall);
  }
  header {
    position: relative;
    display: flex;
    align-items: center;
    gap: 20px;
    padding: 18px 28px 14px;
  }
  header.dark {
    color: #fff;
  }
  .logo {
    margin-right: 14px;
    font: 400 28px/1 var(--title);
  }
  .tools {
    flex: 1;
    min-width: 0;
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 12px;
    white-space: nowrap;
  }
  .tools button {
    flex: none;
  }
  /* A long name gets cut off in a small window. The buttons don't */
  .where {
    overflow: hidden;
    text-overflow: ellipsis;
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
    box-shadow: 0 14px 0 var(--shadow);
  }
  .tv.wide {
    align-self: stretch;
    max-height: 428px;
  }
</style>
