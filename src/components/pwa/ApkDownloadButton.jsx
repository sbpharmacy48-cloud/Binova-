import { Download } from 'lucide-react'
import './PwaInstallButton.css'

export default function ApkDownloadButton() {
  return (
    <a
      className="apk-download-trigger"
      href="/downloads/veltrix.apk"
      download="Veltrix.apk"
      aria-label="Download the Veltrix Android APK"
    >
      <Download size={17} />
      <span>Download APK</span>
    </a>
  )
}
