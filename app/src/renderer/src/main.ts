import '@fontsource/dela-gothic-one/latin-400.css'
import '@fontsource/dela-gothic-one/latin-ext-400.css'
import '@fontsource/m-plus-rounded-1c/latin-500.css'
import '@fontsource/m-plus-rounded-1c/latin-700.css'
import '@fontsource/m-plus-rounded-1c/latin-800.css'
import '@fontsource/m-plus-rounded-1c/latin-ext-500.css'
import '@fontsource/m-plus-rounded-1c/latin-ext-700.css'
import '@fontsource/m-plus-rounded-1c/latin-ext-800.css'
import './app.css'
import { mount } from 'svelte'
import App from './App.svelte'
import { words } from './words.svelte.ts'

words.say(window.sofa.language)

export default mount(App, { target: document.body })
