-- Draws flat shapes and text on top of the film. Everything is written in the units of the design; mpv scales it.
-- mpv only understands ASS, the language of subtitles, so the design's SVG paths are translated here.
local mp = require 'mp'

local pen = {}
pen.TEXT, pen.BOLD, pen.TITLE = 'Rounded Mplus 1c Medium', 'Rounded Mplus 1c ExtraBold', 'Dela Gothic One'
-- A font size in ASS is the height of a line, in the design it is the size of the letters
local LINE = { [pen.TEXT] = 1.485, [pen.BOLD] = 1.485, [pen.TITLE] = 1.448 }

local lines = {}

function pen.start() lines = {} end
function pen.result() return table.concat(lines, '\n') end

local function put(line) lines[#lines + 1] = line end
local function n(v) return string.format('%.2f', v) end
local function bgr(c) return '&H' .. c:sub(5, 6) .. c:sub(3, 4) .. c:sub(1, 2) .. '&' end
local function alpha(a) return string.format('\\alpha&H%02X&', math.floor((1 - (a or 1)) * 255 + 0.5)) end

-- An SVG arc as Bézier curves, each at most a quarter of a circle. rx and ry only, the design never turns an ellipse.
local function arc(x, y, rx, ry, large, sweep, ex, ey, curve)
  if x == ex and y == ey then return end
  local dx, dy = (x - ex) / 2, (y - ey) / 2
  local too_small = dx * dx / (rx * rx) + dy * dy / (ry * ry)
  if too_small > 1 then rx, ry = rx * math.sqrt(too_small), ry * math.sqrt(too_small) end
  local a, b = rx * rx * dy * dy, ry * ry * dx * dx
  local r = math.sqrt(math.max(0, (rx * rx * ry * ry - a - b) / (a + b))) * (large == sweep and -1 or 1)
  local px, py = r * rx * dy / ry, -r * ry * dx / rx
  local cx, cy = px + (x + ex) / 2, py + (y + ey) / 2
  local from = math.atan2((dy - py) / ry, (dx - px) / rx)
  local turn = math.atan2((-dy - py) / ry, (-dx - px) / rx) - from
  if sweep == 0 and turn > 0 then turn = turn - 2 * math.pi elseif sweep == 1 and turn < 0 then turn = turn + 2 * math.pi end
  local parts = math.max(1, math.ceil(math.abs(turn) / (math.pi / 2) - 1e-6))
  local part = turn / parts
  local pull = 4 / 3 * math.tan(part / 4)
  for i = 0, parts - 1 do
    local u, v = from + i * part, from + (i + 1) * part
    curve(cx + rx * (math.cos(u) - pull * math.sin(u)), cy + ry * (math.sin(u) + pull * math.cos(u)),
          cx + rx * (math.cos(v) + pull * math.sin(v)), cy + ry * (math.sin(v) - pull * math.cos(v)),
          cx + rx * math.cos(v), cy + ry * math.sin(v))
  end
end

-- An SVG path as a list of strokes. Each has a start and a list of lines {x, y} and curves {x1, y1, x2, y2, x, y}.
local parsed = {}
local function strokes_of(d)
  if parsed[d] then return parsed[d] end
  local words = {}
  for letter, number in d:gmatch('([%a]?)%s*,?%s*(%-?[%d%.]*)') do
    if letter ~= '' then words[#words + 1] = letter end
    if number ~= '' then words[#words + 1] = tonumber(number) end
  end
  local strokes, now = {}, nil
  local i, command, x, y = 1, nil, 0, 0
  local function take() i = i + 1; return words[i - 1] end
  local function line(a, b) x, y = a, b; now[#now + 1] = { a, b } end
  local function curve(...) now[#now + 1] = { ... }; x, y = select(5, ...) end
  while i <= #words do
    if type(words[i]) == 'string' then command = take() end
    local kind = command:upper()
    local bx, by = 0, 0
    if kind ~= command then bx, by = x, y end
    if kind == 'M' then
      x, y = bx + take(), by + take()
      now = { x = x, y = y }
      strokes[#strokes + 1] = now
      command = kind == command and 'L' or 'l'
    elseif kind == 'L' then line(bx + take(), by + take())
    elseif kind == 'H' then line(bx + take(), y)
    elseif kind == 'V' then line(x, by + take())
    elseif kind == 'C' then
      local c = { take(), take(), take(), take(), take(), take() }
      curve(bx + c[1], by + c[2], bx + c[3], by + c[4], bx + c[5], by + c[6])
    elseif kind == 'A' then
      local rx, ry, _, large, sweep, ex, ey = take(), take(), take(), take(), take(), take(), take()
      arc(x, y, rx, ry, large, sweep, bx + ex, by + ey, curve)
    elseif kind == 'Z' then
      if x ~= now.x or y ~= now.y then line(now.x, now.y) end
      if type(words[i]) == 'number' then break end
    else break end
  end
  parsed[d] = strokes
  return strokes
end

-- there_and_back: ASS closes and fills every shape. A line that also runs back has no inside, so only its outline shows.
local function translate(d, ox, oy, scale, there_and_back)
  local out = {}
  local function at(x, y) return n(ox + x * scale) .. ' ' .. n(oy + y * scale) end
  for _, s in ipairs(strokes_of(d)) do
    out[#out + 1] = 'm ' .. at(s.x, s.y)
    for _, p in ipairs(s) do
      out[#out + 1] = p[3] and 'b ' .. at(p[1], p[2]) .. ' ' .. at(p[3], p[4]) .. ' ' .. at(p[5], p[6]) or 'l ' .. at(p[1], p[2])
    end
    if there_and_back then
      for i = #s, 1, -1 do
        local p, before = s[i], s[i - 1]
        local x, y = s.x, s.y
        if before then x, y = before[5] or before[1], before[6] or before[2] end
        out[#out + 1] = p[3] and 'b ' .. at(p[3], p[4]) .. ' ' .. at(p[1], p[2]) .. ' ' .. at(x, y) or 'l ' .. at(x, y)
      end
    end
  end
  return table.concat(out, ' ')
end

-- clip = {x0, y0, x1, y1}: nothing outside of it is drawn
local function clipped(clip)
  return clip and '\\clip(' .. n(clip[1]) .. ',' .. n(clip[2]) .. ',' .. n(clip[3]) .. ',' .. n(clip[4]) .. ')' or ''
end

function pen.fill(d, x, y, scale, colour, more)
  more = more or {}
  put('{\\an7\\pos(0,0)\\shad0\\bord0' .. alpha(more.alpha) .. '\\1c' .. bgr(colour) .. clipped(more.clip) .. '\\p1}'
      .. translate(d, x, y, scale))
end

function pen.line(d, x, y, scale, colour, width, more)
  put('{\\an7\\pos(0,0)\\shad0\\bord' .. n(width * scale / 2) .. alpha(more and more.alpha) .. '\\1c' .. bgr(colour) .. '\\3c' .. bgr(colour)
      .. clipped(more and more.clip) .. '\\p1}' .. translate(d, x, y, scale, true))
end

function pen.box(x, y, w, h, r, colour, more)
  r = math.min(r, w / 2, h / 2)
  local round = string.format(' A%f %f 0 0 1 ', r, r)
  pen.fill(string.format('M%f 0 H%f', r, w - r) .. round .. string.format('%f %f V%f', w, r, h - r) .. round
           .. string.format('%f %f H%f', w - r, h, r) .. round .. string.format('0 %f V%f', h - r, r) .. round .. string.format('%f 0 Z', r),
           x, y, 1, colour, more)
end

-- A box with a line around it. The line is inside, as in the design.
function pen.frame(x, y, w, h, r, colour, line, width)
  pen.box(x, y, w, h, r, line)
  pen.box(x + width, y + width, w - 2 * width, h - 2 * width, math.max(0, math.min(r, h / 2) - width), colour)
end

-- Only the line around a box
function pen.outline(x, y, w, h, r, colour, width)
  r = math.min(r, w / 2, h / 2)
  pen.line(string.format('M%f 0 H%f A%f %f 0 0 1 %f %f V%f A%f %f 0 0 1 %f %f H%f A%f %f 0 0 1 0 %f V%f A%f %f 0 0 1 %f 0 Z',
    r, w - r, r, r, w, r, h - r, r, r, w - r, h, r, r, r, h - r, r, r, r, r), x, y, 1, colour, width)
end

-- Text from people must not be taken for ASS commands
local function plain(s)
  return (s:gsub('[%c]+', ' '):gsub('\\', '\\\226\129\160'):gsub('{', '\\{'))
end

local function style(size, font)
  return '\\q2\\bord0\\shad0\\b0\\fn' .. font .. '\\fs' .. n(size * LINE[font])
end

-- place is the ASS number of the point that x, y means: 4 left, 5 middle, 6 right, 7 top left
function pen.text(s, x, y, size, colour, place, font, more)
  put('{\\an' .. (place or 4) .. '\\pos(' .. n(x) .. ',' .. n(y) .. ')' .. style(size, font or pen.TEXT) .. alpha(more and more.alpha)
      .. clipped(more and more.clip) .. '\\1c' .. bgr(colour) .. '}' .. plain(s))
end

-- Several colours or fonts in one line: { {text, colour, font}, ... }. x, y is its left end, in the middle of its height
function pen.pieces(pieces, x, y, size)
  local s = '{\\an4\\pos(' .. n(x) .. ',' .. n(y) .. ')' .. style(size, pen.TEXT) .. '}'
  for _, p in ipairs(pieces) do s = s .. '{\\fn' .. (p[3] or pen.TEXT) .. '\\1c' .. bgr(p[2]) .. '}' .. plain(p[1]) end
  put(s)
end

-- mpv can say how wide a text is without showing it. The answers are kept, the same words come again and again.
local meter = mp.create_osd_overlay('ass-events')
meter.hidden, meter.compute_bounds = true, true
meter.res_x, meter.res_y = 1280, 720
local widths, known = {}, 0

function pen.width(s, size, font)
  font = font or pen.TEXT
  if s == '' then return 0 end
  -- mpv only measures what fits into its picture. The rest of a long sentence would not count, so take it in pieces
  local cut = #s > 24 and s:sub(1, 24):match('^.*() ')
  if cut and cut > 1 and cut < #s then return pen.width(s:sub(1, cut), size, font) + pen.width(s:sub(cut + 1), size, font) end
  local key = font .. '|' .. s
  if not widths[key] then
    if known > 3000 then widths, known = {}, 0 end
    -- A space at the end has no width for mpv, so put something after it and take that away again
    local function measure(text)
      meter.data = '{\\an7\\pos(0,0)' .. style(40, font) .. '}' .. plain(text)
      local r = meter:update()
      return r and r.x1 and r.x1 > r.x0 and r.x1 or nil
    end
    local w = s:sub(-1) == ' ' and measure(s .. '.')
    if w then w = w - (measure('.') or 0) else w = measure(s) end
    widths[key], known = w or #s * 22, known + 1
  end
  return widths[key] * size / 40
end

local LETTER = '[%z\1-\127\194-\244][\128-\191]*'

-- The text, or its beginning with "…" when there is not enough room
function pen.fit(s, size, room, font)
  if pen.width(s, size, font) <= room then return s end
  local letters = {}
  for letter in s:gmatch(LETTER) do letters[#letters + 1] = letter end
  local low, high = 0, #letters
  while low < high do
    local middle = math.ceil((low + high) / 2)
    if pen.width(table.concat(letters, '', 1, middle) .. '…', size, font) <= room then low = middle else high = middle - 1 end
  end
  return low == 0 and '' or table.concat(letters, '', 1, low):gsub('%s+$', '') .. '…'
end

-- Lines that fit into the room. `used` is taken already at the start of the first one.
function pen.wrap(s, size, room, used, font)
  local rows, row = {}, ''
  used = used or 0
  local function full(text) return pen.width(text, size, font) > room - (#rows == 0 and used or 0) end
  for word in s:gmatch('%S+') do
    local longer = row == '' and word or row .. ' ' .. word
    if not full(longer) then
      row = longer
    else
      if row ~= '' or #rows == 0 and used > 0 then rows[#rows + 1], row = row, '' end
      if not full(word) then
        row = word
      else -- one endless word: cut it anywhere
        for letter in word:gmatch(LETTER) do
          if row ~= '' and full(row .. letter) then rows[#rows + 1], row = row, letter else row = row .. letter end
        end
      end
    end
  end
  rows[#rows + 1] = row
  return rows
end

return pen
