const STORAGE_KEY = 'liubai-ui-theme'
const CHROME_COLORS = { classic: '#8fd7df', meridian: '#eae7de' } as const

export type UiTheme = keyof typeof CHROME_COLORS

export function readUiTheme(): UiTheme {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'meridian' ? 'meridian' : 'classic'
  } catch {
    return 'classic'
  }
}

export function applyUiTheme(theme: UiTheme): void {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CHROME_COLORS[theme])
}

export function rememberUiTheme(theme: UiTheme): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    /* The theme still applies when browser storage is unavailable. */
  }
}
