import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { I18nProvider } from './i18n'
import { applyUiTheme, readUiTheme } from './lib/uiTheme'
import './styles.css'
import './themes/meridian.css'
import './themes/workspace.css'

applyUiTheme(readUiTheme())
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider><App /></I18nProvider>
  </StrictMode>,
)
