/** The five characters, from the design. The film window has the same shapes, in film/scripts/sofa/art.lua. */
const hair = {
  short: 'M24 56 C22 24 42 10 60 10 C78 10 98 24 96 56 C96 78 82 92 60 92 C38 92 24 78 24 56 Z',
  bun: 'M60 14 a15 15 0 1 1 1 0 M24 56 C22 24 42 10 60 10 C78 10 98 24 96 56 C96 78 82 92 60 92 C38 92 24 78 24 56 Z',
  long: 'M22 54 C20 22 40 8 60 8 C80 8 100 22 98 54 L103 106 C90 116 30 116 17 106 Z',
  curly:
    'M30 84 a16 16 0 0 1 -8 -26 a16 16 0 0 1 4 -28 a18 18 0 0 1 24 -18 a18 18 0 0 1 28 2 a17 17 0 0 1 20 20 a16 16 0 0 1 2 28 a16 16 0 0 1 -12 24 a30 18 0 0 1 -58 -2 Z',
}

export interface Look {
  hair: string
  hairColor: string
  skin: string
  shirt: string
  cap?: string
  /** the colours of everything this character can wear, so that it stands out from the hair */
  main: string
  dark: string
  /** the party hat needs another place */
  bun?: boolean
}

export const looks: readonly [Look, ...Look[]] = [
  { hair: hair.long, hairColor: '#F0447C', skin: '#F3C19B', shirt: '#FFFFFF', main: '#FFD23F', dark: '#F2B01E' },
  { hair: hair.short, hairColor: '#3B1A12', skin: '#E8A77C', shirt: '#2C5BD8', main: '#FF5D8F', dark: '#D93A6E' },
  { hair: hair.curly, hairColor: '#F2B01E', skin: '#F3C19B', shirt: '#4A1E3D', main: '#2C5BD8', dark: '#1E3F9E' },
  { hair: hair.bun, hairColor: '#2C5BD8', skin: '#8D5534', shirt: '#FFD23F', main: '#FFD23F', dark: '#F2B01E', bun: true },
  { hair: hair.short, hairColor: '#23131F', skin: '#C98258', shirt: '#1E6B4F', cap: '#D42F4B', main: '#FFFFFF', dark: '#EBD5E4' },
]

export interface Shape {
  d: string
  paint: 'main' | 'dark' | 'white'
  /** the width of a line. Without it the shape is filled */
  line?: number
}

/** What a character can put on, in the order of `wears`. Seen from behind, like everybody on the sofa. */
export const wearables: readonly (readonly Shape[])[] = [
  [],
  [
    { d: 'M16 58 C10 -14 110 -14 104 58', paint: 'main', line: 9 },
    { d: 'M14 42 h1 a9 9 0 0 1 9 9 v18 a9 9 0 0 1 -9 9 h-1 a9 9 0 0 1 -9 -9 v-18 a9 9 0 0 1 9 -9 Z M105 42 h1 a9 9 0 0 1 9 9 v18 a9 9 0 0 1 -9 9 h-1 a9 9 0 0 1 -9 -9 v-18 a9 9 0 0 1 9 -9 Z', paint: 'main' },
    { d: 'M9 50 a4 4 0 0 1 4 4 v12 a4 4 0 0 1 -8 0 v-12 a4 4 0 0 1 4 -4 Z M111 50 a4 4 0 0 1 4 4 v12 a4 4 0 0 1 -8 0 v-12 a4 4 0 0 1 4 -4 Z', paint: 'dark' },
  ],
  [
    { d: 'M60 34 C48 14 24 12 24 24 V44 C24 56 48 54 60 34 Z M60 34 C72 14 96 12 96 24 V44 C96 56 72 54 60 34 Z', paint: 'main' },
    { d: 'M56 34 L34 28 M56 36 L36 42 M64 34 L86 28 M64 36 L84 42', paint: 'dark', line: 4 },
    { d: 'M58 24 h4 a7 7 0 0 1 7 7 v7 a7 7 0 0 1 -7 7 h-4 a7 7 0 0 1 -7 -7 v-7 a7 7 0 0 1 7 -7 Z', paint: 'dark' },
  ],
  [
    { d: 'M36 23.2 L65.9 -12.5 L83.4 30.7 C74.4 36.4 42.8 31.4 36 23.2 Z', paint: 'main' },
    { d: 'M55.5 0 L72.1 2.6 L76 12.3 C67.6 15.1 55.8 13.2 48.7 8 Z M42 16.1 C50.1 23.4 69.9 26.6 79.9 22.1 L83.4 30.7 C74.4 36.4 42.8 31.4 36 23.2 Z', paint: 'dark' },
    { d: 'M59.8 -11.5 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0', paint: 'white' },
  ],
]

const hatBesideBun: readonly Shape[] = [
  { d: 'M61.8 19.6 L103.7 -0.9 L102 45.7 C91.5 47.3 64.7 29.8 61.8 19.6 Z', paint: 'main' },
  { d: 'M89 6.3 L103.1 15.4 L102.7 25.9 C94 25 84 18.5 79.6 10.9 Z M70.2 15.5 C74.6 25.6 91.4 36.4 102.4 36.4 L102 45.7 C91.5 47.3 64.7 29.8 61.8 19.6 Z', paint: 'dark' },
  { d: 'M97.2 0 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0', paint: 'white' },
]

export const HAT = 3
export const wornBy = (look: Look, wears: number): readonly Shape[] => (look.bun && wears === HAT ? hatBesideBun : (wearables[wears] ?? []))

const face = 'M4 24 a20 20 0 1 0 40 0 a20 20 0 1 0 -40 0'

/** 48 x 48. The first shape, one on top of it, sometimes more, and lines. */
export const reactions: readonly { a: string; ac: string; b: string; bc: string; more?: readonly { d: string; colour: string }[]; line?: string }[] = [
  { a: 'M24 42 C4 28 4 8 15 7 C20 7 23 10 24 14 C25 10 28 7 33 7 C44 8 44 28 24 42 Z', ac: '#FF5D8F', b: 'M11 17 a5 5 0 0 1 5 -5', bc: '#FFC1D4' },
  {
    a: face,
    ac: '#FFD23F',
    b: 'M11 26 C18 28 30 28 37 26 C37 36 31 41 24 41 C17 41 11 36 11 26 Z',
    bc: '#8C1730',
    more: [
      { d: 'M11 26 C18 28 30 28 37 26 C37 27.6 36.8 29 36.4 30.3 C30 31.7 18 31.7 11.6 30.3 C11.2 29 11 27.6 11 26 Z', colour: '#FFFFFF' },
      { d: 'M13 20 C13.6 27 12 34 6.5 34 C1 34 0 28 4 24.6 C7 22.4 10 21.4 13 20 Z M35 20 C34.4 27 36 34 41.5 34 C47 34 48 28 44 24.6 C41 22.4 38 21.4 35 20 Z', colour: '#3F7BFF' },
    ],
    line: 'M12 18 C13.5 12.5 18.5 12.5 20 18 M28 18 C29.5 12.5 34.5 12.5 36 18',
  },
  { a: face, ac: '#FFD23F', b: 'M18 32 a6 7 0 1 0 12 0 a6 7 0 1 0 -12 0', bc: '#2A1226', line: 'M16 18 V20 M32 18 V20' },
  { a: face, ac: '#FFD23F', b: 'M11 25 h6 v15 a3 3 0 0 1 -6 0 Z M31 25 h6 v15 a3 3 0 0 1 -6 0 Z', bc: '#3F7BFF', line: 'M10 21 H18 M30 21 H38 M20 36 C22 33 26 33 28 36' },
  {
    a: 'M10 20 H38 L34 45 H14 Z',
    ac: '#D42F4B',
    b: 'M9 20 a6 6 0 0 1 6 -9 a7 7 0 0 1 11 -3 a7 7 0 0 1 9 5 a5 5 0 0 1 4 7 Z M18 21 H22 L23 45 H20 Z M27 21 H31 L29 45 H26 Z',
    bc: '#FFF1C2',
  },
]
