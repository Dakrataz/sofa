/** What a file name and a few numbers say about a film. */
import { texts } from './texts.ts'

export interface FilmName {
  title: string
  season: number | null
  episode: number | null
}

/** Words in file names that describe the copy, not the film. Everything from the first one on is cut. A year counts,
 *  except when another one follows: "Blade Runner 2049 (2017)". */
const COPY_WORDS =
  /[\s([]+(?:(?:19|20)\d\d(?=[\s)\]]|$)(?![\s)\]([]+(?:19|20)\d\d\b)|\d{3,4}[pi]\b|[48]k\b|uhd\b|blu-?ray|bd(?:rip|remux)?\b|web(?:-?dl|-?rip)?\b|remux|hdr(?:10)?\b|dv\b|hevc|x26[45]|h\.?26[45]|av1\b|10-?bit|multi\b|dual\b|dts|truehd|flac|aac|proper\b|repack\b).*$/i

export function readFilmName(fileName: string): FilmName {
  const bare = fileName.replace(/\.[a-z0-9]{2,4}$/i, '')
  let text = bare.replace(/^(?:\s*\[[^\]]*\])+\s*/, '') // the group in front: [Group]
  if (!/\s/.test(text.trim())) text = text.replace(/[._]+/g, ' ') // Dots.Instead.Of.Spaces
  text = text.replace(/_/g, ' ')

  let season: number | null = null
  let episode: number | null = null
  const cutAt = (match: RegExpExecArray): void => {
    text = text.slice(0, match.index)
  }
  const both = /[\s([-]*\bS(\d{1,2})\s?[ -]?E(\d{1,4})\b/i.exec(text)
  const named = /[\s([,-]*\b(?:episode|ep|folge|e)\.?\s?(\d{1,4})\b/i.exec(text)
  const dashed = /\s+[-–]\s+(\d{1,4})(?:v\d)?(?=\s|$|[([])/.exec(text)
  if (both) {
    season = Number(both[1])
    episode = Number(both[2])
    cutAt(both)
  } else if (named) {
    episode = Number(named[1])
    cutAt(named)
  } else if (dashed) {
    episode = Number(dashed[1])
    cutAt(dashed)
  }
  const title = text.replace(COPY_WORDS, '').replace(/[\s,–-]+$/, '').replace(/\s{2,}/g, ' ').trim()
  return { title: title || bare, season, episode }
}

const VIDEO = /\.(?:mkv|mp4|m4v)$/i

/** Which of these files is the next episode? Of several copies, the one whose name is most like this one. */
export function nextEpisode(fileName: string, others: readonly string[]): string | null {
  const now = readFilmName(fileName)
  if (now.episode === null) return null
  const alike = (other: string): number => {
    const same = (a: string, b: string): number => {
      let n = 0
      while (n < a.length && a[n] === b[n]) n++
      return n
    }
    const turned = (text: string): string => [...text].reverse().join('')
    return same(fileName, other) + same(turned(fileName), turned(other))
  }
  const found = others.filter((other) => {
    const name = readFilmName(other)
    return VIDEO.test(other) && name.episode === (now.episode ?? 0) + 1 && name.season === now.season && name.title.toLowerCase() === now.title.toLowerCase()
  })
  return found.toSorted((a, b) => alike(b) - alike(a) || b.localeCompare(a))[0] ?? null
}

export function episodeText(name: FilmName): string | null {
  if (name.episode === null) return null
  return name.season !== null && name.season > 1
    ? texts.seasonEpisode(name.season, name.episode)
    : texts.episode(name.episode)
}

/** 522 → "08:42", 7322 → "2:02:02" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const two = (n: number): string => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`
}

export function resolutionText(width: number, height: number): string {
  // Films are often cut at the top and bottom, so the width counts too
  if (width >= 3800 || height >= 2100) return '4K'
  if (width >= 2500 || height >= 1400) return '1440p'
  if (width >= 1900 || height >= 1000) return 'Full HD'
  if (width >= 1200 || height >= 700) return 'HD'
  return `${height}p`
}

export function lengthDifference(mine: number, theirs: number): string | null {
  const difference = Math.round(theirs) - Math.round(mine)
  if (Math.abs(difference) < 3) return null // the same limit as Syncplay
  const size = Math.abs(difference)
  const time = size < 90 ? texts.seconds(size) : texts.minutes(Math.round(size / 60))
  return difference > 0 ? texts.status.longer(time) : texts.status.shorter(time)
}
