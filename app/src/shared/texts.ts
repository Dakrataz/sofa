/** Every sentence people see. Short, friendly, simple English. The same in German is in texts.de.ts. */
import { german } from './texts.de.ts'
import type { Language, MainButton, ProblemCode, Reason, Wish } from './types.ts'

const list = (names: string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

const english = {
  app: 'Sofa',

  start: {
    title: 'What are we watching?',
    titleAlone: 'What are you watching?',
    who: 'Who is watching?',
    friends: 'With friends',
    alone: 'Just me',
    name: 'Your name',
    room: 'Room',
    newRoom: 'New room',
    easy: 'Easy to guess. "New room" makes a secret one.',
    look: 'Who are you on the sofa?',
    looks: ['Long pink hair', 'Short brown hair', 'Curly blond hair', 'Blue hair in a bun', 'Red cap'],
    wear: 'Put something on',
    /** the first one is "nothing" */
    wears: ['', 'Headphones', 'Bow', 'Party hat'],
    drop: 'Drop your video here',
    choose: 'or click to choose it. MKV and MP4 both work.',
    looking: 'Looking at your video',
    film: (title: string, episode: string | null) =>
      episode ? `${title}, ${episode.charAt(0).toLowerCase()}${episode.slice(1)}` : title,
    go: 'Take a seat',
    watch: 'Watch now',
    going: 'One moment',
    thatIsYou: 'That is you',
    you: 'You',
    newSofa: (version: string) => `A new Sofa is here: ${version}`,
    getIt: 'Get it',
    hint: {
      stays: 'The video stays on your computer.',
      sameFile: 'Your friends need the same file on their computer.',
      alone: 'Nobody else is there, and you need no internet.',
      noVideo: 'Pick your video first.',
      noName: 'Tell us your name first.',
      unreadable: 'This video does not open. Try another one.',
      invited: 'You are invited! Now pick your video.',
    },
  },

  themes: {
    label: 'Where are we?',
    names: ['Orange living room', 'Rainy apartment', 'Cinema', 'Cozy cabin'],
  },

  settings: {
    label: 'Settings',
    light: 'Help a slow computer',
    lightHint: 'Nothing moves any more, and the film is easier to play. Only for you.',
    language: 'Language',
    report: 'Save a report',
    reportHint: 'If something goes wrong. Without names, room, chat and films.',
    reportSaved: 'Saved. It is in your downloads.',
    reportFailed: 'That did not work. Please try again.',
  },

  /** in the order of the reactions */
  reactions: { label: 'React', names: ['Heart', 'Laughing', 'Surprised', 'Crying', 'Popcorn'] },

  room: {
    label: (room: string) => `Room: ${room}`,
    copy: 'Copy invite',
    copied: 'Invite copied',
    leave: 'Leave',
    otherVideo: 'Choose another video',
    startWithout: (names: string[]) => `Start without ${names.length > 2 ? `${names.length} friends` : list(names)}`,
    carriesOn: (time: string) => `carries on from ${time}`,
    startOver: 'Start from the beginning',
    running: 'The film is already running.',
    filmOpen: 'The film is open in its own window.',
    lonely: 'Only you are here right now. Your friends need Sofa 1.0 or newer.',
  },

  button: {
    ready: 'I am ready',
    undo: 'Waiting',
    start: 'Start for everyone',
    join: 'Join the film',
    show: 'Show the film',
  } satisfies Record<MainButton, string>,

  status: {
    looking: 'Looking for the file',
    notReady: 'Not ready yet',
    ready: 'Ready',
    joined: 'Just joined',
    asleep: 'Asleep',
    watching: 'Watching',
    different: 'Different file',
    hasEpisode: (episode: number) => `Has episode ${episode}`,
    longer: (time: string) => `Different file, ${time} longer`,
    shorter: (time: string) => `Different file, ${time} shorter`,
    older: 'Older Sofa',
  },

  note: {
    ended: 'That was it! What is next?',
    closed: 'You closed the film. It is stopped for everyone.',
    closedAlone: 'Your film waits for you here.',
    left: (name: string) => `${name} left.`,
    lost: (name: string) => `${name} lost connection.`,
    offline: 'Lost the connection. Trying again.',
    reloading: 'Getting your video ready.',
    notCopied: 'That did not work. Please try again.',
  },

  /** A break with a countdown */
  rest: {
    title: 'Short break',
    over: 'The break is over',
    offer: (minutes: number) => `${minutes} minute break`,
    back: 'I am back',
    less: 'One minute less',
    more: 'One minute more',
    /** after a name */
    longer: 'made the break longer',
    shorter: 'made the break shorter',
  },

  poke: {
    short: 'Poke',
    label: (name: string) => `Poke ${name}`,
    you: (name: string) => `${name} pokes you!`,
    friend: (name: string, whom: string) => `${name} pokes ${whom}.`,
  },

  /** Somebody clicked on an invite while they already sit somewhere else */
  invited: {
    title: 'Go to the other room?',
    text: (there: string, here: string) => `You are invited to "${there}". Right now you are in "${here}".`,
    titleAlone: 'Go to your friends?',
    textAlone: (there: string) => `You are invited to "${there}".`,
    go: 'Go there',
    stay: 'Stay here',
  },

  /** After an episode */
  more: {
    title: 'One more?',
    ready: (episode: string) => `${episode} is ready.`,
    missing: (names: string[]) => `${list(names)} ${names.length > 1 ? "don't" : "doesn't"} have it yet.`,
    notHere: (episode: string) => `${episode} is not in your folder.`,
    find: 'Find it',
    wrong: (has: number, wanted: number) => `That is episode ${has}. We need episode ${wanted}.`,
    answers: { more: 'One more', break: 'Short break', enough: 'Enough for today' } satisfies Record<Wish, string>,
    secret: 'Nobody sees what you pick.',
    waiting: 'Waiting for the others. You can still change your mind.',
    next: (episode: string) => `One more! Now comes ${episode.charAt(0).toLowerCase()}${episode.slice(1)}.`,
    pause: 'Short break! Press "I am ready" when you are back.',
    enough: 'Enough for today. Good night!',
  },

  /** On top of the film. In `words`, %d is a number that the film window fills in. */
  film: {
    words: {
      write: 'Write to everyone',
      sound: 'Sound',
      muted: 'Muted',
      subtitles: 'Subtitles',
      language: 'Language',
      chat: 'Chat',
      window: 'Window',
      fullscreen: 'Full screen',
      off: 'Off',
      onlyYou: 'Only changes it for you.',
      more: 'More (%d of %d)',
      track: 'Track %d',
      signs: 'only signs',
      volume: 'Volume %d',
      skipOpening: 'Skip the opening',
      skipEnding: 'Skip the ending',
    },
    offline: 'Offline',
    stoppedAt: (time: string) => `The film is stopped for everyone at ${time}.`,
    wentBack: (time: string) => `We went back a little. The film waits at ${time}.`,
    youPaused: 'You paused for everyone',
    paused: (name: string) => `${name} paused for everyone`,
    stopped: 'The film is stopped',
    carryOn: 'Carry on together',
    reasons: { snacks: 'Snacks', toilet: 'Toilet break', phone: 'Phone call', what: 'Wait, what happened?' },
    /** after a name */
    does: {
      snacks: 'is getting snacks',
      toilet: 'is on the toilet',
      phone: 'is on the phone',
      what: 'is confused',
      sofa: 'went back to the sofa',
    } satisfies Record<Reason, string>,
    lost: (names: string[]) => `${list(names)} lost connection`,
    waitFor: (names: string[]) => `Wait for ${names.length > 2 ? 'them' : list(names)}`,
    waiting: (names: string[]) => `Waiting for ${names.length > 2 ? 'them' : list(names)}`,
    without: (names: string[]) => `Watch without ${names.length > 2 ? 'them' : list(names)}`,
    back: (names: string[]) => `${list(names)} ${names.length > 1 ? 'are' : 'is'} back`,
    left: (names: string[]) => `${list(names)} left the film`,
    youLost: 'You lost connection',
    tryingAgain: (time: string) => `We are trying to get you back. Your film waits at ${time}.`,
    youAreBack: 'You are back',
    jumped: (time: string) => `jumped to ${time}`,
    isHere: 'is here',
    isBack: 'is back',
  },

  // Sofa finds the room in the last line, also the old ones that don't know the link
  invite: (room: string, link: string) => `Come and watch with me! Click here:\n${link}\n\nOr open Sofa and paste this into "Room":\nRoom: ${room}`,

  problem: {
    retry: 'Try again',
    logs: 'Open log folder',
    back: 'Back',
    no_internet: { title: 'No internet', text: 'Your computer is not online. Check your Wi-Fi or cable, then try again.' },
    server_unreachable: { title: 'Nobody answers', text: 'The place where we all meet is not reachable right now. Try again in a few minutes.' },
    player_missing: { title: 'The film player is missing', text: 'Sofa needs the free player mpv to show films. Install it, then try again.' },
    /** Linux has a place to look for it */
    playerForLinux: 'Sofa needs the free player mpv to show films. Look for "mpv" in your software store and install it. Then try again.',
    player_failed: { title: 'The film player stopped', text: 'The film could not be shown. Try again.' },
    file_unreadable: { title: 'This video does not open', text: 'The file is broken or not there any more. Pick another one.' },
  } satisfies Record<ProblemCode, { title: string; text: string }> & Record<'retry' | 'logs' | 'back' | 'playerForLinux', string>,

  seconds: (n: number) => (n === 1 ? '1 second' : `${n} seconds`),
  minutes: (n: number) => (n === 1 ? '1 minute' : `${n} minutes`),
  details: (parts: { resolution: string; hdr: boolean; time: string }) =>
    `${parts.resolution}${parts.hdr ? ' HDR' : ''}, ${parts.time}, untouched quality`,
  episode: (n: number) => `Episode ${n}`,
  seasonEpisode: (season: number, n: number) => `Season ${season}, episode ${n}`,
}

export type Texts = typeof english

/** Read it when a sentence is needed, and don't keep a part of it at the top of a file: `speak` changes it at the start. */
export let texts: Texts = english

export function speak(language: Language): void {
  texts = language === 'de' ? german : english
}

/** The computer's languages, the most important one first */
/** Each one in its own language, so everybody finds theirs */
export const LANGUAGES: readonly [Language, string][] = [
  ['de', 'Deutsch'],
  ['en', 'English'],
]

export const languageOf = (preferred: readonly string[]): Language => (/^de\b/i.test(preferred.find((name) => /^(?:de|en)\b/i.test(name)) ?? '') ? 'de' : 'en')
