/**
 * The site a sign-up came from (`ref` on /login, e.g. `ref=tcbc` from tcbc.ie), stored as
 * `signup_source` in the new user's auth metadata. Lower-cased, letters, digits, `_` and `-`,
 * 1–32 characters; anything else is ignored (null). See docs/features/tcbc-phenology-feed.md.
 */
export function signupSource(raw: string | null): string | null {
  const ref = raw?.toLowerCase() ?? ''
  return /^[a-z0-9_-]{1,32}$/.test(ref) ? ref : null
}
