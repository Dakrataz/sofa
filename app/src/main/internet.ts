/** Is it the internet, or only the server? The bridge can't tell. */
import { lookup } from 'node:dns/promises'
import { net } from 'electron'
import { knownHost, server } from './settings.ts'

const PATIENCE = 4_000

async function known(host: string): Promise<boolean> {
  const tooLong = new Promise<false>((resolve) => setTimeout(resolve, PATIENCE, false))
  const found = lookup(host).then(() => true, () => false)
  return Promise.race([found, tooLong])
}

export async function whatIsWrong(): Promise<'no_internet' | 'server_unreachable'> {
  if (!net.isOnline()) return 'no_internet'
  const host = server.replace(/:\d+$/, '')
  const answers = await Promise.all([known(host), known(knownHost)])
  return answers.includes(true) ? 'server_unreachable' : 'no_internet'
}
