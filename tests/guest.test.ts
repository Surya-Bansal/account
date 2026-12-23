import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterGuest, isGuest, leaveGuest } from '../src/lib/store/guest'
import { DEMO_PEOPLE } from '../src/lib/store/demoSeed'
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
  it('is signed in as Jane Doe, the same sample as the local demo', async () => {
    const asGuest = DemoStorage.create('guest')
    expect(await asGuest.getSession()).toEqual({ id: 'demo-user', email: 'jane@example.com' })
    const data = await asGuest.load()
    expect(data.profiles.map((p) => [p.name, p.user_id])).toEqual([
      ['Jane Doe', 'demo-user'],
      ['Surya B', 'demo-user-2'],
      ['Sarah H', null],
      ['Anya Z', null],
    ])
    // The person the sign-in belongs to is the first one, and the others are friends of theirs.
    expect(data.profiles[0]!.id).toBe(DEMO_PEOPLE.me.id)
    expect(data.friendships.filter((f) => f.profile_id === DEMO_PEOPLE.me.id).map((f) => f.friend_id).sort()).toEqual([DEMO_PEOPLE.anya.id, DEMO_PEOPLE.partner.id, DEMO_PEOPLE.sarah.id].sort())
    const demo = DemoStorage.create()
    expect((await demo.load()).profiles.map((p) => p.name)).toEqual(['Jane Doe', 'Surya B', 'Sarah H', 'Anya Z'])
  })

  it('goes back to the sample on resetting', async () => {
    const guest = DemoStorage.create('guest')
    await guest.write({ budgets: [{ category: 'General', monthly_amount: 99, updated_by: DEMO_PEOPLE.me.id, updated_at: new Date().toISOString() }] })
    expect((await guest.load()).budgets.some((b) => b.category === 'General')).toBe(true)
    guest.reset()
    const data = await guest.load()
    expect(data.budgets.some((b) => b.category === 'General')).toBe(false)
    expect(data.expenses.some((e) => e.description === 'Rent' && e.amount === 1000)).toBe(true)
  })
})
