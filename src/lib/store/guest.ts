/**
 * "Continue as guest" on the sign-in page: the same app, filled with sample data, for someone
 * without an account. A guest is never connected to the database, and it lasts for this tab only.
 */
const KEY = 'accounts.guest'
/** Says the same when session storage is blocked; then it lasts only as long as the address does. */
const PARAM = 'guest'

function inAddress(): boolean {
  return new URLSearchParams(window.location.search).get(PARAM) === '1'
}

/** Whether this tab is looking at sample data instead of an account. */
export function isGuest(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === '1' || inAddress()
  } catch {
    return inAddress()
  }
}

/** Opens the dashboard with sample data. The page starts over, as it does on a reload. */
export function enterGuest(): void {
  try {
    window.sessionStorage.setItem(KEY, '1')
    window.location.replace('/')
  } catch {
    window.location.replace(`/?${PARAM}=1`)
  }
}

/** Leaves the sample data. What the guest changed stays in this browser for a next visit. */
export function leaveGuest(): void {
  try {
    window.sessionStorage.removeItem(KEY)
  } catch {
    /* nothing was stored */
  }
  window.location.replace('/')
}
