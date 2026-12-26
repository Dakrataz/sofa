import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'

export default {
  preprocess: vitePreprocess(),
  // Runes for every component: the compiler then rejects "export let" and "$:"
  compilerOptions: { runes: true },
}
