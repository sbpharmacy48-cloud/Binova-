import { useEffect, useState } from 'react'
import { OnboardingProvider } from './components/onboarding/OnboardingProvider'
import OfflineFallback from './components/pwa/OfflineFallback'
import { AppRoutes } from './routes/AppRoutes'

function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine)

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  return isOnline
}

export default function App() {
  const isOnline = useOnlineStatus()

  if (!isOnline) return <OfflineFallback />

  return (
    <OnboardingProvider>
      <AppRoutes />
    </OnboardingProvider>
  )
}
