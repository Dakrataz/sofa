/*
 * The page behind every invite: https://dakrataz.github.io/sofa/#cozy-otter-7k3f9-m2xq8
 * The room is behind the "#". Browsers never send that part, so it stays on this computer.
 * Anybody can make such a link. It only ends up as text, and in a link that Sofa checks once more (app/src/shared/rooms.ts).
 */
'use strict'

const german = {
  title: 'Schaut zusammen',
  lead: 'Schau Anime und Serien mit deinen Freunden, jeder zu Hause, alle in derselben Sekunde.',
  invited: 'Du bist eingeladen!',
  comeIn: 'Deine Freunde wollen mit dir schauen. Jeder braucht das gleiche Video auf dem eigenen Computer.',
  have: 'Ich habe Sofa',
  open: 'Sofa öffnen',
  ask: 'Vielleicht fragt dein Browser, ob er Sofa öffnen darf. Sag ja.',
  get: 'Sofa kostenlos holen',
  notYet: 'Ich habe Sofa noch nicht',
  elsewhere: 'Sofa läuft auf Computern mit Windows oder Linux. Öffne diese Seite dort.',
  windows: 'Für Windows laden',
  linux: 'Für Linux laden (.deb)',
  appimage: 'Anderes Linux (AppImage)',
  newest: 'Alle brauchen Sofa 1.0 oder neuer.',
  then: 'Installiere es und öffne es einmal. Komm dann hierher zurück und klick auf „Sofa öffnen“.',
  help: 'Hilfe beim Installieren',
  nothing: 'Es passiert nichts?',
  paste: 'Öffne Sofa selbst und schreib das bei „Raum“ hin:',
  copy: 'Kopieren',
  copied: 'Kopiert',
}
const english = { invited: 'You are invited!', comeIn: 'Your friends want to watch with you. Everybody needs the same video on their own computer.', notYet: "I don't have Sofa yet", copied: 'Copied' }

const at = (id) => document.getElementById(id)
const isGerman = /^de\b/i.test(navigator.language)
for (const element of document.querySelectorAll('[data-text]')) english[element.dataset.text] = element.textContent
const texts = isGerman ? german : english

/** The same as readLink in app/src/shared/rooms.ts. A test compares the two. */
function roomInLink() {
  let room = ''
  try {
    room = decodeURIComponent(/^[^\s/?#]*/.exec(location.hash.slice(1))[0])
  } catch {
    // somebody cut the link in the middle of a letter
  }
  return room.replace(/[\p{C}\p{Z}]+/gu, ' ').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 32)
}

function show() {
  document.documentElement.lang = isGerman ? 'de' : 'en'
  for (const element of document.querySelectorAll('[data-text]')) element.textContent = texts[element.dataset.text]
  const room = roomInLink()
  for (const id of ['open', 'by-hand', 'then']) at(id).hidden = !room
  if (room) {
    document.querySelector('[data-text=title]').textContent = texts.invited
    document.querySelector('[data-text=lead]').textContent = texts.comeIn
    document.querySelector('[data-text=get]').textContent = texts.notYet
    at('go').href = `sofa://room/${encodeURIComponent(room)}`
    at('room').textContent = room
  }

  // Only the file for this computer is big. A guess may be wrong, so the others stay
  const system = navigator.userAgent
  const elsewhere = /Android|iPhone|iPad|Macintosh|CrOS/.test(system)
  const mine = elsewhere ? [] : /Linux|X11/.test(system) ? ['linux', 'appimage'] : ['windows']
  at('elsewhere').hidden = !elsewhere
  for (const id of ['windows', 'linux', 'appimage']) at(id).classList.toggle('second', id !== mine[0])
  document.querySelector('.files').prepend(...mine.map(at))
}

at('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(at('room').textContent)
  } catch {
    getSelection().selectAllChildren(at('room')) // then Ctrl+C is all that is left to do
    return
  }
  at('copy').textContent = at('said').textContent = texts.copied
  setTimeout(() => (at('copy').textContent = texts.copy), 2000)
})
addEventListener('hashchange', show)
show()
