import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterGuest, isGuest, leaveGuest } from '../src/lib/store/guest'
import { DEMO_DEV, DEMO_SAHI, DEMO_SURYA, GUEST_CAST, buildDemoAllowedEmails, buildDemoExpenses, buildDemoProfiles } from '../src/lib/store/demoSeed'
import { DemoStorage } from '../src/lib/store/demoStorage'

/**
 * The guest switch reads this tab's session storage and the address bar, which Node does not have.
 * This stands in for both: what is stored, what the address says, and where the page was sent.
 */
function tab(stored: Record<string, string> = {}, search = '') {
  const sent: string[] = []
  const removed: string[] = []
  vi.stubGlobal('window', {
    sessionStorage: {
      getItem: (k: string) => stored[k] ?? null,
      setItem: (k: string, v: string) => {
        stored[k] = v
      },
      removeItem: (k: string) => {
        removed.push(k)
        delete stored[k]
      },
    },
    location: {
      search,
      replace: (url: string) => {
        sent.push(url)
      },
    },
  })
  return { stored, removed, sent }
}

afterEach(() => vi.unstubAllGlobals())

describe('continuing as a guest', () => {
  it('is off unless this tab asked for it', () => {
    tab()
    expect(isGuest()).toBe(false)
    tab({ 'accounts.guest': '1' })
    expect(isGuest()).toBe(true)
  })

  it('is remembered for the tab, and opens the Overview', () => {
    const { stored, sent } = tab()
    enterGuest()
    expect(stored['accounts.guest']).toBe('1')
    expect(sent).toEqual(['/'])
    expect(isGuest()).toBe(true)
  })

  it('still works where session storage is blocked, through the address', () => {
    const blocked = () => {
      throw new Error('blocked')
    }
    const sent: string[] = []
    vi.stubGlobal('window', { sessionStorage: { getItem: blocked, setItem: blocked, removeItem: blocked }, location: { search: '', replace: (url: string) => sent.push(url) } })
    enterGuest()
    expect(sent).toEqual(['/?guest=1'])
    // Only the address says so then, and it is enough.
    expect(isGuest()).toBe(false)
    tab({}, '?guest=1')
    expect(isGuest()).toBe(true)
  })

  it('is forgotten on signing out, which goes back to the start', () => {
    const { removed, sent } = tab({ 'accounts.guest': '1' })
    leaveGuest()
    expect(removed).toEqual(['accounts.guest'])
    expect(sent).toEqual(['/'])
    expect(isGuest()).toBe(false)
  })
})

describe('the sample data a guest sees', () => {
  it('shows the guest as Jane Doe, with everything else as in the demo', () => {
    const guest = buildDemoProfiles(GUEST_CAST)
    expect(guest.map((p) => [p.id, p.name, p.user_id])).toEqual([
      [DEMO_SURYA, 'Jane Doe', 'demo-user'],
      [DEMO_SAHI, 'Sahi', 'demo-user-2'],
      [DEMO_DEV, 'Dev', null],
    ])
    expect(guest[0]!.email).toBe('jane@example.com')
    expect(buildDemoAllowedEmails(GUEST_CAST).map((a) => a.email).sort()).toEqual(['jane@example.com', 'sahi@example.com'])
    // The local demo is as it was.
    expect(buildDemoProfiles()[0]).toMatchObject({ id: DEMO_SURYA, name: 'Surya', email: 'surya@example.com' })
  })

  it('names the guest, not the demo person, where an expense mentions them', () => {
    const guest = buildDemoExpenses(GUEST_CAST).expenses.map((e) => e.description)
    expect(guest).toContain('Dev paid Jane')
    expect(guest.some((d) => d.includes('Surya'))).toBe(false)
    // The same expenses otherwise.
    expect(guest.filter((d) => d !== 'Dev paid Jane')).toEqual(buildDemoExpenses().expenses.map((e) => e.description).filter((d) => d !== 'Dev paid Surya'))
  })

  it('is signed in as the guest, and kept apart from the local demo', async () => {
    const asGuest = DemoStorage.create('guest')
    expect(await asGuest.getSession()).toEqual({ id: 'demo-user', email: 'jane@example.com' })
    const data = await asGuest.load()
    expect(data.profiles.find((p) => p.name === 'Jane Doe')?.id).toBe(DEMO_SURYA)
    expect(data.allowedEmails.map((a) => a.name).sort()).toEqual(['Jane Doe', 'Sahi'])
    const demo = DemoStorage.create()
    expect((await demo.load()).profiles.map((p) => p.name)).toEqual(['Surya', 'Sahi', 'Dev'])
  })
})
