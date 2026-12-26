/** The sentences for the screens. Whoever reads them through `words` is drawn again when the language changes. */
import { speak, texts, type Texts } from '../../shared/texts.ts'
import type { Language } from '../../shared/types.ts'

class Words {
  language = $state<Language>('en')
  texts = $state.raw<Texts>(texts)

  say(language: Language): void {
    speak(language)
    this.language = language
    this.texts = texts
    document.documentElement.lang = language
  }
}

export const words = new Words()
