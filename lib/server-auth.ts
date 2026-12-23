import { NextResponse } from 'next/server'
import { readStaffProfile } from '@/lib/staff'
import { readCachedStaffProfile } from '@/lib/staff-profile-cache'
import { isAuthServiceUnavailable } from '@/lib/supabase/resilience'
import { createClient } from '@/lib/supabase/server'
import type { Profile } from '@/types'

type AuthenticatedUser = {
  id: string
  email?: string
}

type AuthOptions = {
  /**
   * Only for read-only routes. Verifies the session token locally and reuses the staff profile for
   * up to a minute, instead of asking Supabase on every request. Suspensions and role changes can
   * take up to a minute to apply. Anything that changes data must keep the default.
   */
  allowCached?: boolean
}

type AuthFailure = {
  response: NextResponse
}

type AuthSuccess = {
  user: AuthenticatedUser
}

type AdminAuthSuccess = {
  user: AuthenticatedUser
  profile: Profile
}

const SUSPENDED_ACCOUNT_ERROR =
  'Your account has been suspended. Please contact an administrator.'

async function readProfile(userId: string) {
  const supabase = await createClient()
  return readStaffProfile(supabase, userId)
}

function createAuthFailure(error: string, status: number): AuthFailure {
  return {
    response: NextResponse.json({ error }, { status }),
  }
}

function createSessionFailure(error: unknown): AuthFailure {
  return isAuthServiceUnavailable(error)
    ? createAuthFailure('The service is temporarily unavailable. Please try again shortly.', 503)
    : createAuthFailure('Unauthorized', 401)
}

async function requireSessionUser(): Promise<AuthFailure | AuthSuccess> {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    return createSessionFailure(error)
  }

  return { user }
}

async function requireVerifiedTokenUser(): Promise<AuthFailure | AuthSuccess> {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()

  if (error || !data?.claims.sub) {
    return createSessionFailure(error)
  }

  return { user: { id: data.claims.sub, email: data.claims.email } }
}

function requireActiveProfile(
  user: AuthenticatedUser,
  profile: Profile | null,
): AuthFailure | AdminAuthSuccess {
  if (!profile) {
    return createAuthFailure('Forbidden', 403)
  }

  if (profile.isSuspended) {
    return createAuthFailure(SUSPENDED_ACCOUNT_ERROR, 403)
  }

  return { user, profile }
}

export async function requireAuthenticatedUser(
  options: AuthOptions = {},
): Promise<AuthFailure | AuthSuccess> {
  if (!options.allowCached) {
    return requireSessionUser()
  }

  // A locally verified token stays valid after its session is revoked, so suspended and archived
  // staff have to be rejected here through their profile.
  const authResult = await requireAuthenticatedProfile(options)

  return 'response' in authResult ? authResult : { user: authResult.user }
}

export async function requireAuthenticatedProfile(
  options: AuthOptions = {},
): Promise<AuthFailure | AdminAuthSuccess> {
  const authResult = options.allowCached
    ? await requireVerifiedTokenUser()
    : await requireSessionUser()

  if ('response' in authResult) {
    return authResult
  }

  const { user } = authResult
  const profile = options.allowCached
    ? await readCachedStaffProfile(user.id, () => readProfile(user.id))
    : await readProfile(user.id)

  return requireActiveProfile(user, profile)
}

export async function requireAdminUser(
  options: AuthOptions = {},
): Promise<AuthFailure | AdminAuthSuccess> {
  const authResult = await requireAuthenticatedProfile(options)

  if ('response' in authResult) {
    return authResult
  }

  if (authResult.profile.role !== 'admin') {
    return createAuthFailure('Forbidden', 403)
  }

  return authResult
}
