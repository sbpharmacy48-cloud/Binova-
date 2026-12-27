import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../services/supabase/client'
import { fetchProfileTheme } from '../services/profile/profile'
import { ThemeContext } from './ThemeContext'

const THEME_STORAGE_KEY = 'veltrix.theme'

function readTheme() {
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
  const theme = stored === 'light' ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme
  return theme
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readTheme)
  const themeRevision = useRef(0)

  const setTheme = useCallback((nextTheme) => {
    if (nextTheme !== 'light' && nextTheme !== 'dark') {
      throw new Error(`Unsupported theme: ${nextTheme}`)
    }

    themeRevision.current += 1
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
    document.documentElement.dataset.theme = nextTheme
    setThemeState(nextTheme)
  }, [])

  useEffect(() => {
    if (!supabase) return undefined
    let active = true

    const loadAccountTheme = async () => {
      const revision = themeRevision.current
      try {
        const { data: { session }, error } = await supabase.auth.getSession()
        if (error) throw error
        if (!session) return
        const preference = await fetchProfileTheme()
        if (active && revision === themeRevision.current && (preference === 'light' || preference === 'dark')) setTheme(preference)
      } catch (error) {
        console.error('Unable to load Veltrix theme preference:', error)
      }
    }

    const timer = window.setTimeout(loadAccountTheme, 0)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && event === 'SIGNED_IN') {
        window.setTimeout(loadAccountTheme, 0)
      }
    })

    return () => {
      active = false
      window.clearTimeout(timer)
      subscription.unsubscribe()
    }
  }, [setTheme])

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>
}

