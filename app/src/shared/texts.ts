/** Every sentence people see. Short, friendly, simple English. German comes later, in this file only. */
import type { MainButton, ProblemCode } from './types.ts'

const list = (names: string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

export const texts = {
  app: 'Sofa',

  start: {
    title: 'What are we watching?',
    name: 'Your name',
    room: 'Room',
    newRoom: 'New room',
    look: 'Who are you on the sofa?',
    looks: ['Long pink hair', 'Short brown hair', 'Curly blond hair', 'Blue hair in a bun', 'Red cap'],
    drop: 'Drop your video here',
    choose: 'or click to choose it. MKV and MP4 both work.',
    looking: 'Looking at your video',
    film: (title: string, episode: string | null) =>
      episode ? `${title}, ${episode.charAt(0).toLowerCase()}${episode.slice(1)}` : title,
    go: 'Take a seat',
    going: 'One moment',
    thatIsYou: 'That is you',
    you: 'You',
    hint: {
      stays: 'The video stays on your computer.',
      sameFile: 'Your friends need the same file on their computer.',
      noVideo: 'Pick your video first.',
      noName: 'Tell us your name first.',
      unreadable: 'This video does not open. Try another one.',
    },
  },

  room: {
    label: (room: string) => `Room: ${room}`,
    copy: 'Copy invite',
    copied: 'Invite copied',
    leave: 'Leave',
    otherVideo: 'Choose another video',
    startWithout: (names: string[]) => `Start without ${names.length > 2 ? `${names.length} friends` : list(names)}`,
    carriesOn: (time: string) => `carries on from ${time}`,
    running: 'The film is already running.',
    filmOpen: 'The film is open in its own window.',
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
    watching: 'Watching',
    different: 'Different file',
    hasEpisode: (episode: number) => `Has episode ${episode}`,
    longer: (time: string) => `Different file, ${time} longer`,
    shorter: (time: string) => `Different file, ${time} shorter`,
  },

  note: {
    ended: 'That was it! What is next?',
    closed: 'You closed the film. It is stopped for everyone.',
    left: (name: string) => `${name} left.`,
    lost: (name: string) => `${name} lost connection.`,
    offline: 'Lost the connection. Trying again.',
    reloading: 'Getting your video ready.',
    notCopied: 'That did not work. Please try again.',
  },

  invite: (room: string) => `Come and watch with me! Open Sofa and paste this into "Room":\nRoom: ${room}`,

  problem: {
    retry: 'Try again',
    logs: 'Open log folder',
    back: 'Back',
    no_internet: { title: 'No internet', text: 'Your computer is not online. Check your Wi-Fi or cable, then try again.' },
    server_unreachable: { title: 'Nobody answers', text: 'The place where we all meet is not reachable right now. Try again in a few minutes.' },
    player_missing: { title: 'The film player is missing', text: 'Sofa needs the free player mpv to show films. Install it, then try again.' },
    player_failed: { title: 'The film player stopped', text: 'The film could not be shown. Try again.' },
    file_unreadable: { title: 'This video does not open', text: 'The file is broken or not there any more. Pick another one.' },
  } satisfies Record<ProblemCode, { title: string; text: string }> & Record<'retry' | 'logs' | 'back', string>,

  seconds: (n: number) => (n === 1 ? '1 second' : `${n} seconds`),
  minutes: (n: number) => (n === 1 ? '1 minute' : `${n} minutes`),
  details: (parts: { resolution: string; hdr: boolean; time: string }) =>
    `${parts.resolution}${parts.hdr ? ' HDR' : ''}, ${parts.time}, untouched quality`,
  episode: (n: number) => `Episode ${n}`,
  seasonEpisode: (season: number, n: number) => `Season ${season}, episode ${n}`,
}
