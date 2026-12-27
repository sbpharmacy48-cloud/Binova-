import { Activity, CircleDollarSign, Home, UserRound, WalletCards } from 'lucide-react'

export const bottomNavigation = [
  { label: 'Home', path: '/dashboard', icon: Home },
  { label: 'Invest', path: '/investment', icon: CircleDollarSign },
  { label: 'Wallet', path: '/wallet', icon: WalletCards },
  { label: 'Activity', path: '/transactions', icon: Activity },
  { label: 'Profile', path: '/profile', icon: UserRound },
]
