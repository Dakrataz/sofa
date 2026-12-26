/** The five characters, from the design. */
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
}

export const looks: readonly [Look, ...Look[]] = [
  { hair: hair.long, hairColor: '#F0447C', skin: '#F3C19B', shirt: '#FFFFFF' },
  { hair: hair.short, hairColor: '#3B1A12', skin: '#E8A77C', shirt: '#2C5BD8' },
  { hair: hair.curly, hairColor: '#F2B01E', skin: '#F3C19B', shirt: '#4A1E3D' },
  { hair: hair.bun, hairColor: '#2C5BD8', skin: '#8D5534', shirt: '#FFD23F' },
  { hair: hair.short, hairColor: '#23131F', skin: '#C98258', shirt: '#1E6B4F', cap: '#D42F4B' },
]
