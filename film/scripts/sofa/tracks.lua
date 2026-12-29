-- Subtitles and spoken language: friendly names for the tracks of a film, and which one fits this person.
local tracks = {}

local TWO = { ger = 'de', deu = 'de', eng = 'en', jpn = 'ja', fre = 'fr', fra = 'fr', spa = 'es', ita = 'it', por = 'pt', rus = 'ru',
  pol = 'pl', dut = 'nl', nld = 'nl', tur = 'tr', chi = 'zh', zho = 'zh', kor = 'ko', ara = 'ar', swe = 'sv', nor = 'no', nob = 'no',
  dan = 'da', fin = 'fi', cze = 'cs', ces = 'cs', hun = 'hu', gre = 'el', ell = 'el', heb = 'he', hin = 'hi', tha = 'th', vie = 'vi',
  ind = 'id', ukr = 'uk', rum = 'ro', ron = 'ro', bul = 'bg', hrv = 'hr', srp = 'sr', slo = 'sk', slk = 'sk', slv = 'sl', alb = 'sq', sqi = 'sq' }

-- "ger", "deu", "de-DE" → "de"
function tracks.short(lang)
  local first = (lang or ''):lower():match('^%a+') or ''
  return TWO[first] or first
end

local function of(kind, list)
  local found = {}
  for _, t in ipairs(list or {}) do if t.type == kind and not t.albumart then found[#found + 1] = t end end
  return found
end

local function only_signs(t)
  local title = (t.title or ''):lower()
  return t.forced or title:find('sign') ~= nil or title:find('song') ~= nil or title:find('forced') ~= nil
end

local function comments(t) return (t.title or ''):lower():find('comment') ~= nil end

function tracks.options(kind, list, app)
  local words, names = app.words, app.languages.names
  local found, count, options = of(kind, list), {}, {}
  local function name(t) return names[tracks.short(t.lang)] end
  for _, t in ipairs(found) do local key = name(t) or ''; count[key] = (count[key] or 0) + 1 end
  local taken, off = {}, true
  for i, t in ipairs(found) do
    local title = t.title and t.title ~= '' and t.title or nil
    local base = name(t)
    local label = base or title or string.format(words.track, i)
    if base and count[base] > 1 then
      if title and title:lower() ~= base:lower() then label = base .. ', ' .. title elseif t.forced then label = base .. ', ' .. words.signs end
    end
    taken[label] = (taken[label] or 0) + 1
    if taken[label] > 1 then label = label .. ' ' .. taken[label] end
    if t.selected then off = false end
    options[i] = { id = t.id, label = label, on = t.selected, lang = tracks.short(t.lang), title = title }
  end
  -- First, so that nobody has to look for it behind twenty languages
  if kind == 'sub' or #options == 0 then table.insert(options, 1, { id = 'no', label = words.off, on = off, off = true }) end
  return options
end

-- The track that is closest to what somebody chose last time, or nil
local function closest(found, wish)
  local best, points = nil, 0
  for _, t in ipairs(found) do
    if tracks.short(t.lang) == wish.lang then
      local p = 10
      if wish.title and t.title == wish.title then p = p + 10 end
      if only_signs(t) then p = p - 5 end
      if comments(t) then p = p - 6 end
      if p > points then best, points = t, p end
    end
  end
  return best
end

-- Which tracks to switch to: ids for mpv's aid and sid, nil to leave mpv's own choice
function tracks.choose(list, languages)
  local audio, sub = of('audio', list), of('sub', list)
  local aid, sid
  local heard
  for _, t in ipairs(audio) do if t.selected then heard = tracks.short(t.lang) end end
  if languages.audio then
    local t = closest(audio, languages.audio)
    if t then aid, heard = t.id, tracks.short(t.lang) end
  end
  if languages.sub then
    if languages.sub.off then return aid, 'no' end
    local t = closest(sub, languages.sub)
    if t then return aid, t.id end
  end
  -- The first time: whoever understands the spoken language needs no subtitles, all others get their own language
  for _, lang in ipairs(languages.home or {}) do
    if lang == heard then return aid, nil end
    local t = closest(sub, { lang = lang })
    if t and not only_signs(t) then return aid, t.id end
  end
  return aid, sid
end

return tracks
