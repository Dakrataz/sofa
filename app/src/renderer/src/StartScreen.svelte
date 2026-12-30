<script lang="ts">
  import { isEasyToGuess, readInvite, tidyRoom } from '../../shared/rooms.ts'
  import { NAME_MAX, ROOM_MAX, type Profile, type Video } from '../../shared/types.ts'
  import Character from './Character.svelte'
  import { looks } from './looks.ts'
  import { words } from './words.svelte.ts'

  interface Props {
    profile: Profile
    video: Video | null
    /** the video is being read */
    looking: boolean
    /** the last file was not a film */
    unreadable: boolean
    /** the room comes from an invite */
    invited: boolean
    seating: boolean
    onchoose: () => void
    onsit: () => void
    onback: () => void
  }
  let { profile = $bindable(), video, looking, unreadable, invited, seating, onchoose, onsit, onback }: Props = $props()

  const t = $derived(words.texts.start)
  let nudged = $state(false)
  let nameField = $state<HTMLInputElement>()
  let dropArea = $state<HTMLButtonElement>()

  const missing = $derived(!profile.solo && !profile.name.trim() ? 'name' : !video ? 'video' : null)
  /** An invite brings the room along, and nobody can change it then */
  const easy = $derived(!invited && isEasyToGuess(profile.room))
  const nudge = $derived(nudged ? missing : null)
  const hint = $derived.by(() => {
    if (unreadable) return t.hint.unreadable
    if (nudge === 'name') return t.hint.noName
    if (nudge === 'video') return t.hint.noVideo
    if (profile.solo) return video ? t.hint.alone : t.hint.stays
    return video ? t.hint.sameFile : invited ? t.hint.invited : t.hint.stays
  })

  function sit(e: SubmitEvent): void {
    e.preventDefault()
    if (seating || looking) return
    nudged = true
    if (missing === 'name') nameField?.focus()
    else if (missing === 'video') dropArea?.focus()
    else onsit()
  }

  /** The whole invite fits in here: only the room stays. */
  function paste(e: ClipboardEvent): void {
    const text = e.clipboardData?.getData('text') ?? ''
    const room = readInvite(text)
    if (room === text) return
    e.preventDefault()
    profile.room = tidyRoom(room)
  }
</script>

<form class="screen" onsubmit={sit}>
  <div class="top">
    <h1>{profile.solo ? t.titleAlone : t.title}</h1>
    <div class="mode" role="group" aria-label={t.who}>
      {#each [false, true] as solo (solo)}
        <button type="button" aria-pressed={profile.solo === solo} disabled={seating} onclick={() => (profile.solo = solo)}>{solo ? t.alone : t.friends}</button>
      {/each}
    </div>
  </div>
  <div class="columns">
    <div class="who">
      {#if !profile.solo}<div class="fields">
        <div class="field">
          <label for="name">{t.name}</label>
          <input
            id="name"
            bind:this={nameField}
            bind:value={profile.name}
            maxlength={NAME_MAX}
            autocomplete="off"
            spellcheck="false"
            aria-invalid={nudge === 'name'}
            aria-describedby="hint"
            disabled={seating}
          />
        </div>
        <div class="field">
          <div class="label">
            <label for="room">{t.room}</label>
            <button
              type="button"
              class="link"
              disabled={seating}
              onclick={async () => (profile.room = await window.sofa.newRoomName())}>{t.newRoom}</button
            >
          </div>
          <input
            id="room"
            bind:value={profile.room}
            maxlength={ROOM_MAX}
            autocomplete="off"
            spellcheck="false"
            aria-describedby={easy ? 'easy' : undefined}
            disabled={seating}
            onpaste={paste}
            onblur={() => (profile.room = tidyRoom(profile.room))}
          />
          {#if easy}<div id="easy" class="easy">{t.easy}</div>{/if}
        </div>
      </div>{/if}
      <div class="field" role="group" aria-labelledby="looks">
        <div class="label" id="looks">{t.look}</div>
        <div class="looks">
          {#each looks as _, i (i)}
            <button
              type="button"
              class="look"
              aria-label={t.looks[i]}
              aria-pressed={profile.look === i}
              disabled={seating}
              onclick={() => (profile.look = i)}
            >
              <Character look={i} width={52} height={64} />
            </button>
          {/each}
        </div>
      </div>
    </div>

    <button
      type="button"
      class={['drop', { wanted: nudge === 'video' || unreadable }]}
      bind:this={dropArea}
      aria-describedby="hint"
      disabled={seating || looking}
      onclick={onchoose}
    >
      {#if video && !looking}
        <svg class="scene" aria-hidden="true"><use href="#scene" /></svg>
        <span class="film">
          <span class="title">{t.film(video.title, video.episode)}</span>
          <span class="details">{video.details}</span>
        </span>
      {:else}
        <span class="empty">
          <svg aria-hidden="true" viewBox="0 0 90 70" width="78" height="60">
            <path d="M6 10 H84 V60 H6 Z" fill="#4A1E3D" />
            <path
              d="M12 15 h8 v7 h-8 Z M12 31 h8 v7 h-8 Z M12 47 h8 v7 h-8 Z M70 15 h8 v7 h-8 Z M70 31 h8 v7 h-8 Z M70 47 h8 v7 h-8 Z"
              fill="#FFE3D3"
            />
            <path d="M37 22 L58 35 L37 48 Z" fill="#FFD23F" />
          </svg>
          <span class="invite">{looking ? t.looking : t.drop}</span>
          {#if !looking}<span class="how">{t.choose}</span>{/if}
        </span>
      {/if}
    </button>
  </div>

  <div class="go">
    <button class="big" disabled={seating || looking}>{seating ? t.going : profile.solo ? t.watch : t.go}</button>
    {#if seating}
      <button type="button" class="link" onclick={onback}>{words.texts.problem.back}</button>
    {/if}
    <div id="hint" class={['hint', { bad: nudge !== null || unreadable }]} role="status">{seating ? '' : hint}</div>
  </div>
</form>

<style>
  .screen {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 24px 28px;
    border-radius: 14px;
    background: #fff;
  }
  h1 {
    font-size: 36px;
    line-height: 1.1;
  }
  /* Next to the choice who watches, or the big button below would be out of sight */
  @media (max-width: 900px) {
    h1 {
      font-size: 29px;
    }
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 24px;
  }
  .mode {
    display: flex;
    padding: 4px;
    border: 2px solid var(--plum);
    border-radius: 26px;
  }
  .mode button {
    min-height: 40px;
    padding: 0 18px;
    border: 0;
    border-radius: 20px;
    background: none;
    font-weight: 800;
  }
  .mode button[aria-pressed='true'] {
    background: var(--plum);
    color: #fff;
  }
  .columns {
    display: flex;
    flex-wrap: wrap;
    gap: 20px 28px;
  }
  .who {
    flex: 3 1 352px; /* all characters in one row */
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .fields {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
  }
  .fields .field {
    flex: 1 1 130px;
  }
  .fields .field + .field {
    flex: 2 1 210px;
  }
  .field {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  label,
  .label {
    font-weight: 800;
  }
  .label {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }
  .label .link {
    min-height: 0;
    font-size: 14px;
    color: var(--plum);
  }
  input {
    width: 100%;
    height: 50px;
    padding: 0 12px;
    border: 2px solid var(--plum);
    border-radius: 12px;
    background: #fff;
    font-weight: 700;
    user-select: text;
  }
  input[aria-invalid='true'] {
    border-color: #d42f4b;
  }
  .easy {
    font-size: 14px;
    font-weight: 700;
    line-height: 1.3;
    color: var(--soft);
  }
  .looks {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .look {
    width: 64px;
    height: 70px;
    padding: 0;
    border: 3px solid var(--peach-dark);
    border-radius: 14px;
    background: var(--peach);
    overflow: hidden;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .look[aria-pressed='true'] {
    border-color: #2c5bd8;
    background: var(--peach-dark);
  }
  .drop {
    position: relative;
    flex: 2 1 250px;
    min-width: 0;
    min-height: 176px;
    padding: 0;
    border: 3px dashed var(--plum);
    border-radius: 18px;
    background: var(--peach);
    overflow: hidden;
    text-align: left;
  }
  .drop.wanted {
    border-color: #d42f4b;
  }
  .empty {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 12px;
    text-align: center;
  }
  .invite {
    font-size: 20px;
    font-weight: 800;
  }
  .how {
    text-wrap: balance;
  }
  .scene {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .film {
    position: absolute;
    inset: auto 0 0;
    display: flex;
    flex-direction: column;
    padding: 10px 14px;
    background: var(--ink);
    color: #fff;
  }
  .title {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
    font-weight: 800;
  }
  .details {
    font-size: 14px;
    color: var(--mist);
  }
  .go {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 20px;
  }
  .big {
    box-shadow: 0 5px 0 var(--yellow-dark);
  }
  .big:disabled {
    background: var(--peach-dark);
    box-shadow: none;
  }
  .hint {
    font-weight: 700;
    color: var(--soft);
  }
  .hint.bad {
    color: var(--bad);
  }
</style>
