import type { Profile } from '@/types'

export const STAFF_PROFILE_CACHE_TTL_MS = 60_000
const MAX_CACHED_PROFILES = 500

const cachedProfiles = new Map<string, { expiresAt: number; profile: Profile }>()

/**
 * Reuses a staff profile for up to a minute per server instance. `userId` must come from a
 * verified session. Missing and suspended profiles are never cached, so lifting a suspension
 * applies immediately; suspending someone or changing their role can take up to a minute.
 */
export async function readCachedStaffProfile(
  userId: string,
  readProfile: () => Promise<Profile | null>,
): Promise<Profile | null> {
  const cached = cachedProfiles.get(userId)

  if (cached && cached.expiresAt > Date.now()) {
    return cached.profile
  }

  cachedProfiles.delete(userId)

  // Counted from before the read, so a change made during a slow read is not kept for longer.
  const expiresAt = Date.now() + STAFF_PROFILE_CACHE_TTL_MS
  const profile = await readProfile()

  if (profile && !profile.isSuspended) {
    if (cachedProfiles.size >= MAX_CACHED_PROFILES) {
      cachedProfiles.clear()
    }

    cachedProfiles.set(userId, { expiresAt, profile })
  }

  return profile
}

export function clearStaffProfileCache() {
  cachedProfiles.clear()
}
