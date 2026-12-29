/** What our script in mpv shows on top of the film. Like `view` in room.ts: only what follows from the state. */
import { clock, episodeText, readFilmName } from '../shared/film.ts'
import { texts } from '../shared/texts.ts'
import { REASONS, type FilmCard, type FilmState } from '../shared/types.ts'
import { BREAKS, peopleOf, restOf, type RoomState } from './room.ts'

/** Things about this computer that do not change while Sofa runs. */
export interface Setup {
  home: string[]
  names: Record<string, string>
  quiet: boolean
}

export function filmView(s: RoomState, setup: Setup): FilmState {
  const t = texts.film
  const film = s.mine && readFilmName(s.mine.fileName)
  const away = s.gone.filter((g) => g.how === 'lost')
  const watching = peopleOf(s).filter((p) => p.me || s.friends[p.id]?.watching)
  return {
    words: t.words,
    title: s.mine?.video().title ?? '',
    episode: (film && episodeText(film)) ?? '',
    online: s.online,
    quiet: setup.quiet || s.profile.light,
    light: s.profile.light,
    people: [
      ...watching.map((p) => ({ look: p.look, wears: p.wears, plate: p.me && !s.online ? t.offline : p.name, away: p.me && !s.online })),
      ...away.map((g) => ({ look: g.look, wears: g.wears, plate: t.offline, away: true })),
    ],
    chat: s.chat,
    pop: s.pop,
    card: s.phase === 'film' ? cardOf(s) : null,
    languages: { ...s.languages, home: setup.home, names: setup.names },
  }
}

function cardOf(s: RoomState): FilmCard | null {
  const t = texts.film
  const time = clock(s.position)
  const card = (title: string, more: Partial<FilmCard> = {}): FilmCard => ({
    title,
    text: t.stoppedAt(time),
    picture: null,
    shrinks: true,
    choices: [],
    breaks: [],
    rest: null,
    buttons: [{ id: 'carry_on', label: t.carryOn, main: true }],
    ...more,
  })
  if (!s.online) return card(t.youLost, { text: t.tryingAgain(time), picture: 'cable', buttons: [] })
  if (!s.paused) return null

  if (s.asking) {
    const names = (how: string): string[] => s.gone.filter((g) => g.how === how).map((g) => g.name)
    const lost = names('lost')
    if (lost.length > 0) {
      return card(t.lost(lost), {
        picture: 'cable',
        // The others have to decide something here. After that the picture may come back.
        shrinks: s.waiting,
        buttons: [
          s.waiting ? { id: 'wait', label: t.waiting(lost), main: true, off: true } : { id: 'wait', label: t.waitFor(lost), main: true },
          { id: 'without', label: t.without(lost), main: false },
        ],
      })
    }
    const back = names('back')
    if (back.length > 0) return card(t.back(back))
    if (s.gone.length > 0) return card(t.left(names('left')))
  }

  if (!s.stop) return null
  const { by, me, reason, welcome, rewound, back: whoIsBack } = s.stop
  const rest = restOf(s)
  const choices = me ? REASONS.map((id) => ({ id, label: t.reasons[id], on: id === reason })) : []
  if (rest) {
    const over = s.rest === 0
    const { title, ...clock } = rest
    return card(over || !reason || by === null ? title : `${nameOfWho(s, by, me)} ${t.does[reason]}`, {
      rest: clock,
      // Nobody takes a break because they are confused, and the card has to fit into a small window
      choices: choices.filter((choice) => choice.id !== 'what'),
      // Whoever comes back too late should still see it
      shrinks: !over,
      // Only for the one who went away. The others can't know that better
      buttons: me && !over
        ? [{ id: 'back', label: texts.rest.back, main: true }, { id: 'carry_on', label: t.carryOn, main: false }]
        : [{ id: 'carry_on', label: t.carryOn, main: true }],
    })
  }
  if (whoIsBack) return card(t.back([whoIsBack]))
  if (welcome) return card(t.youAreBack)
  if (by === null) return card(t.stopped)
  const who = nameOfWho(s, by, me)
  const title = reason ? `${who} ${t.does[reason]}` : me ? t.youPaused : t.paused(who)
  return card(title, { ...(rewound && reason === 'what' && { text: t.wentBack(time) }), choices, breaks: me ? BREAKS.map((minutes) => ({ id: `break${minutes}`, label: texts.rest.offer(minutes) })) : [] })
}

const nameOfWho = (s: RoomState, by: string, me: boolean): string => (me ? s.profile.name : (s.friends[by]?.name ?? (by.replace(/_+$/, '') || by)))
