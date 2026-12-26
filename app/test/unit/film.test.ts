import { describe, expect, it } from 'vitest'
import { clock, episodeText, lengthDifference, readFilmName, resolutionText } from '../../src/shared/film.ts'

describe('film names', () => {
  it.each([
    ['[Group] Harbour of Paper Birds - 04 (2160p) [A1B2C3D4].mkv', 'Harbour of Paper Birds', null, 4],
    ['[Größe] Über den Dächern – 01 (2160p, HDR) 100%.mkv', 'Über den Dächern', null, 1],
    ['Harbour.of.Paper.Birds.S02E04.2160p.WEB-DL.x265-GRP.mkv', 'Harbour of Paper Birds', 2, 4],
    ['Harbour_of_Paper_Birds_-_12v2_[1080p].mkv', 'Harbour of Paper Birds', null, 12],
    ['Paper Birds S01E11.mp4', 'Paper Birds', 1, 11],
    ['Paper Birds Episode 7.mp4', 'Paper Birds', null, 7],
    ['Paper Birds, Folge 7.mkv', 'Paper Birds', null, 7],
    ['The.Lighthouse.2019.2160p.UHD.BluRay.REMUX.HDR.TrueHD.mkv', 'The Lighthouse', null, null],
    ['The Lighthouse (2019) [Remux-2160p].mkv', 'The Lighthouse', null, null],
    ['1917.2019.2160p.BluRay.mkv', '1917', null, null],
    ['Blade Runner 2049 (2017) 4K.mkv', 'Blade Runner 2049', null, null],
    ['Blade.Runner.2049.2017.2160p.UHD.mkv', 'Blade Runner 2049', null, null],
    ['Spider-Man - Homecoming.mkv', 'Spider-Man - Homecoming', null, null],
    ['test.mkv', 'test', null, null],
    ['[1080p].mkv', '[1080p]', null, null],
  ])('%s', (file, title, season, episode) => {
    expect(readFilmName(file)).toEqual({ title, season, episode })
  })

  it('names the season only from the second one on', () => {
    expect(episodeText({ title: '', season: 1, episode: 4 })).toBe('Episode 4')
    expect(episodeText({ title: '', season: 2, episode: 4 })).toBe('Season 2, episode 4')
    expect(episodeText({ title: '', season: null, episode: null })).toBeNull()
  })
})

describe('numbers', () => {
  it('shows times like the design', () => {
    expect([clock(522), clock(1420), clock(7322), clock(-1)]).toEqual(['08:42', '23:40', '2:02:02', '00:00'])
  })
  it('knows cut widescreen films', () => {
    expect([resolutionText(3840, 1600), resolutionText(1920, 800), resolutionText(1280, 720), resolutionText(640, 360)]).toEqual(
      ['4K', 'Full HD', 'HD', '360p'],
    )
  })
  it('says how the length differs', () => {
    expect(lengthDifference(1420, 1444)).toBe('Different file, 24 seconds longer')
    expect(lengthDifference(1420, 1300)).toBe('Different file, 2 minutes shorter')
    expect(lengthDifference(1420, 1421.4)).toBeNull()
  })
})
