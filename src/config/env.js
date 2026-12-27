function trimTrailingSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '')
}

export const env = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL ?? '',
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
    ?? import.meta.env.VITE_SUPABASE_ANON_KEY
    ?? '',
  webPushPublicKey: import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY ?? '',
  siteUrl: trimTrailingSlash(import.meta.env.VITE_SITE_URL ?? ''),
  authRedirectUrl: trimTrailingSlash(import.meta.env.VITE_AUTH_REDIRECT_URL ?? ''),
}

/**
 * Resolve an auth redirect URL dynamically for the active environment.
 * - In development, prefers an explicit VITE_AUTH_REDIRECT_URL (for /auth/callback)
 *   or the current window.location.origin (e.g. http://localhost:5173).
 * - In production, prefers VITE_SITE_URL or the current window.location.origin.
 */
export function getAuthRedirectUrl(path = '/auth/callback') {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`

  if (normalizedPath === '/auth/callback' && env.authRedirectUrl) {
    return env.authRedirectUrl
  }

  const runtimeOrigin = typeof window !== 'undefined' ? trimTrailingSlash(window.location.origin) : ''
  const baseUrl = import.meta.env.DEV
    ? (runtimeOrigin || env.siteUrl)
    : (env.siteUrl || runtimeOrigin)

  return baseUrl ? `${baseUrl}${normalizedPath}` : normalizedPath
}
