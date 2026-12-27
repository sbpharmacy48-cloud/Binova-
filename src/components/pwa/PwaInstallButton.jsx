import { useEffect, useRef, useState } from 'react'
import { Check, Download, Share2, X } from 'lucide-react'
import { toast } from 'react-hot-toast'
import './PwaInstallButton.css'

function isAppleMobile() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export default function PwaInstallButton() {
  const [installPrompt, setInstallPrompt] = useState(null)
  const [isInstalled, setIsInstalled] = useState(() => typeof window !== 'undefined'
    && (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true))
  const [isIOS] = useState(() => typeof navigator !== 'undefined' && isAppleMobile())
  const [isAndroid] = useState(() => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent))
  const [showInstallInstructions, setShowInstallInstructions] = useState(false)
  const dialogRef = useRef(null)
  const instructionsTitle = isIOS ? 'Add Veltrix to your Home Screen' : 'Install Veltrix'
  const installSteps = isIOS
    ? [
      <>Open this page in Safari, then tap the Share button.</>,
      <>Choose <strong>Add to Home Screen</strong>.</>,
      <>Tap <strong>Add</strong> to install Veltrix.</>,
    ]
    : isAndroid
      ? [
        <>Open this page in a supported browser such as Chrome, then open its menu.</>,
        <>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</>,
        <>Confirm to add Veltrix to your device.</>,
      ]
      : [
        <>In Chrome or Edge, select the install icon in the address bar or open the browser menu.</>,
        <>Choose <strong>Install Veltrix</strong>.</>,
        <>Confirm to open Veltrix as a standalone app.</>,
      ]

  useEffect(() => {
    const displayMode = window.matchMedia('(display-mode: standalone)')
    const syncInstalled = () => setIsInstalled(displayMode.matches || navigator.standalone === true)
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault()
      setInstallPrompt(event)
    }
    const handleAppInstalled = () => {
      setInstallPrompt(null)
      setIsInstalled(true)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)
    displayMode.addEventListener?.('change', syncInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
      displayMode.removeEventListener?.('change', syncInstalled)
    }
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (showInstallInstructions && !dialog.open) dialog.showModal()
    if (!showInstallInstructions && dialog.open) dialog.close()
  }, [showInstallInstructions])

  const handleInstall = async () => {
    if (isInstalled) return
    if (isIOS || !installPrompt) {
      setShowInstallInstructions(true)
      return
    }

    const prompt = installPrompt
    setInstallPrompt(null)
    try {
      await prompt.prompt()
      const { outcome } = await prompt.userChoice
      if (outcome === 'accepted') setIsInstalled(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to open the installation prompt.')
      setShowInstallInstructions(true)
    }
  }

  return (
    <>
      <button
        className="pwa-install-trigger"
        type="button"
        onClick={handleInstall}
        disabled={isInstalled}
        aria-label={isInstalled ? 'Veltrix web app is installed' : 'Install Veltrix web app'}
      >
        {isInstalled ? <Check size={17} /> : <Download size={17} />}
        <span>{isInstalled ? 'Web app installed' : 'Install Web App'}</span>
      </button>
      <dialog
        ref={dialogRef}
        className="pwa-install-dialog"
        aria-labelledby="pwa-install-title"
        onClose={() => setShowInstallInstructions(false)}
      >
        <button
          className="pwa-install-dialog__close"
          type="button"
          onClick={() => setShowInstallInstructions(false)}
          aria-label="Close installation instructions"
        >
          <X size={18} />
        </button>
        <span className="pwa-install-dialog__icon"><Share2 size={21} /></span>
        <h2 id="pwa-install-title">{instructionsTitle}</h2>
        <ol>{installSteps.map((step, index) => <li key={index}>{step}</li>)}</ol>
        <p>{isIOS
          ? 'After installation, open Veltrix from its Home Screen icon for the standalone app experience.'
          : 'Installation options depend on your browser. If you do not see one, open this page in Chrome or Edge and try again.'}</p>
      </dialog>
    </>
  )
}
