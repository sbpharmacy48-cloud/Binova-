import { OnboardingProvider } from './components/onboarding/OnboardingProvider'
import { AppRoutes } from './routes/AppRoutes'

export default function App() {
  return (
    <OnboardingProvider>
      <AppRoutes />
    </OnboardingProvider>
  )
}
