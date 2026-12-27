import { RefreshCw, WifiOff } from 'lucide-react'
import './OfflineFallback.css'

export default function OfflineFallback() {
  return (
    <main className="pwa-offline">
      <img src="/veltrix-mark.svg" alt="" aria-hidden="true" />
      <p className="pwa-offline__eyebrow">VELTRIX</p>
      <div className="pwa-offline__icon"><WifiOff size={25} /></div>
      <h1>You’re offline</h1>
      <p className="pwa-offline__message">
        Connect to the internet to view current account information and continue using Veltrix.
        For your security, balances and transactions aren’t available offline.
      </p>
      <button type="button" onClick={() => window.location.reload()}>
        <RefreshCw size={16} /> Try again
      </button>
    </main>
  )
}
