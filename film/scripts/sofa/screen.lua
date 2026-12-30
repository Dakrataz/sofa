-- Draws the whole screen from two tables: S.app is what the app says, the rest of S is what happens in this window.
-- Drawing also collects everything that can be pressed.
local mp = require 'mp'
local pen = require 'pen'
local art = require 'art'
local tracks = require 'tracks'

local screen = { hits = {} }
local BAR, EDGE = 146, 22
local MENU_ROW = 54

local W, H = 0, 0

function screen.clock(seconds)
  local s = math.max(0, math.floor(seconds or 0))
  local h = math.floor(s / 3600)
  if h > 0 then return string.format('%d:%02d:%02d', h, math.floor(s / 60) % 60, s % 60) end
  return string.format('%02d:%02d', math.floor(s / 60), s % 60)
end

-- What is under this point? The last thing drawn is on top.
function screen.at(x, y)
  for i = #screen.hits, 1, -1 do
    local h = screen.hits[i]
    if x >= h.x and x < h.x + h.w and y >= h.y and y < h.y + h.h then return h end
  end
end

-- Something to press. Without `press` it only keeps clicks away from the film. Returns true when it should light up.
local function hit(S, name, x, y, w, h, r, press, more)
  local new = { name = name, x = x, y = y, w = w, h = h, r = r, press = press }
  for k, v in pairs(more or {}) do new[k] = v end
  screen.hits[#screen.hits + 1] = new
  return press ~= nil and S.hover == name
end

local function character(look, wears, x, y, scale, more)
  local l = art.looks[(look or 0) + 1] or art.looks[1]
  pen.fill(art.shoulders, x, y, scale, l.shirt, more)
  pen.fill(art.head, x, y, scale, l.skin, more)
  pen.fill(l.hair, x, y, scale, l.colour, more)
  if l.cap then pen.fill(art.cap, x, y, scale, l.cap, more) end
  local worn = l.bun and wears == art.hat and art.hat_beside_bun or art.wearables[wears or 0] or {}
  for _, s in ipairs(worn) do
    local colour = l[s.paint] or art.white
    if s.line then pen.line(s.d, x, y, scale, colour, s.line, more) else pen.fill(s.d, x, y, scale, colour, more) end
  end
end

function screen.reaction(kind, x, y, scale, more)
  local r = art.reactions[kind]
  if not r then return end
  pen.fill(r.a, x, y, scale, r.ac, more)
  if r.b then pen.fill(r.b, x, y, scale, r.bc, more) end
  for _, s in ipairs(r.more or {}) do pen.fill(s.d, x, y, scale, s.colour, more) end
  if r.line then pen.line(r.line, x, y, scale, art.ink, 3, more) end
end

-- The film in pieces, one for each chapter
local function chapters(S)
  local list, length = {}, S.duration or 0
  if length <= 0 then return list end
  for _, c in ipairs(S.chapters or {}) do
    if c.time < length - 0.5 then
      if #list == 0 and c.time > 0.5 then list[1] = { from = 0, title = '' } end
      list[#list + 1] = { from = math.max(0, c.time), title = c.title or '' }
    end
  end
  if #list == 0 or #list > 40 then list = { { from = 0, title = '' } } end
  for i, c in ipairs(list) do c.to = list[i + 1] and list[i + 1].from or length end
  return list
end

local function timeline(S, y, act)
  local list = chapters(S)
  local at = S.drag_time or S.time or 0
  pen.text(screen.clock(at), EDGE, y + 12, 16, art.white, 4, pen.BOLD)
  pen.text(screen.clock(S.duration), W - EDGE, y + 12, 16, art.white, 6, pen.BOLD)
  if #list == 0 then return end
  local side = EDGE + 14 + math.max(48, pen.width(screen.clock(S.duration), 16, pen.BOLD))
  local gap = 5
  local room = W - 2 * side - gap * (#list - 1)
  local x = side
  for _, c in ipairs(list) do
    c.x, c.w = x, room * (c.to - c.from) / S.duration
    pen.box(x, y + 4, c.w, 16, 8, art.plum_light)
    local done = math.max(0, math.min(1, (at - c.from) / (c.to - c.from)))
    if done > 0 then pen.box(x, y + 4, c.w, 16, 8, art.orange, { clip = { x, y, x + c.w * done, y + 24 } }) end
    if c.title ~= '' and c.w > 24 then
      pen.text(pen.fit(c.title, 14, c.w, pen.BOLD), x, y + 34, 14, art.mist, 4, pen.BOLD)
    end
    x = x + c.w + gap
  end
  local function time_at(px)
    for i, c in ipairs(list) do
      if px < c.x + c.w or i == #list then return c.from + math.max(0, math.min(1, (px - c.x) / c.w)) * (c.to - c.from) end
      if px < c.x + c.w + gap then return c.to end
    end
  end
  hit(S, 'timeline', side, y - 8, W - 2 * side, 52, 8, act.can_move and function() end or nil, { time_at = act.can_move and time_at or nil })
  if act.can_move and (S.hover == 'timeline' or S.drag_time) then
    local px = math.max(side, math.min(W - side, S.mouse_x))
    local label = screen.clock(time_at(px))
    local w = pen.width(label, 16, pen.BOLD) + 24
    local bx = math.max(EDGE, math.min(W - EDGE - w, px - w / 2))
    pen.box(px - 2, y, 4, 24, 2, art.white)
    -- drawn last: it lies on top of the chat and the card
    return function()
      pen.frame(bx, y - 46, w, 34, 12, art.white, art.plum, 2)
      pen.text(label, bx + w / 2, y - 29, 16, art.ink, 5, pen.BOLD)
    end
  end
end

local function controls(S, act)
  local app, words = S.app, S.app.words
  local y = H - BAR
  pen.fill(string.format('M0 0 H%f V%f H0 Z', W, BAR), 0, y, 1, art.ink)
  hit(S, 'bar', 0, y, W, BAR, 0)
  local bubble = timeline(S, y + 14, act)

  -- Who watches alone has nobody to show them to
  local reactions = app.solo and 0 or #art.reactions
  for i = 1, reactions do
    local x, tired = EDGE + (i - 1) * 56, not app.online or S.now < (S.react_until or 0)
    local on = hit(S, 'react' .. i, x, y + 78, 50, 50, 14, app.online and act.react(i) or nil)
    pen.box(x, y + 78, 50, 50, 14, on and not tired and art.plum_light or art.plum)
    screen.reaction(i, x + 6, y + 84, 38 / 48, { alpha = tired and 0.4 or 1 })
  end

  local tools = {
    { 'fullscreen', S.fullscreen and words.window or words.fullscreen, S.fullscreen and art.icons.window or art.icons.fullscreen, false, act.fullscreen },
    { 'chat', words.chat, art.icons.chat, S.chat_open and not S.menu, act.chat },
    { 'audio', words.language, art.icons.language, S.menu == 'audio', function() act.menu('audio') end },
    { 'sub', words.subtitles, art.icons.subtitles, S.menu == 'sub', function() act.menu('sub') end },
    { 'sound', S.muted and words.muted or words.sound, S.muted and art.icons.muted or art.icons.sound, S.muted, act.mute },
  }
  if app.solo then table.remove(tools, 2) end -- the chat
  local right = W - EDGE
  for _, t in ipairs(tools) do
    local w = math.max(70, pen.width(t[2], 14, pen.BOLD) + 16)
    local x = right - w
    local light = hit(S, t[1], x, y + 74, w, 58, 14, t[5])
    local ink = t[4] and art.ink or art.white
    pen.box(x, y + 74, w, 58, 14, t[4] and art.white or light and art.plum_light or art.plum)
    pen.line(t[3], x + w / 2 - 12, y + 81, 1, ink, 2.4)
    pen.text(t[2], x + w / 2, y + 118, 14, ink, 5, pen.BOLD)
    right = x - 6
  end

  -- In the middle, or in a narrow window between the reactions and the buttons on the right
  local middle = math.max(EDGE + reactions * 56 + 104, math.min(W / 2, right - 104))
  local dim = { alpha = act.can_move and 1 or 0.4 }
  for _, b in ipairs { { 'less', -102, '−10', -10 }, { 'more', 46, '+10', 10 } } do
    local x = middle + b[2]
    local on = hit(S, b[1], x, y + 75, 56, 56, 28, act.can_move and function() act.jump(b[4]) end or nil)
    pen.box(x, y + 75, 56, 56, 28, on and art.plum_light or art.plum)
    pen.text(b[3], x + 28, y + 103, 17, art.white, 5, pen.BOLD, dim)
  end
  local on = hit(S, 'play', middle - 34, y + 69, 68, 68, 34, act.can_move and act.play or nil)
  pen.box(middle - 34, y + 69, 68, 68, 34, on and 'FFE07A' or art.yellow, dim)
  pen.fill(S.paused and art.icons.play or art.icons.pause, middle - 19, y + 84, 38 / 24, art.ink)
  return bubble
end

local function top(S, act)
  local people = S.app.people or {}
  local fits = math.max(1, math.floor((W - 2 * EDGE - 300) / 92))
  local shown = math.min(#people, fits)
  local more = #people - shown
  if more > 0 then more = more + 1 end -- the last place says how many are not shown
  local x = W - EDGE - shown * 92 + 8
  local left = x
  for i = 1, shown do
    local p = people[i]
    if more > 0 and i == shown then
      pen.box(x, 12, 84, 83, 16, art.ink)
      pen.text('+' .. more, x + 42, 53, 26, art.white, 5, pen.BOLD)
      break
    end
    pen.box(x, 12, 84, 83, 16, p.away and art.grey or art.orange)
    character(p.look, p.wears, x + 16, 23, 52 / 120, { alpha = p.away and 0.35 or 1, clip = { x, 12, x + 84, 71 } })
    pen.box(x, 71, 84, 24, 16, p.away and art.bad or art.ink)
    pen.fill('M0 0 H84 V12 H0 Z', x, 71, 1, p.away and art.bad or art.ink)
    pen.text(pen.fit(p.plate, 14, 76, pen.BOLD), x + 42, 82, 14, art.white, 5, pen.BOLD)
    x = x + 92
  end

  local room = left - 20 - EDGE - 68 - 20
  local title = pen.fit(S.app.title or '', 18, room, pen.BOLD)
  local episode = S.app.episode or ''
  local w = 68 + math.max(pen.width(title, 18, pen.BOLD), pen.width(episode, 14)) + 20
  pen.box(EDGE, 12, w, 62, 16, art.ink)
  local on = hit(S, 'back', EDGE + 8, 20, 46, 46, 12, act.back)
  pen.box(EDGE + 8, 20, 46, 46, 12, on and art.plum_light or art.plum)
  pen.line(art.icons.back, EDGE + 19, 31, 1, art.white, 3)
  pen.text(title, EDGE + 68, episode == '' and 43 or 34, 18, art.white, 4, pen.BOLD)
  if episode ~= '' then pen.text(episode, EDGE + 68, 57, 14, art.mist) end
end

-- What people wrote, the newest at the bottom. Without the controls only what just arrived.
local function chat(S, act, awake)
  local width = 300
  local x, y = W - EDGE - width, H - BAR - 14
  if awake then
    y = y - 48
    local ready = S.typing
    hit(S, 'write', x, y, width - 54, 48, 14, act.write)
    pen.box(x, y, width - 54, 48, 14, art.white)
    if ready then pen.frame(x - 5, y - 5, width - 44, 58, 19, art.white, art.focus, 3) end
    local room = width - 54 - 28
    if S.draft == '' and not ready then
      pen.text(S.app.words.write, x + 14, y + 24, 16, art.soft, 4, pen.BOLD)
    else
      local before, after = S.draft:sub(1, S.cursor), S.draft:sub(S.cursor + 1)
      while pen.width(before, 16, pen.BOLD) > room do before = before:gsub('^[%z\1-\127\194-\244][\128-\191]*', '') end
      local cursor = pen.width(before, 16, pen.BOLD)
      pen.text(before .. after, x + 14, y + 24, 16, art.ink, 4, pen.BOLD, { clip = { x + 14, y, x + 16 + room, y + 48 } })
      if ready then pen.box(x + 14 + cursor + 1, y + 13, 2, 22, 1, art.focus) end
    end
    local on = hit(S, 'send', x + width - 48, y, 48, 48, 14, S.app.online and act.send or nil)
    pen.box(x + width - 48, y, 48, 48, 14, on and 'FFE07A' or art.yellow, { alpha = S.app.online and 1 or 0.4 })
    pen.fill(art.icons.send, x + width - 36, y + 12, 1, art.ink)
    y = y - 6
  end
  for i = #S.app.chat, 1, -1 do
    local m = S.app.chat[i]
    if awake or S.now < (S.heard[m.n] or 0) + 6 then
      local name = m.who .. ' '
      local used = pen.width(name, 16, pen.BOLD)
      local rows = pen.wrap(m.text, 16, width - 28, used)
      local w = 0
      for r, row in ipairs(rows) do w = math.max(w, pen.width(row, 16) + (r == 1 and used or 0)) end
      local h = #rows * 22 + 15
      if y - h < 104 then break end
      y = y - h
      pen.box(x, y, w + 28, h, 14, art.ink)
      for r, row in ipairs(rows) do
        local ry = y + 7 + (r - 0.5) * 22
        pen.pieces(r == 1 and { { name, m.ink, pen.BOLD }, { row, art.white } } or { { row, art.white } }, x + 14, ry, 16)
      end
      y = y - 6
    end
  end
end

local function menu(S, act)
  local words = S.app.words
  local options = tracks.options(S.menu, S.tracks, S.app)
  local fits = math.max(2, math.floor((H - BAR - 10 - 104 - 96) / MENU_ROW))
  local pages = math.ceil(#options / fits)
  if pages > 1 then fits = fits - 1; pages = math.ceil(#options / fits) end
  S.page = (S.page - 1) % pages + 1
  local first = (S.page - 1) * fits + 1
  local rows = math.min(fits, #options - first + 1)
  local w = 300
  local h = 18 + 28 + 8 + (rows + (pages > 1 and 1 or 0)) * MENU_ROW + (S.app.solo and 10 or 20 + 14)
  local x, y = W - EDGE - w, H - BAR - 10 - h
  hit(S, 'menu', x, y, w, h, 20)
  pen.box(x, y + 8, w, h, 20, art.night)
  pen.box(x, y, w, h, 20, art.white)
  pen.text(S.menu == 'sub' and words.subtitles or words.language, x + 18, y + 32, 20, art.ink, 4, pen.BOLD)
  y = y + 54
  local function row(name, label, on, press)
    local light = hit(S, name, x + 18, y, w - 36, 46, 14, press)
    pen.frame(x + 18, y, w - 36, 46, 14, on and art.plum or light and 'FFE3D3' or art.white, art.plum, 2)
    pen.text(pen.fit(label, 16, w - 36 - 32, pen.BOLD), x + 34, y + 23, 16, on and art.white or art.ink, 4, pen.BOLD)
    y = y + MENU_ROW
  end
  for i = first, first + rows - 1 do
    local o = options[i]
    row('option' .. i, o.label, o.on, function() act.choose(S.menu, o) end)
  end
  if pages > 1 then row('page', string.format(words.more, S.page, pages), false, function() S.page = S.page + 1 end) end
  if not S.app.solo then pen.text(words.onlyYou, x + 18, y + 8, 14, art.ink) end
end

-- Text and buttons one below the other. Built twice: once to know the height, once to draw.
local function card(S, act, side)
  local c = S.app.card
  local w = math.min(520, W - 32)
  local inside = w - 52
  local x = math.max(16, math.min((W - w) / 2, W - EDGE - side - 16 - w))
  local function build(y, draw)
    if c.picture == 'cable' then
      local scale = inside / 548
      if draw then
        for _, p in ipairs(art.cable) do
          if p.line then pen.line(p.line, x + 26, y + 18, scale, p.colour, p.width) else pen.fill(p.fill, x + 26, y + 18, scale, p.colour) end
        end
      end
      y = y + 18 + 116 * scale + 6
    else
      y = y + 22
    end
    local size = c.picture and 32 or 28
    for _, line in ipairs(pen.wrap(c.title, size, inside, 0, pen.TITLE)) do
      if draw then pen.text(line, x + 26, y + size * 0.575, size, art.ink, 4, pen.TITLE) end
      y = y + size * 1.15
    end
    y = y + 6
    for _, line in ipairs(pen.wrap(c.text, 16, inside)) do
      if draw then pen.text(line, x + 26, y + 11, 16, art.ink) end
      y = y + 22
    end
    local function row(list, height, gap, padding, size_of, paint)
      if not list or #list == 0 then return end
      y = y + (list == c.breaks and 8 or list == c.buttons and c.picture and 18 or 14)
      local px = x + 26
      for i, b in ipairs(list) do
        local bw = math.min(inside, pen.width(b.label, size_of(b), pen.BOLD) + 2 * padding(b))
        if i > 1 and px + bw > x + 26 + inside then px, y = x + 26, y + height + gap end
        if draw then paint(b, px, y, bw) end
        px = px + bw + gap
      end
      y = y + height
    end
    local function pill(b, px, py, bw)
      local on = hit(S, 'card:' .. b.id, px, py, bw, 44, 22, function() act.card(b.id) end)
      pen.frame(px, py, bw, 44, 22, b.on and art.plum or on and 'FFE3D3' or art.white, art.plum, 2)
      pen.text(b.label, px + bw / 2, py + 22, 16, b.on and art.white or art.ink, 5, pen.BOLD)
    end
    -- How long the break still takes, with a minute less and a minute more
    if c.rest then
      y = y + 12
      if draw then
        for _, b in ipairs { { 'less', 0, 'M5 12 H19', c.rest.less }, { 'more', 56 + 200, 'M5 12 H19 M12 5 V19', c.rest.more } } do
          local px = x + 26 + b[2]
          local on = hit(S, 'card:' .. b[1], px, y, 56, 56, 28, b[4] and function() act.card(b[1]) end or nil)
          pen.box(px, y, 56, 56, 28, not b[4] and 'FFE3D3' or on and 'FFE07A' or art.yellow)
          pen.line(b[3], px + 16, y + 16, 1, art.ink, 4, { alpha = b[4] and 1 or 0.35 })
        end
        pen.text(c.rest.time, x + 26 + 56 + 100, y + 28, 44, art.ink, 5, pen.TITLE)
      end
      y = y + 56
    end
    row(c.choices, 44, 8, function() return 18 end, function() return 16 end, pill)
    row(c.breaks, 44, 8, function() return 18 end, function() return 16 end, pill)
    row(c.buttons, 52, 12, function(b) return b.main and 28 or 24 end, function(b) return b.main and 18 or 16 end, function(b, px, py, bw)
      local on = hit(S, 'card:' .. b.id, px, py, bw, 52, 26, not b.off and function() act.card(b.id) end or nil)
      if not b.main then
        pen.frame(px, py, bw, 52, 26, on and 'FFE3D3' or art.white, art.plum, 2)
      elseif b.off then
        pen.box(px, py, bw, 52, 26, art.plum_light)
      else
        pen.box(px, py + 4, bw, 52, 26, art.yellow_dark)
        pen.box(px, py, bw, 52, 26, on and 'FFE07A' or art.yellow)
      end
      pen.text(b.label, px + bw / 2, py + 26, b.main and 18 or 16, b.off and art.white or art.ink, 5, pen.BOLD)
    end)
    return y + 24
  end
  local h = build(0, false)
  local y = H - BAR - 24 - h
  hit(S, 'card', x, y, w, h, 24)
  pen.box(x, y + 10, w, h, 24, art.night)
  pen.box(x, y, w, h, 24, art.white)
  build(y, true)
end

local function skip_button(S, act)
  local text = S.skip.kind == 'opening' and S.app.words.skipOpening or S.app.words.skipEnding
  local w = pen.width(text, 18, pen.BOLD) + 52
  local x, y = EDGE, H - BAR - 14 - 52
  local on = hit(S, 'skip', x, y, w, 52, 26, act.skip)
  pen.frame(x, y, w, 52, 26, on and 'FFE3D3' or art.white, art.plum, 2)
  pen.text(text, x + w / 2, y + 26, 18, art.ink, 5, pen.BOLD)
end

-- The same card, out of the way: people also stop a film to look at the picture
local function label(text, icon)
  local w = pen.width(text, 16, pen.BOLD) + (icon and 60 or 36)
  local x = (W - w) / 2
  pen.box(x, 16, w, 40, 20, art.ink)
  if icon then pen.fill(icon, x + 14, 26, 20 / 24, art.white) end
  pen.text(text, x + (icon and 42 or 18), 36, 16, art.white, 4, pen.BOLD)
end

-- Returns the drawing, or nil when there is nothing to show
function screen.draw(S, width, height, act)
  W, H = width, height
  screen.hits = {}
  pen.start()
  local awake, app = S.awake, S.app
  local bubble
  if awake then
    bubble = controls(S, act)
    top(S, act)
  end
  local full = app.card and not (app.card.shrinks and S.card_small)
  local side = 0
  if S.menu and awake then
    menu(S, act)
    side = 300
  elseif S.chat_open and not app.solo then
    chat(S, act, awake)
    side = 300
  end
  if S.skip and not full then skip_button(S, act) end
  if full then card(S, act, side) elseif app.card and not awake then
    label(app.card.title .. (app.card.rest and '  ' .. app.card.rest.time or ''), art.icons.pause)
  end
  if S.now < (S.volume_until or 0) then label(string.format(app.words.volume, math.floor((S.volume or 0) + 0.5))) end
  if bubble then bubble() end
  for _, h in ipairs(screen.hits) do
    if h.name == S.focus then
      local r = (h.r or 0) + 4
      for _, line in ipairs { { 7, art.white }, { 3, art.focus } } do
        pen.outline(h.x - 4, h.y - 4, h.w + 8, h.h + 8, r, line[2], line[1])
      end
    end
  end
  local drawing = pen.result()
  screen.covers = full and true or false
  return drawing ~= '' and drawing or nil
end

return screen
