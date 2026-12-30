-- Sofa's buttons, cards, chat and reactions on top of the film.
-- The rules of the room are in the app (app/src/main/room.ts). This script draws what the app sends, and reports what
-- people press. Only what concerns this film window alone is decided here: menus, sound, full screen, the text field.
--
--   app → script   script-message-to sofa state <json>            see FilmState in app/src/shared/types.ts
--   script → app   script-message sofa-app {"action", "data"}     see FilmAction there
local mp = require 'mp'
local utils = require 'mp.utils'
local pen = require 'pen'
local screen = require 'screen'
local skip = require 'skip'
local tracks = require 'tracks'

local AWAKE = 3          -- seconds the buttons stay after the last move of the mouse
local CARD = 5           -- seconds until a card gets out of the way, if it may
local OFFER = 10         -- seconds that "Skip the opening" is there without the mouse
local TYPED_MAX = 150    -- letters, the limit of the public servers
local LETTER = '[%z\1-\127\194-\244][\128-\191]*'

local S = {
  app = nil, now = mp.get_time(), awake = false, awake_until = 0, card_small = false, card_until = 0,
  mouse_x = -1, mouse_y = -1, hover = nil, focus = nil, menu = nil, page = 1,
  chat_open = true, typing = false, draft = '', cursor = 0, heard = {}, pops = {},
}
local overlay, reactions = mp.create_osd_overlay('ass-events'), mp.create_osd_overlay('ass-events')
reactions.z = 1
local act, draw = {}, nil
local width, height, scale = 0, 0, 1

local function tell(action, data)
  -- mpv 0.37 gives back two values here. The brackets keep only the first one
  mp.commandv('script-message', 'sofa-app', (utils.format_json({ action = action, data = data })))
end

-- --- drawing ----------------------------------------------------------------

local shown, sub_pos, subs_on = false, nil, true

-- Subtitles at the bottom move up while the buttons are there. Signs in the picture stay where they are.
local function lift_subtitles(up)
  local want = up and math.max(50, 100 - 158 / height * 100) or 100
  if want ~= sub_pos then sub_pos = want; mp.set_property_number('sub-pos', want) end
  -- Behind a card, letters would stick out at its sides
  local on = not screen.covers
  if on ~= subs_on then subs_on = on; mp.set_property_bool('sub-visibility', on) end
end

-- "Skip the opening" comes by itself for a moment. After that only with the other buttons, and never over a still picture.
local function offer_skip()
  local time = mp.get_property_number('time-pos', 0)
  local found = S.app and S.app.online and skip.now(S.chapters, S.duration, time) or nil
  S.skip = found and (S.awake or not S.paused and time - found.from < OFFER) and found or nil
end

local function over(h)
  local name = h and h.name or nil
  if name ~= S.hover then
    S.hover = name
    -- Pulling at the film moves the window. Pulling at a button must not.
    mp.set_property_bool('window-dragging', name == nil)
    return true
  end
end

function draw()
  local w, h = mp.get_osd_size()
  if not S.app or not w or w <= 0 or h <= 0 then return end
  -- The design's sizes, larger on large screens. In a narrow window everything gets smaller, but nothing is cut off.
  scale = math.min(h / 720, w / 1000)
  width, height = w / scale, h / scale
  S.now = mp.get_time()
  S.time = mp.get_property_number('time-pos', 0)
  act.can_move = S.app.online and (S.duration or 0) > 0
  offer_skip()
  local data = screen.draw(S, width, height, act)
  -- Buttons can appear and go under a mouse that does not move
  if over(S.inside and screen.at(S.mouse_x, S.mouse_y) or nil) then data = screen.draw(S, width, height, act) end
  lift_subtitles(S.awake)
  if data then
    overlay.res_x, overlay.res_y, overlay.data = width, height, data
    overlay:update()
    shown = true
  elseif shown then
    overlay:remove()
    shown = false
  end
end

-- Awake: the buttons are there. Typing, an open menu and the keyboard's frame keep them.
local function look_again()
  S.now = mp.get_time()
  S.awake = S.now < S.awake_until or S.typing or S.menu ~= nil or S.focus ~= nil or S.drag_time ~= nil
  S.card_small = not S.awake and S.now >= S.card_until
end

local function wake()
  S.awake_until = mp.get_time() + AWAKE
  S.card_until = math.max(S.card_until, S.awake_until)
  look_again()
end

-- Four times a second: is anything different now? While nothing is shown and nothing happens, nothing is drawn.
local before = ''
local function tick()
  if not S.app then return end
  look_again()
  offer_skip()
  local heard = 0
  for _, m in ipairs(S.app.chat) do if S.now < (S.heard[m.n] or 0) + 6 then heard = heard + 1 end end
  local now = table.concat({ tostring(S.awake), tostring(S.card_small), heard, tostring(S.now < (S.volume_until or 0)),
    tostring(S.now < (S.react_until or 0)), S.skip and S.skip.kind or '', S.awake and math.floor(mp.get_property_number('time-pos', 0)) or '' }, '|')
  if now ~= before then before = now; draw() end
end
mp.add_periodic_timer(0.25, tick)

-- Reactions rise for a moment, so they have a drawing of their own: the rest stays as it is.
local rising
local function draw_reactions()
  local now = mp.get_time()
  for i = #S.pops, 1, -1 do if now > S.pops[i].at + 2.2 then table.remove(S.pops, i) end end
  if #S.pops == 0 then
    if rising then rising:kill(); rising = nil end
    reactions:remove()
    return
  end
  if height == 0 then return end
  pen.start()
  for _, p in ipairs(S.pops) do
    local t = S.app.quiet and 1 or math.min(1, (now - p.at) / 0.7)
    local x, y = 40 + (p.place - 1) * 170, height - 146 - 40 - 190 - (S.skip and 44 or 0) + 40 * (1 - t) ^ 2
    screen.reaction(p.kind, x, y, 150 / 48, { alpha = math.min(1, 0.2 + t * 2) })
    local w = pen.width(p.who, 16, pen.BOLD) + 28
    pen.box(x + 75 - w / 2, y + 156, w, 32, 12, '2A1226')
    pen.text(p.who, x + 75, y + 172, 16, 'FFFFFF', 5, pen.BOLD)
  end
  reactions.res_x, reactions.res_y, reactions.data = width, height, pen.result()
  reactions:update()
end

local function pop(kind, who)
  local place, taken = 1, {}
  for i = #S.pops, 1, -1 do
    if S.pops[i].who == who then table.remove(S.pops, i) else taken[S.pops[i].place] = true end
  end
  while taken[place] do place = place + 1 end
  if place > 3 then place = 1 end
  S.pops[#S.pops + 1] = { kind = kind, who = who, at = mp.get_time(), place = place }
  if not rising then rising = mp.add_periodic_timer(S.app.quiet and 0.25 or 1 / 30, draw_reactions) end
  draw_reactions()
end

-- --- the text field ---------------------------------------------------------

local function letters(s) local _, n = s:gsub(LETTER, ''); return n end

local function insert(text)
  text = text:gsub('[%c]+', ' ')
  for letter in text:gmatch(LETTER) do
    if letters(S.draft) >= TYPED_MAX then break end
    S.draft = S.draft:sub(1, S.cursor) .. letter .. S.draft:sub(S.cursor + 1)
    S.cursor = S.cursor + #letter
  end
end
local function left_of(cursor) return #(S.draft:sub(1, cursor):gsub('[%z\1-\127\194-\244][\128-\191]*$', '')) end
local function right_of(cursor) return cursor + #(S.draft:sub(cursor + 1):match('^' .. LETTER) or '') end

local normal_keys, typing_keys
local function bind(keys, on)
  for name, k in pairs(keys) do
    if on then mp.add_forced_key_binding(k[1], name, k[2], k[3]) else mp.remove_key_binding(name) end
  end
end

local function type_now(on)
  if S.typing == on or on and S.app.solo then return end
  S.typing, S.focus = on, nil
  if on then S.chat_open, S.menu = true, nil end
  bind(on and normal_keys or typing_keys, false)
  bind(on and typing_keys or normal_keys, true)
  wake()
end

-- --- what can be pressed ----------------------------------------------------

function act.play()
  if act.can_move then mp.set_property_bool('pause', not mp.get_property_bool('pause')) end
end
-- mpv tells us new values a moment later. Whoever presses twice quickly means twice, so ask for the value now,
-- and while the film is still jumping, count from where it jumps to.
function act.jump(seconds)
  if not act.can_move then return end
  local jumping = S.target and (mp.get_property_bool('seeking') or mp.get_time() < S.target_at + 0.15)
  act.go_to((jumping and S.target or mp.get_property_number('time-pos') or 0) + seconds)
end
function act.go_to(time)
  -- not to the very end: that would finish the film for everybody
  S.target, S.target_at = math.max(0, math.min(time, (S.duration or 0) - 1)), mp.get_time()
  mp.commandv('no-osd', 'seek', S.target, 'absolute+exact')
end
function act.skip()
  local s = S.skip
  if not s then return end
  if s.last then tell('finish') else act.go_to(s.to) end
end
function act.react(kind)
  return function()
    if mp.get_time() < (S.react_until or 0) then return end
    S.react_until = mp.get_time() + 0.7
    tell('react', kind)
  end
end
function act.back() tell('back') end
function act.card(id) tell('card', id) end
function act.mute() mp.set_property_bool('mute', not mp.get_property_bool('mute')) end
function act.fullscreen() mp.set_property_bool('fullscreen', not mp.get_property_bool('fullscreen')) end
function act.volume(step)
  mp.set_property_number('volume', math.max(0, math.min(100, (mp.get_property_number('volume') or 100) + step)))
  S.volume_until = mp.get_time() + 1.5
end
function act.menu(kind)
  type_now(false)
  if S.menu == kind then S.menu = nil else S.menu, S.page = kind, 1 end
end
function act.chat()
  if S.menu then S.menu, S.chat_open = nil, true else S.chat_open = not S.chat_open end
  if not S.chat_open then type_now(false) end
end
function act.write() type_now(true); S.cursor = #S.draft end
function act.send()
  if not S.app.online then return end -- keep the text until we are back
  local text = S.draft:gsub('^%s+', ''):gsub('%s+$', '')
  S.draft, S.cursor = '', 0
  type_now(false)
  if text ~= '' then tell('chat', text) end
end
function act.choose(kind, option)
  mp.set_property(kind == 'audio' and 'aid' or 'sid', tostring(option.id))
  S.menu = nil
  if option.off then
    if kind == 'sub' then tell('language', { kind = 'sub', off = true }) end
  else
    tell('language', { kind = kind, lang = option.lang, title = option.title })
  end
end

local function press(name)
  for _, h in ipairs(screen.hits) do if h.name == name and h.press then h.press(); wake(); draw(); return true end end
end

-- --- keys -------------------------------------------------------------------

local function key(fn, again)
  return function() fn(); look_again(); draw() end, again and { repeatable = true } or nil
end
local function k(name, fn, again) local f, options = key(fn, again); return { name, f, options } end

-- Tab goes from button to button. A card comes first, because it is waiting for an answer.
local function next_focus(step)
  return function()
    S.awake_until = mp.get_time() + AWAKE
    if not S.awake then look_again(); draw() end
    local list, at = {}, nil
    for _, card_first in ipairs { true, false } do
      for _, h in ipairs(screen.hits) do
        if h.press and not h.time_at and (h.name:sub(1, 5) == 'card:') == card_first then list[#list + 1] = h.name end
      end
    end
    for i, name in ipairs(list) do if name == S.focus then at = i end end
    if #list > 0 then S.focus = list[at and (at + step - 1) % #list + 1 or step > 0 and 1 or #list] end
  end
end
local function enter() if not (S.focus and press(S.focus)) then type_now(true); S.cursor = #S.draft end end
local function escape()
  if S.menu then S.menu = nil elseif S.focus then S.focus = nil elseif S.fullscreen then mp.set_property_bool('fullscreen', false) end
end

normal_keys = {
  space = k('SPACE', function() if not (S.focus and press(S.focus)) then act.play() end end),
  left = k('LEFT', function() act.jump(-10); wake() end, true),
  right = k('RIGHT', function() act.jump(10); wake() end, true),
  up = k('UP', function() act.volume(5) end, true),
  down = k('DOWN', function() act.volume(-5) end, true),
  mute = k('m', act.mute), mute_big = k('M', act.mute),
  full = k('f', act.fullscreen), full_big = k('F', act.fullscreen),
  tab = k('TAB', next_focus(1), true), tab_back = k('Shift+TAB', next_focus(-1), true),
  enter = k('ENTER', enter), enter_too = k('KP_ENTER', enter),
  escape = k('ESC', escape),
}

local function paste()
  local text = mp.get_property('clipboard/text')
  if text then insert(text:sub(1, 1000)) end
end
typing_keys = {
  write_any = { 'any_unicode', function(e)
    if e.event ~= 'up' and e.key_text and e.key_text ~= '' then insert(e.key_text); wake(); draw() end
  end, { repeatable = true, complex = true } },
  write_space = k('SPACE', function() insert(' ') end, true),
  write_back = k('BS', function() local a = left_of(S.cursor); S.draft = S.draft:sub(1, a) .. S.draft:sub(S.cursor + 1); S.cursor = a end, true),
  write_delete = k('DEL', function() S.draft = S.draft:sub(1, S.cursor) .. S.draft:sub(right_of(S.cursor) + 1) end, true),
  write_left = k('LEFT', function() S.cursor = left_of(S.cursor) end, true),
  write_right = k('RIGHT', function() S.cursor = right_of(S.cursor) end, true),
  write_home = k('HOME', function() S.cursor = 0 end),
  write_end = k('END', function() S.cursor = #S.draft end),
  write_paste = k('Ctrl+v', paste),
  write_enter = k('ENTER', act.send), write_enter_too = k('KP_ENTER', act.send),
  write_escape = k('ESC', function() type_now(false) end),
  write_tab = k('TAB', function() type_now(false); S.focus = 'send' end),
}
-- The number block has keys of its own
for i = 0, 9 do typing_keys['write_kp' .. i] = k('KP' .. i, function() insert(tostring(i)) end, true) end
for name, text in pairs { DEC = ',', ADD = '+', SUBTRACT = '-', MULTIPLY = '*', DIVIDE = '/' } do
  typing_keys['write_kp_' .. name] = k('KP_' .. name, function() insert(text) end, true)
end

bind(normal_keys, true)
for _, name in ipairs { 'PLAYPAUSE', 'PLAY', 'PAUSE' } do mp.add_forced_key_binding(name, 'media_' .. name, key(act.play)) end

-- --- the mouse --------------------------------------------------------------

local function mouse_is_at(x, y)
  S.mouse_x, S.mouse_y = x / scale, y / scale
  return screen.at(S.mouse_x, S.mouse_y)
end

local last_x, last_y
mp.observe_property('mouse-pos', 'native', function(_, m)
  if not m or not S.app then return end
  S.inside = m.hover
  if not m.hover then
    if over(nil) then draw() end
    return
  end
  if last_x and math.abs(m.x - last_x) + math.abs(m.y - last_y) < 2 then return end
  local first = last_x == nil
  last_x, last_y = m.x, m.y
  if first then return end                      -- the window opened under the mouse, nobody moved it
  local was_awake = S.awake
  S.focus = nil
  wake()
  local h = mouse_is_at(m.x, m.y)
  local changed = over(h)
  if S.drag then S.drag_time = S.drag.time_at(S.mouse_x) end
  if changed or not was_awake or S.drag or S.hover == 'timeline' then draw() end
end)

mp.add_forced_key_binding('MBTN_LEFT', 'click', function(e)
  if not S.app then return end
  local x, y = mp.get_mouse_pos()
  if e.event == 'down' or e.event == 'press' then
    local h = mouse_is_at(x, y)
    S.focus = nil
    if S.typing and not (h and (h.name == 'write' or h.name == 'send')) then type_now(false) end
    if S.menu and not (h and (h.name == 'menu' or h.press)) then S.menu = nil end
    if h and h.time_at then
      S.drag, S.drag_time = h, h.time_at(S.mouse_x)
    elseif h and h.press then
      h.press()
    end
    wake()
  end
  if (e.event == 'up' or e.event == 'press') and S.drag then
    act.go_to(S.drag_time)
    S.drag, S.drag_time = nil, nil
  end
  draw()
end, { complex = true })

mp.add_forced_key_binding('MBTN_LEFT_DBL', 'double_click', function()
  if not mouse_is_at(mp.get_mouse_pos()) then act.fullscreen() end
end)
for name, step in pairs { WHEEL_UP = 1, WHEEL_DOWN = -1 } do
  mp.add_forced_key_binding(name, name:lower(), function()
    if S.menu then S.page = S.page - step else act.volume(step * 5) end
    draw()
  end, { repeatable = true })
end

-- --- the film ---------------------------------------------------------------

local function watch(property, kind, name)
  mp.observe_property(property, kind, function(_, value) S[name] = value; draw() end)
end
watch('pause', 'bool', 'paused')
watch('duration', 'number', 'duration')
watch('chapter-list', 'native', 'chapters')
watch('track-list', 'native', 'tracks')
watch('mute', 'bool', 'muted')
watch('volume', 'number', 'volume')
watch('fullscreen', 'bool', 'fullscreen')
mp.observe_property('osd-dimensions', 'native', function() draw() end)

-- The film appears: show the buttons for a moment, so that everybody has seen them once
mp.observe_property('window-minimized', 'bool', function(_, minimized)
  if minimized then
    type_now(false)
    S.menu, S.focus, S.hover, S.drag, S.drag_time, S.pops = nil, nil, nil, nil, nil, {}
    last_x, last_y = nil, nil
    S.awake_until = 0
  else
    wake()
  end
  draw()
end)

-- Once for each film: the languages this person likes
local chosen
local function choose_tracks()
  local path = mp.get_property('path')
  local list = mp.get_property_native('track-list')
  if not S.app or not path or not list or #list == 0 or chosen == path then return end
  chosen = path
  local aid, sid = tracks.choose(list, S.app.languages)
  if aid then mp.set_property('aid', tostring(aid)) end
  if sid then mp.set_property('sid', tostring(sid)) end
end
mp.add_hook('on_load', 50, function()
  chosen = nil
  -- mpv keeps the numbers of the last film, and number 3 may be something else in the next one
  mp.set_property('aid', 'auto')
  mp.set_property('sid', 'auto')
end)
mp.register_event('file-loaded', choose_tracks)

-- --- the app ----------------------------------------------------------------

mp.register_script_message('state', function(json)
  local app = utils.parse_json(json)
  if type(app) ~= 'table' then return end
  local old = S.app
  S.app = app
  if (app.light or false) ~= (old and old.light or false) then mp.commandv('apply-profile', 'light', app.light and 'apply' or 'restore') end
  S.now = mp.get_time()
  for _, m in ipairs(app.chat) do if not S.heard[m.n] then S.heard[m.n] = old and S.now or -math.huge end end
  local card, card_before = app.card and app.card.title, old and old.card and old.card.title
  if card ~= card_before then S.card_until = S.now + CARD end
  if S.focus and not old then S.focus = nil end
  look_again()
  draw()
  if app.pop and (old and (not old.pop or old.pop.n ~= app.pop.n)) then pop(app.pop.kind, app.pop.who) end
  choose_tracks()
end)

-- For the tests: where is what? They then press it with a real mouse.
mp.register_script_message('where', function()
  local list = {}
  for _, h in ipairs(screen.hits) do
    list[h.name] = { math.floor((h.x + h.w / 2) * scale), math.floor((h.y + h.h / 2) * scale), h.press ~= nil, h.w * scale, h.h * scale }
  end
  tell('where', { hits = list, awake = S.awake, small = S.card_small, typing = S.typing, draft = S.draft, focus = S.focus or '', scale = scale })
end)
