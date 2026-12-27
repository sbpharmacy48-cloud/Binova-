import { supabase } from '../supabase/client'

export const ONBOARDING_STATUSES = ['pending', 'skipped', 'completed']

const STORAGE_PREFIX = 'veltrix.onboarding.'

function cacheKey(userId) {
  return `${STORAGE_PREFIX}${userId}`
}

function readLocalCache(userId) {
  if (!userId || typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(cacheKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (ONBOARDING_STATUSES.includes(parsed?.status)) return parsed.status
    return null
  } catch {
    return null
  }
}

function writeLocalCache(userId, status) {
  if (!userId || typeof window === 'undefined' || !ONBOARDING_STATUSES.includes(status)) return
  try {
    window.localStorage.setItem(cacheKey(userId), JSON.stringify({
      status,
      updatedAt: new Date().toISOString(),
    }))
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function normalizeOnboardingStatus(value) {
  return ONBOARDING_STATUSES.includes(value) ? value : 'pending'
}

export async function fetchOnboardingStatus(userId) {
  if (!userId) return { status: 'pending', source: 'none' }

  if (!supabase) {
    return { status: readLocalCache(userId) || 'pending', source: 'cache' }
  }

  try {
    const { data, error } = await supabase
      .from('user_settings')
      .select('onboarding_status')
      .eq('user_id', userId)
      .maybeSingle()

    if (error) throw error

    if (data?.onboarding_status) {
      const normalized = normalizeOnboardingStatus(data.onboarding_status)
      writeLocalCache(userId, normalized)
      return { status: normalized, source: 'supabase' }
    }

    return { status: 'pending', source: 'supabase' }
  } catch {
    return { status: readLocalCache(userId) || 'pending', source: 'cache-fallback' }
  }
}

export async function saveOnboardingStatus(userId, status) {
  const normalized = normalizeOnboardingStatus(status)
  if (!userId) return { status: normalized, persisted: false }

  writeLocalCache(userId, normalized)

  if (!supabase) return { status: normalized, persisted: false }

  const now = new Date().toISOString()
  const payload = {
    user_id: userId,
    onboarding_status: normalized,
    onboarding_completed_at: normalized === 'completed' ? now : null,
    onboarding_updated_at: now,
  }

  try {
    const { error } = await supabase
      .from('user_settings')
      .upsert(payload, { onConflict: 'user_id' })

    if (error) throw error
    return { status: normalized, persisted: true }
  } catch {
    return { status: normalized, persisted: false }
  }
}
