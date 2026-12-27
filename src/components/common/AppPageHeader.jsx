import { useState } from 'react'
import { ArrowLeft, Moon, Sun } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { updateProfileSettings } from '../../services/profile/profile'
import { useTheme } from '../../context/ThemeContext'
import './AppPageHeader.css'

export default function AppPageHeader({ subtitle, backTo, onBack, backLabel = 'Go back', actions }) {
  const { theme, setTheme } = useTheme()
  const [savingTheme, setSavingTheme] = useState(false)

  const toggleTheme = async () => {
    if (savingTheme) return
    const nextTheme = theme === 'dark' ? 'light' : 'dark'
    setTheme(nextTheme)
    setSavingTheme(true)
    try {
      await updateProfileSettings({ theme: nextTheme })
    } catch (caught) {
      toast.error(caught.message || 'Theme changed on this device but could not be saved to your account')
    } finally {
      setSavingTheme(false)
    }
  }

  return (
    <header className="app-page-header">
      <div className="app-page-header__leading">
        {backTo && (
          <Link to={backTo} aria-label={backLabel}>
            <ArrowLeft size={19} />
          </Link>
        )}
        {!backTo && onBack && (
          <button type="button" onClick={onBack} aria-label={backLabel}>
            <ArrowLeft size={19} />
          </button>
        )}
      </div>
      <div className="app-page-header__brand">
        <img src="/veltrix-mark.svg" alt="" aria-hidden="true" />
        <div>
          <strong>VELTRIX</strong>
          <span>{subtitle}</span>
        </div>
      </div>
      <div className="app-page-header__actions">
        {actions}
        <button
          className="app-page-header__theme-toggle"
          type="button"
          onClick={toggleTheme}
          disabled={savingTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          aria-pressed={theme === 'light'}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>
    </header>
  )
}
