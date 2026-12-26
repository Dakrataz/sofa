-- "Skip the opening" and "Skip the ending": only when a chapter clearly says what it is. Sofa never guesses.
local skip = {}

local NAMES = {}
for kind, names in pairs {
  opening = { 'op', 'opening', 'opening theme', 'opening song', 'opening credits', 'title sequence', 'vorspann', 'オープニング' },
  -- Some files call the scene before the opening "Intro"
  intro = { 'intro' },
  ending = { 'ed', 'ending', 'ending theme', 'ending song', 'ending credits', 'end credits', 'credits', 'closing', 'closing credits', 'outro',
    'abspann', 'エンディング' },
} do
  for _, name in ipairs(names) do NAMES[name] = kind end
end

local LONGEST_OPENING = 300 -- seconds. A chapter that is longer is more than an opening
local NOTHING_LEFT = 5      -- seconds after the ending that nobody would miss

-- "OP", "Opening 2", "[ED]", "Opening: Paper Moon", "ED1 - Lighthouse". But not "Opening Scene"
local function kind_of(title)
  local text = (title or ''):lower():gsub('[%[%]()]', ' '):gsub('–', '-'):gsub('：', ':')
  local name = text:match('^(.-)%s*[:|]') or text:match('^(.-)%s+%-%s') or text
  return NAMES[(name:gsub('^%s+', ''):gsub('%s*%d*%s*$', ''))]
end

-- What could be skipped at this moment, or nil. `last`: after it the episode is over
function skip.now(chapters, duration, time)
  chapters, duration = chapters or {}, duration or 0
  local opening = false
  for _, c in ipairs(chapters) do opening = opening or kind_of(c.title) == 'opening' end
  for i, c in ipairs(chapters) do
    local to = chapters[i + 1] and chapters[i + 1].time or duration
    if time >= c.time and time < to - 1 then
      local kind = kind_of(c.title)
      if kind == 'intro' then kind = not opening and 'opening' or nil end
      if kind == 'opening' and to - c.time > LONGEST_OPENING then kind = nil end
      return kind and { kind = kind, from = c.time, to = to, last = kind == 'ending' and duration - to < NOTHING_LEFT } or nil
    end
  end
end

return skip
