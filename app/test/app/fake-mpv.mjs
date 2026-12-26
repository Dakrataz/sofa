/** Answers the film check like mpv does. The file name decides the answer. */
const file = process.argv.at(-1) ?? ''
if (/broken/.test(file)) process.exit(2)
console.log(`PROBE|3840|2160|${/SDR/.test(file) ? 'bt.1886' : 'pq'}|1420.000000`)
