import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { safeRedirectPath } from '@/lib/safe-redirect'
import { signupSource } from '@/lib/signup-source'

/** How recently an account must have been created for the callback to record its sign-up source. */
const NEW_ACCOUNT_MS = 10 * 60 * 1000

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  // Where to go once signed in (set by the login page), checked like the login page's redirect
  const next = safeRedirectPath(requestUrl.searchParams.get('next')) ?? '/dashboard'
  // The site a Google sign-up came from (set by the login page), e.g. tcbc
  const ref = signupSource(requestUrl.searchParams.get('ref'))

  if (code) {
    const cookieStore = await cookies()

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              )
            } catch {
              // The `setAll` method was called from a Server Component.
              // This can be ignored if you have middleware refreshing
              // user sessions.
            }
          },
        },
      }
    )

    // Exchange the code for a session
    const { data: sessionData, error } = await supabase.auth.exchangeCodeForSession(code)

    if (error) {
      console.error('Error exchanging code for session:', error)
      // Keep the target, so signing in from here still lands on it
      return NextResponse.redirect(
        new URL(`/login?error=auth_error&redirect=${encodeURIComponent(next)}`, requestUrl.origin)
      )
    }

    // A Google account created just now from a link on another site: record which site. Never
    // returning users (10-minute rule) or an account that already has a source. Errors are ignored.
    const user = sessionData?.user
    if (
      ref &&
      user &&
      !user.user_metadata?.signup_source &&
      Date.now() - Date.parse(user.created_at) < NEW_ACCOUNT_MS
    ) {
      try {
        await supabase.auth.updateUser({ data: { signup_source: ref } })
      } catch {
        // Not worth failing a sign-in over
      }
    }

    // Check if this user account has been deleted
    if (sessionData?.user) {
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('id, deleted_at, original_email, email')
        .eq('id', sessionData.user.id)
        .single()

      if (profileError) console.error('OAuth callback - profile check failed:', profileError.message)

      // If account is deleted, sign them out and redirect to reactivation
      if (profile && profile.deleted_at) {
        console.log('OAuth: Account is deleted, signing out and redirecting to reactivation')

        // Sign out the user - use local scope
        await supabase.auth.signOut({ scope: 'local' })

        // Redirect to reactivation page with their email
        const email = profile.original_email || profile.email
        return NextResponse.redirect(
          new URL(`/reactivate?email=${encodeURIComponent(email)}&reason=deleted`, requestUrl.origin)
        )
      }
    }

    // Note: Registration code validation for OAuth is handled client-side
    // in the dashboard layout since we can't access localStorage here (server-side)
  }

  // URL to redirect to after sign in process completes
  return NextResponse.redirect(new URL(next, requestUrl.origin))
}
