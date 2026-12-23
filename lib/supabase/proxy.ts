import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { getAuthenticatedHomePath } from '@/lib/auth-redirect'
import { isPublicRoute, isRouteAllowed, type AppRole } from '@/lib/route-config'
import { readStaffProfile } from '@/lib/staff'
import { readCachedStaffProfile } from '@/lib/staff-profile-cache'
import { fetchWithTimeout, isAuthServiceUnavailable } from '@/lib/supabase/resilience'
import type { Profile } from '@/types'

function getSupabaseUrl() {
  const value = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL

  if (!value) {
    throw new Error('Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL')
  }

  return value
}

function getSupabasePublishableKey() {
  const value = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

  if (!value) {
    throw new Error('Missing required environment variable: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
  }

  return value
}

function copyCookies(from: NextResponse, to: NextResponse) {
  for (const cookie of from.cookies.getAll()) {
    to.cookies.set(cookie)
  }

  return to
}

function createUnavailableResponse() {
  return new NextResponse(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Temporarily unavailable</title></head><body style="font-family:system-ui,sans-serif;max-width:28rem;margin:20vh auto;padding:0 1rem;text-align:center"><h1>Temporarily unavailable</h1><p>We could not reach the server. You are still signed in. Please wait a minute, then reload this page.</p></body></html>',
    {
      status: 503,
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'text/html; charset=utf-8',
        'Retry-After': '60',
      },
    },
  )
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request,
  })
  const pathname = request.nextUrl.pathname
  const isPublicPath = isPublicRoute(request.nextUrl.pathname)

  const supabase = createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    global: { fetch: fetchWithTimeout },
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value)
        }

        response = NextResponse.next({
          request,
        })

        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options)
        }
      },
    },
  })

  const { data, error } = await supabase.auth.getClaims()

  if (isAuthServiceUnavailable(error)) {
    return isPublicPath ? response : copyCookies(response, createUnavailableResponse())
  }

  const userId = data?.claims.sub

  if (!userId && !isPublicPath) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.search = ''

    return copyCookies(response, NextResponse.redirect(loginUrl))
  }

  if (userId) {
    let profile: Profile | null

    try {
      profile = await readCachedStaffProfile(userId, () =>
        readStaffProfile(supabase as any, userId),
      )
    } catch (profileError) {
      console.error('Failed to read the staff profile for a page request:', profileError)
      return isPublicPath ? response : copyCookies(response, createUnavailableResponse())
    }

    if (!profile) {
      if (typeof supabase.auth.signOut === 'function') {
        await supabase.auth.signOut()
      }

      if (isPublicPath) {
        return response
      }

      const loginUrl = request.nextUrl.clone()
      loginUrl.pathname = '/login'
      loginUrl.search = ''

      return copyCookies(response, NextResponse.redirect(loginUrl))
    }

    const titles = Array.isArray(profile.titles) ? profile.titles : []
    const role: AppRole =
      profile.role === 'admin' || titles.includes('Owner') ? 'admin' : 'staff'

    if (profile.isSuspended) {
      if (pathname === '/suspended') {
        return response
      }

      const redirectUrl = request.nextUrl.clone()
      redirectUrl.pathname = '/suspended'
      redirectUrl.search = ''

      return copyCookies(response, NextResponse.redirect(redirectUrl))
    }

    if (pathname === '/suspended') {
      const redirectUrl = request.nextUrl.clone()
      redirectUrl.pathname = getAuthenticatedHomePath(role, titles)
      redirectUrl.search = ''

      return copyCookies(response, NextResponse.redirect(redirectUrl))
    }

    if (!isPublicPath) {
      if (isRouteAllowed(pathname, role, titles)) {
        return response
      }

      const redirectUrl = request.nextUrl.clone()
      redirectUrl.pathname = getAuthenticatedHomePath(role, titles)
      redirectUrl.search = ''

      return copyCookies(response, NextResponse.redirect(redirectUrl))
    }

    if (pathname !== '/login') {
      return response
    }

    const redirectUrl = request.nextUrl.clone()
    redirectUrl.pathname = getAuthenticatedHomePath(profile.role, profile.titles)
    redirectUrl.search = ''

    return copyCookies(response, NextResponse.redirect(redirectUrl))
  }

  return response
}
