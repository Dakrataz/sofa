import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './sofa.ts'

const FILM = 'C:/films/Harbour of Paper Birds - 04 (2160p).mkv'

test('asks for what is missing, one thing after the other', async ({ open }) => {
  const { page, choose } = await open()
  const go = page.getByRole('button', { name: 'Take a seat' })
  await expect(page.getByText('The video stays on your computer.')).toBeVisible()
  await expect(page.getByText('That is you')).toBeVisible()
  await go.click()
  await expect(page.getByText('Tell us your name first.')).toBeVisible()
  await expect(page.getByLabel('Your name')).toBeFocused()
  await page.keyboard.type('Alexander the Great')
  await expect(page.getByLabel('Your name')).toHaveValue('Alexander the ')
  await page.getByLabel('Your name').fill('Alex')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Pick your video first.')).toBeVisible()
  await choose(null) // opens the dialog and closes it again
  await page.getByRole('button', { name: /Drop your video here/ }).click()
  await expect(page.getByText('Pick your video first.')).toBeVisible()
  await choose(FILM)
  await page.getByRole('button', { name: /Drop your video here/ }).click()
  await expect(page.getByText('Harbour of Paper Birds, episode 4')).toBeVisible()
  await expect(page.getByText('4K HDR, 23:40, untouched quality')).toBeVisible()
  await go.click()
  await expect(page.getByText('Room: ')).toBeVisible()
})

test('remembers everything but the video', async ({ open }) => {
  const first = await open()
  await first.page.getByRole('button', { name: 'Red cap' }).click()
  await first.sit('Alex', 'Friday Anime', FILM)
  await expect(first.page.getByText('Room: friday-anime')).toBeVisible()
  await first.app.close()
  expect(readFileSync(join(first.folder, 'profile.json'), 'utf8')).not.toContain('films')

  const { page } = await open({ folder: first.folder })
  await expect(page.getByLabel('Your name')).toHaveValue('Alex')
  await expect(page.getByRole('textbox', { name: 'Room' })).toHaveValue('friday-anime')
  await expect(page.getByRole('button', { name: 'Red cap' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /Drop your video here/ })).toBeVisible()
})

test('an invite fills in the room, and never moves anybody without asking', async ({ open }) => {
  const { app, page, sit, choose } = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0 } })
  // What the browser does: it starts Sofa once more, and that one only passes on the link
  const click = (link: string): Promise<unknown> => app.evaluate(({ app }, link) => app.emit('second-instance', {}, ['Sofa.exe', '--', link], ''), link)
  const field = page.getByRole('textbox', { name: 'Room' })
  await expect(field).toHaveValue('friday-anime')
  await page.getByLabel('Your name').fill('Alexa')
  await click('sofa://room/cozy-otter-7k3f9')
  await expect(field).toHaveValue('cozy-otter-7k3f9')
  await expect(page.getByLabel('Your name')).toHaveValue('Alexa')
  await expect(page.getByText('You are invited! Now pick your video.')).toBeVisible()
  await click('sofa://nonsense')
  await expect(field).toHaveValue('cozy-otter-7k3f9')
  await choose(FILM)
  await sit('Alexa', 'cozy-otter-7k3f9', FILM)
  await expect(page.getByText('Room: cozy-otter-7k3f9')).toBeVisible()

  await click('sofa://room/cozy-otter-7k3f9') // I am here already
  await click('sofa://room/paper-crane-12')
  await expect(page.getByText('You are invited to "paper-crane-12". Right now you are in "cozy-otter-7k3f9".')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Stay here' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog')).toBeHidden()
  await expect(page.getByText('Room: cozy-otter-7k3f9')).toBeVisible()
  await click('sofa://room/paper-crane-12')
  await page.getByRole('button', { name: 'Go there' }).click()
  await expect(field).toHaveValue('paper-crane-12')
  await expect(page.getByText('Harbour of Paper Birds, episode 4')).toBeVisible() // the video is still there
  await page.getByRole('button', { name: 'Take a seat' }).click()
  await expect(page.getByText('Room: paper-crane-12')).toBeVisible()
})

test('an invite also starts Sofa, and puts nobody into the room', async ({ open, room }) => {
  const { page } = await open({ profile: { name: 'Alex', room: 'friday-anime', look: 0 }, args: ['--', 'sofa://room/cozy-otter-7k3f9'] })
  await expect(page.getByRole('textbox', { name: 'Room' })).toHaveValue('cozy-otter-7k3f9')
  await expect(page.getByText('You are invited! Now pick your video.')).toBeVisible()
  await page.waitForTimeout(500)
  expect(room.members).toEqual([])
})

test('makes a room nobody can guess, and finds the room in a pasted invite', async ({ open }) => {
  const { app, page, sit } = await open({ profile: 'broken' })
  const field = page.getByRole('textbox', { name: 'Room' })
  const first = await field.inputValue()
  expect(first).toMatch(/^[a-z]+-[a-z]+(-[a-z0-9]{5}){2}$/)
  await page.getByRole('button', { name: 'New room' }).click()
  await expect(field).not.toHaveValue(first)

  await sit('Alex', 'cozy-otter-7k3f9', FILM)
  await app.evaluate(({ clipboard }) => clipboard.clear())
  await page.getByRole('button', { name: 'Copy invite' }).click()
  await expect(page.getByText('Invite copied')).toBeVisible()
  await expect(page.getByText('Copy invite')).toBeVisible()
  const invite = await app.evaluate(({ clipboard }) => clipboard.readText())
  expect(invite).toContain('Room: cozy-otter-7k3f9')
  await page.getByRole('button', { name: 'Leave' }).click()
  await field.fill('')
  await field.evaluate((input, text) => {
    const data = new DataTransfer()
    data.setData('text', text)
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, `look at this!\n${invite}\n`)
  await expect(field).toHaveValue('cozy-otter-7k3f9')
})

test('takes a video that is dropped anywhere in the window', async ({ open }) => {
  const { page } = await open()
  // A test can't drag from the desktop, but a file input makes the same kind of file object, with a real path
  const drop = async (name: string): Promise<void> => {
    await page.evaluate(() => {
      const input = document.createElement('input')
      input.type = 'file'
      input.id = 'test-file'
      input.addEventListener('change', () => {
        const data = new DataTransfer()
        for (const file of input.files ?? []) data.items.add(file)
        document.querySelector('header')?.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
        input.remove()
      })
      document.body.append(input)
    })
    await page.locator('#test-file').setInputFiles(test.info().outputPath(name))
  }
  const { mkdirSync, writeFileSync } = await import('node:fs')
  mkdirSync(test.info().outputDir, { recursive: true })
  for (const name of ['broken.mkv', 'Über den Dächern - 02 SDR.mp4']) writeFileSync(test.info().outputPath(name), 'x')
  await drop('broken.mkv')
  await expect(page.getByText('This video does not open. Try another one.')).toBeVisible()
  await drop('Über den Dächern - 02 SDR.mp4')
  await expect(page.getByText('4K, 23:40, untouched quality')).toBeVisible()
  await expect(page.getByText('Your friends need the same file on their computer.')).toBeVisible()
})

test('gives the window nothing but the few functions it needs', async ({ open }) => {
  const { page, sit } = await open()
  await sit('Alex', 'friday-anime', FILM)
  await expect(page.getByText('Room: friday-anime')).toBeVisible()
  const seen = await page.evaluate(async () => {
    const state = await new Promise((resolve) => window.sofa.onState(resolve))
    return { state: JSON.stringify(state), tools: ['require', 'process', 'module', 'electron'].filter((name) => name in window) }
  })
  expect(seen.tools).toEqual([])
  expect(seen.state).toContain('Harbour')
  expect(seen.state).not.toMatch(/films|\.mkv|[A-Z]:[\\/]/)
})
