// MathLive serializes \middle| as \middle{|}. TeX requires a delimiter
// token, not a group. Only unwrap known tokens, never arbitrary arguments.
const middleDelimiters = new Set([
  '|', '.', '(', ')', '[', ']', '/', '<', '>', '\\{', '\\}', '\\|',
  '\\vert', '\\Vert', '\\lvert', '\\rvert', '\\lVert', '\\rVert',
  '\\langle', '\\rangle', '\\lbrace', '\\rbrace', '\\lbrack', '\\rbrack',
  '\\lfloor', '\\rfloor', '\\lceil', '\\rceil', '\\backslash',
  '\\uparrow', '\\downarrow', '\\updownarrow', '\\Uparrow', '\\Downarrow', '\\Updownarrow',
])

// The caret serializes MathLive's resolved CSS hex, but a styled selection
// retains the original xcolor name. Keep both paths portable.
const mathColors: Record<string, string> = {
  '000000': 'black', '808080': 'black!50!white', d7170b: 'red', fe8a2b: 'orange', '21ba3a': 'green',
  '13a7ec': 'cyan', '0d80f2': 'blue', '7c64c6': 'blue!50!magenta', eb4799: 'magenta',
}

/** Repair MathLive's serialized math only. Never run this on user source. */
export function normalizeMathLiveLatex(source: string): string {
  // Match entire control words, escaped characters (including \\ and \%),
  // and comments in a single pass so \notin and literal text stay intact.
  return source.replace(/%[^\r\n]*|\\middle\{(\\(?:[A-Za-z@]+|[{}|])|[^{}\\%])\}|\\(?:textcolor|color)\{#([0-9a-fA-F]{6})\}|\\(?:[A-Za-z@]+|[\s\S])/g,
    (token: string, delimiter: string | undefined, hex: string | undefined, at: number) => {
      if (hex && mathColors[hex.toLowerCase()]) return token.replace('#' + hex, mathColors[hex.toLowerCase()])
      const next = source[at + token.length]
      if (delimiter && middleDelimiters.has(delimiter)) {
        const space = /[A-Za-z]$/.test(delimiter) && next && /[A-Za-z@]/.test(next) ? ' ' : ''
        return '\\middle' + delimiter + space
      }
      if (/^\\not[A-Za-z]$/.test(token)) return '\\not ' + token[4]
      // amsmath provides \boldsymbol; \bm would require a new package.
      if (token === '\\bm' && next === '{') return '\\boldsymbol'
      return token
    })
}
