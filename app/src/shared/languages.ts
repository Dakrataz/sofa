/** Languages that films usually have, in the two and three letter codes found in files. */
const CODES = ['en', 'de', 'ja', 'fr', 'es', 'it', 'pt', 'ru', 'pl', 'nl', 'tr', 'zh', 'ko', 'ar', 'sv', 'no', 'da', 'fi', 'cs', 'hu', 'el', 'he',
  'hi', 'th', 'vi', 'id', 'uk', 'ro', 'bg', 'hr', 'sr', 'sk', 'sl', 'sq', 'ca', 'et', 'lv', 'lt', 'is', 'fa', 'ms', 'ta', 'te', 'bn', 'mk', 'bs', 'ka']

/** { de: "German", ja: "Japanese", ... } in the language of Sofa's texts */
export function languageNames(inLanguage = 'en'): Record<string, string> {
  const names = new Intl.DisplayNames([inLanguage], { type: 'language' })
  return Object.fromEntries(CODES.map((code) => [code, names.of(code) ?? code]))
}

/** ["de-DE", "en-US"] → ["de", "en"]. English is always the last try, most films have it. */
export function homeLanguages(preferred: readonly string[]): string[] {
  const short = preferred.map((tag) => tag.toLowerCase().split('-')[0] ?? '').filter((code) => /^[a-z]{2,3}$/.test(code))
  return [...new Set([...short, 'en'])]
}
