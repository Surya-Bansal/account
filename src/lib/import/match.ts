import type { MerchantRule } from '../types'
import { lookupDirectory } from './directory'
import { diceSimilarity, normalizeDescriptor, titleCase } from './normalize'

export interface HistoryExpense {
  id: string
  description: string
  category: string
  amount: number
  expense_date: string
}

export interface MatchContext {
  rules: MerchantRule[]
  history: HistoryExpense[]
}

export type SuggestionSource = 'rule' | 'history' | 'directory' | 'keyword' | 'none'

export interface Suggestion {
  source: SuggestionSource
  /** 0–1; ≥ 0.9 counts as confident. */
  score: number
  description: string
  category: string | null
  ignore: boolean
  ruleId: string | null
  /** The merchant key a learned rule should use for this line. */
  key: string
  /** Short human note shown in the import review. */
  reason: string
}

const KEYWORD_RULES: [RegExp, string][] = [
  [/\b(ENBRIDGE|UNION GAS|NATURAL GAS|GAS COMPANY|FORTIS|DIRECT ENERGY|ENERCARE)\b/, 'Heat/gas'],
  [/\b(GAS BAR|GAS STATION|FUEL|DIESEL|ESSO|PETRO|SHELL|CHEVRON|IRVING|ULTRAMAR|HUSKY|PIONEER|GAS)\b/, 'Gas/fuel'],
  [/\b(HYDRO|ELECTRIC|UTILIT(?:Y|IES)|TORONTO HYDRO|HYDRO ONE|ALECTRA|WATER AND SEWER|CITY OF)\b/, 'Utilities'],
  [/\b(RESTAURANT|PIZZA|BURGER|SUSHI|GRILL|CAFE|CAFÉ|COFFEE|BAKERY|SHAWARMA|BIRYANI|TANDOORI|NOODLES|PHO|RAMEN|DINER|KITCHEN|EATS|DOORDASH|SKIP|DELI|TIM HORTONS|WONTON|KEBAB|CURRY)\b/, 'Dining out'],
  [/\b(BELL|ROGERS|TELUS|FIDO|VIRGIN|FREEDOM MOBILE|SHAW|VIDEOTRON|XPLORNET|INTERNET|BROADBAND|CABLE TV|WIRELESS|MOBILE PLAN)\b/, 'TV/Phone/Internet'],
  [/\b(PHARMACY|DRUG MART|PHARMAPRIX|DRUGSTORE|PRESCRIPTION|OPTIMUM)\b/, 'Pharmacy'],
  [/\b(UBER|LYFT|TAXI|BECK|CAB)\b/, 'Taxi'],
  [/\b(AIR CANADA|WESTJET|FLAIR|PORTER|AIRLINES|AIRWAYS|FLIGHT|AIR TRANSAT)\b/, 'Plane'],
  [/\b(HOTEL|INN|RESORT|LODGE|AIRBNB|SUITES|MOTEL|HOSTEL)\b/, 'Lodging'],
  [/\b(CINEPLEX|CINEMA|MOVIE|THEATRE|THEATER|LANDMARK)\b/, 'Movies'],
  [/\b(INSURANCE|BROKER|ALLSTATE|INTACT|DESJARDINS|AVIVA|COVE?RS)\b/, 'Car insurance'],
  [/\b(MORTGAGE|RENT)\b/, 'Home rent'],
  [/\b(PARKING|GREEN ?P|IMPERIAL PARKING|INDIGO)\b/, 'Parking'],
]

export function guessCategoryFromKeywords(text: string): string | null {
  const upper = text.toUpperCase()
  for (const [re, category] of KEYWORD_RULES) if (re.test(upper)) return category
  return null
}

/** The merchant key under which a learned rule is stored for this statement line. */
export function ruleKeyFor(raw: string): string {
  return normalizeDescriptor(raw).key
}

export interface Matcher {
  suggest(rawDescription: string): Suggestion
}

/**
 * Suggests a description and category for a statement line, in order of trust:
 *   1. a rule you confirmed before,
 *   2. your own past expenses with a similar name (the "picks similar names" part),
 *   3. the built-in merchant directory,
 *   4. keyword guesswork.
 */
export function createMatcher(ctx: MatchContext): Matcher {
  const ruleEntries = ctx.rules.map((rule) => ({ rule, norm: normalizeDescriptor(rule.key) }))
  const rulesByKey = new Map<string, MerchantRule>()
  for (const r of ctx.rules) if (r.key) rulesByKey.set(r.key.toUpperCase(), r)
  const ruleNames = ctx.rules.map((rule) => ({ rule, full: rule.match_names.map((n) => normalizeDescriptor(n).full) }))

  const byToken = new Map<string, HistoryExpense[]>()
  const history = ctx.history
    .filter((h) => h.category !== 'Payment')
    .map((h) => ({ h, norm: normalizeDescriptor(h.description) }))
  for (const { h, norm } of history) {
    for (const t of norm.tokens) {
      if (t.length < 3) continue
      const list = byToken.get(t)
      if (list) list.push(h)
      else byToken.set(t, [h])
    }
  }

  return {
    suggest(raw: string): Suggestion {
      const n = normalizeDescriptor(raw)
      const base: Suggestion = {
        source: 'none',
        score: 0,
        description: n.display || raw.trim().slice(0, 60),
        category: guessCategoryFromKeywords(raw),
        ignore: false,
        ruleId: null,
        key: n.key,
        reason: '',
      }
      if (!n.key) return base

      // 1. Learned rules.
      let rule: { rule: MerchantRule; score: number } | null = null
      const exact = rulesByKey.get(n.key)
      if (exact) rule = { rule: exact, score: 1 }
      if (!rule && n.full.length >= 4) {
        for (const entry of ruleNames) {
          if (entry.full.some((f) => f && f === n.full)) {
            rule = { rule: entry.rule, score: 1 }
            break
          }
        }
      }
      if (!rule) {
        let bestScore = 0
        for (const entry of ruleEntries) {
          const rk = entry.norm.key
          if (rk.length < 4 || n.key.length < 4) continue
          let score = 0
          if (rk.includes(n.key) || n.key.includes(rk)) score = 0.9
          else {
            const d = diceSimilarity(rk, n.key)
            if (d >= 0.8) score = 0.85
          }
          if (score > bestScore) {
            bestScore = score
            rule = { rule: entry.rule, score }
          }
        }
      }
      if (rule && rule.score >= 0.85) {
        return {
          source: 'rule',
          score: rule.score,
          description: rule.rule.description,
          category: rule.rule.category,
          ignore: rule.rule.ignore,
          ruleId: rule.rule.id,
          key: n.key,
          reason: rule.score === 1 ? 'Matches a rule you saved' : 'Close to a rule you saved',
        }
      }

      // 3. Known merchant (computed before history so history can borrow its nicer spelling).
      const known = lookupDirectory(n.key2) ?? lookupDirectory(n.key)
      const directory: Suggestion | null = known
        ? { source: 'directory', score: 0.94, description: known.display, category: known.category, ignore: false, ruleId: null, key: n.key, reason: 'Known merchant' }
        : null

      // 2. Your own history: expenses whose name contains the same merchant token.
      const exactHits = byToken.get(n.key) ?? []
      const fuzzyHits = new Map<HistoryExpense, number>()
      if (exactHits.length === 0 && n.key.length >= 4) {
        for (const [token, list] of byToken) {
          if (token.length < 4 || Math.abs(token.length - n.key.length) > 3) continue
          if (diceSimilarity(token, n.key) >= 0.8) for (const h of list) fuzzyHits.set(h, 0.5)
        }
      }
      const hits = exactHits.length ? exactHits : [...fuzzyHits.keys()]
      let historySuggestion: Suggestion | null = null
      if (hits.length > 0) {
        const votes = new Map<string, number>()
        for (const h of hits) votes.set(h.category, (votes.get(h.category) ?? 0) + 1)
        const top = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]!
        const share = top[1] / hits.length
        // Two or more of your own expenses outrank the generic directory; a single one does not.
        const score = exactHits.length >= 3 ? 0.97 : exactHits.length === 2 ? 0.96 : exactHits.length === 1 ? 0.8 : 0.72
        // Prefer the short, tidy name you normally use ("Costco"), not an annotated one
        // ("Costco rosewood"), and names that start with the merchant over names where it
        // merely appears later.
        const withNorm = hits.map((h) => ({ h, norm: normalizeDescriptor(h.description) }))
        const usage = new Map<string, number>()
        for (const { h } of withNorm) usage.set(h.description.trim().toLowerCase(), (usage.get(h.description.trim().toLowerCase()) ?? 0) + 1)
        const ranked = withNorm
          .filter(({ norm }) => norm.tokens.length > 0 && norm.tokens.length <= 3)
          .map(({ h, norm }) => ({ name: h.description.trim(), tokens: norm.tokens.length, starts: norm.tokens[0] === n.key ? 0 : 1, uses: usage.get(h.description.trim().toLowerCase()) ?? 1 }))
          .sort((x, y) => x.starts - y.starts || x.tokens - y.tokens || y.uses - x.uses)
        const bestName = ranked[0]
        const annotated = !bestName || bestName.tokens > 1 || bestName.starts > 0
        const description = bestName && !annotated ? bestName.name : (known?.display ?? (bestName?.name ?? titleCase(n.key)))
        historySuggestion = {
          source: 'history',
          score: score * (share < 0.6 ? 0.92 : 1),
          description,
          category: top[0],
          ignore: false,
          ruleId: null,
          key: n.key,
          reason: exactHits.length ? `Similar to ${hits.length} of your past expense${hits.length === 1 ? '' : 's'}` : `Similar to a name in your expenses (${n.key})`,
        }
      }

      const candidates: Suggestion[] = []
      if (directory) candidates.push(directory)
      if (historySuggestion) candidates.push(historySuggestion)
      const rank = { rule: 4, history: 3, directory: 2, keyword: 1, none: 0 } as const
      const keyword: Suggestion = { ...base, source: base.category ? 'keyword' : 'none', score: base.category ? 0.5 : 0, reason: base.category ? 'Guessed from keywords' : '' }
      candidates.push(keyword)
      candidates.sort((a, b) => b.score - a.score || rank[b.source] - rank[a.source])
      const best = candidates[0]!
      // A known merchant still improves the spelling of a history suggestion that had none.
      if (best.source === 'history' && known && best.description === titleCase(n.key)) best.description = known.display
      if (best.source === 'none' && known) best.description = known.display
      return best
    },
  }
}
