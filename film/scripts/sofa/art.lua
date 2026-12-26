-- Colours, characters and icons, copied from design/prototype-source.dc.html.
-- The characters are also in app/src/renderer/src/looks.ts. A test checks that both are the same.
local art = {}

art.ink, art.plum, art.plum_light, art.night = '2A1226', '4A1E3D', '6E3560', '1C0A19'
art.orange, art.yellow, art.yellow_dark = 'FF8A4C', 'FFD23F', 'D99A00'
art.white, art.mist, art.soft = 'FFFFFF', 'EBD5E4', '6B4660'
art.grey, art.bad, art.focus = '8A7A86', 'A3203A', '4F82FF'

local short = 'M24 56 C22 24 42 10 60 10 C78 10 98 24 96 56 C96 78 82 92 60 92 C38 92 24 78 24 56 Z'
art.looks = {
  { hair = 'M22 54 C20 22 40 8 60 8 C80 8 100 22 98 54 L103 106 C90 116 30 116 17 106 Z', colour = 'F0447C', skin = 'F3C19B', shirt = 'FFFFFF' },
  { hair = short, colour = '3B1A12', skin = 'E8A77C', shirt = '2C5BD8' },
  { hair = 'M30 84 a16 16 0 0 1 -8 -26 a16 16 0 0 1 4 -28 a18 18 0 0 1 24 -18 a18 18 0 0 1 28 2 a17 17 0 0 1 20 20 a16 16 0 0 1 2 28 a16 16 0 0 1 -12 24 a30 18 0 0 1 -58 -2 Z',
    colour = 'F2B01E', skin = 'F3C19B', shirt = '4A1E3D' },
  { hair = 'M60 14 a15 15 0 1 1 1 0 M24 56 C22 24 42 10 60 10 C78 10 98 24 96 56 C96 78 82 92 60 92 C38 92 24 78 24 56 Z',
    colour = '2C5BD8', skin = '8D5534', shirt = 'FFD23F' },
  { hair = short, colour = '23131F', skin = 'C98258', shirt = '1E6B4F', cap = 'D42F4B' },
}
art.cap = 'M22 54 C20 22 42 7 60 7 C78 7 100 22 98 54 C80 47 40 47 22 54 Z'
art.shoulders = 'M10 130 C10 104 34 96 60 96 C86 96 110 104 110 130 Z'
art.head = 'M48 80 H72 V104 H48 Z M14 60 a8 9 0 1 0 16 0 a8 9 0 1 0 -16 0 M90 60 a8 9 0 1 0 16 0 a8 9 0 1 0 -16 0'

local face = 'M4 24 a20 20 0 1 0 40 0 a20 20 0 1 0 -40 0'
art.reactions = {
  { a = 'M24 42 C4 28 4 8 15 7 C20 7 23 10 24 14 C25 10 28 7 33 7 C44 8 44 28 24 42 Z', ac = 'FF5D8F', b = 'M11 17 a5 5 0 0 1 5 -5', bc = 'FFC1D4' },
  { a = face, ac = 'FFD23F', b = 'M12 26 H36 C35 37 13 37 12 26 Z', bc = 'D42F4B', line = 'M12 19 L18 16 M36 19 L30 16 M12 26 H36' },
  { a = face, ac = 'FFD23F', b = 'M18 32 a6 7 0 1 0 12 0 a6 7 0 1 0 -12 0', bc = '2A1226', line = 'M16 18 V20 M32 18 V20' },
  { a = face, ac = 'FFD23F', b = 'M11 25 h6 v15 a3 3 0 0 1 -6 0 Z M31 25 h6 v15 a3 3 0 0 1 -6 0 Z', bc = '3F7BFF', line = 'M10 21 H18 M30 21 H38 M20 36 C22 33 26 33 28 36' },
  { a = 'M10 20 H38 L34 45 H14 Z', ac = 'D42F4B',
    b = 'M9 20 a6 6 0 0 1 6 -9 a7 7 0 0 1 11 -3 a7 7 0 0 1 9 5 a5 5 0 0 1 4 7 Z M18 21 H22 L23 45 H20 Z M27 21 H31 L29 45 H26 Z', bc = 'FFF1C2' },
}

art.icons = {
  back = 'M15 5 L8 12 L15 19',
  play = 'M7 4 L20 12 L7 20 Z',
  pause = 'M6 4 H10 V20 H6 Z M14 4 H18 V20 H14 Z',
  send = 'M3 20 L22 12 L3 4 L6 11 L14 12 L6 13 Z',
  sound = 'M4 9 V15 H8 L13 19 V5 L8 9 Z M17 9 C18.5 10.5 18.5 13.5 17 15 M19.5 6.5 C22.5 9.5 22.5 14.5 19.5 17.5',
  muted = 'M4 9 V15 H8 L13 19 V5 L8 9 Z M17 9 L22 15 M22 9 L17 15',
  subtitles = 'M3 5 H21 V19 H3 Z M7 11 H11 M14 11 H17 M7 15 H14',
  language = 'M4 5 H20 V16 H11 L7 20 V16 H4 Z M8 10.5 H16',
  chat = 'M12 4 C17 4 21 7 21 11.5 C21 16 17 19 12 19 L6 21 L6.5 17.5 C4.3 16 3 14 3 11.5 C3 7 7 4 12 4 Z',
  window = 'M9 4 V9 H4 M15 4 V9 H20 M9 20 V15 H4 M15 20 V15 H20',
  fullscreen = 'M4 9 V4 H9 M20 9 V4 H15 M4 15 V20 H9 M20 15 V20 H15',
}

-- "Theo lost connection": two cables that came apart, 548 x 116
art.cable = {
  { line = 'M0 96 C60 96 84 52 142 52 H196', colour = '4A1E3D', width = 12 },
  { fill = 'M196 28 H232 C250 28 256 40 256 52 C256 64 250 76 232 76 H196 Z', colour = '4A1E3D' },
  { fill = 'M254 38 H276 V46 H254 Z M254 58 H276 V66 H254 Z', colour = '8A6A80' },
  { line = 'M548 30 C500 30 470 84 420 84 H372', colour = 'FF8A4C', width = 12 },
  { fill = 'M372 60 H336 C318 60 312 72 312 84 C312 96 318 108 336 108 H372 Z', colour = 'FF8A4C' },
  { line = 'M284 20 L278 4 M298 24 L306 10 M306 40 L322 36', colour = 'FFD23F', width = 7 },
}

return art
