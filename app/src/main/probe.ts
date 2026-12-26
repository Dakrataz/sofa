/** Asks mpv what a film is, without showing it. The same program that plays it later, so there are no surprises. */
import { execFile } from 'node:child_process'
import { basename } from 'node:path'
import { clock, episodeText, readFilmName, resolutionText } from '../shared/film.ts'
import { texts } from '../shared/texts.ts'
import { log } from './log.ts'
import type { MyVideo } from './room.ts'
import { findMpv } from './settings.ts'

const PATIENCE = 20_000

export async function readVideo(path: string): Promise<MyVideo | 'unreadable' | 'player_missing'> {
  const mpv = findMpv()
  if (!mpv) return 'player_missing'
  const [program = '', ...first] = mpv
  const args = [
    ...first,
    ...['--no-config', '--vo=null', '--ao=null', '--frames=1', '--msg-level=all=error,term-msg=info'],
    '--term-playing-msg=PROBE|${=width}|${=height}|${video-params/gamma}|${=duration}',
    ...['--', path],
  ]
  const output = await new Promise<string>((resolve) => {
    execFile(program, args, { timeout: PATIENCE, windowsHide: true }, (error, stdout, stderr) => {
      if (error) log('problem', `mpv could not read ${path}: ${error.message}\n${stdout}${stderr}`)
      resolve(stdout)
    })
  })
  const found = /^PROBE\|(\d+)\|(\d+)\|([^|]*)\|([\d.]*)/m.exec(output)
  if (!found) return 'unreadable'
  const [, width, height, gamma, duration] = found
  const fileName = basename(path)
  const name = readFilmName(fileName)
  return {
    path,
    fileName,
    duration: Number(duration) || 0,
    place: null,
    next: null,
    video: () => ({
      title: name.title,
      episode: episodeText(name),
      details: texts.details({
        resolution: resolutionText(Number(width), Number(height)),
        hdr: gamma === 'pq' || gamma === 'hlg',
        time: clock(Number(duration)),
      }),
    }),
  }
}
