import { Activity, CircleDollarSign, LayoutDashboard, UserRound, WalletCards } from 'lucide-react'

export const bottomNavigation = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
  { label: 'Invest', path: '/investment', icon: CircleDollarSign },
  { label: 'Wallet', path: '/wallet', icon: WalletCards },
  { label: 'Activity', path: '/transactions', icon: Activity },
  { label: 'Profile', path: '/profile', icon: UserRound },
]
