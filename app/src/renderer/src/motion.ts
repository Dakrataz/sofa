/** Often enough for the eye, as in a film. */
const FRAME = 1000 / 25

/**
 * Moves the people and the room. The movements themselves are CSS, but the browser would redraw them for every picture of
 * the screen, up to 144 times a second, and a laptop gets loud from that while everybody only waits.
 * Gives back what stops it.
 */
export function move(): () => void {
  let last = performance.now()
  const timer = setInterval(() => {
    const now = performance.now()
    for (const a of document.getAnimations()) {
      if (!(a instanceof CSSAnimation) || a.effect?.getTiming().iterations !== Infinity) continue
      if (a.playState === 'running') a.pause()
      else a.currentTime = Number(a.currentTime) + now - last
    }
    last = now
  }, FRAME)
  return () => clearInterval(timer)
}
