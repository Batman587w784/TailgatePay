// lib/goals.ts
// Every org gets a fundraising goal automatically — no setup required.
// The DEFAULT is a rolling, GoFundMe-style ladder computed from what's raised
// (rollingGoal). smartGoal stays available as an optional org-type seed. A manually
// set `fundraising_goal_amount` always overrides the ladder (the fixed number wins).

// Optional org-type seed — kept available, but NOT the automatic default anymore.
export function smartGoal(orgType: string | null | undefined): number {
  const t = (orgType || '').toLowerCase()
  if (/greek|frat|soror/.test(t)) return 5000
  if (/sport|team|athlet/.test(t)) return 3000
  if (/school/.test(t)) return 5000
  if (/nonprofit|charity|church/.test(t)) return 10000
  return 2500
}

// THE DEFAULT GOAL — a rolling "GoFundMe-style" ladder. Starts at $500 and bumps to
// the next milestone as the org closes in on the current rung, so the bar always shows
// momentum (it tops out ~90%) and never sticks at 100% or sits dead at 2%. The goal is
// COMPUTED from what's raised — never stored — so it rolls on its own. A manually set
// `fundraising_goal_amount` overrides this entirely.
// Rungs: 500 → 1000 → 2500 → 5000 → 10000 → 25000 → 50000 → then +25000 steps.
export function rollingGoal(raised: number | null | undefined): number {
  const r = Math.max(0, Number(raised) || 0)
  const rungs = [500, 1000, 2500, 5000, 10000, 25000, 50000]
  // First rung the org hasn't yet reached ~90% of → keeps headroom on the bar.
  for (const g of rungs) if (r < g * 0.9) return g
  // Past the top rung: climb in +25k steps with the same 90% headroom.
  let g = 75000
  while (r >= g * 0.9) g += 25000
  return g
}

// The displayed goal for an org: a manually set goal wins, else the rolling ladder.
export function effectiveGoal(
  manualGoal: number | null | undefined,
  raised: number | null | undefined,
): number {
  return manualGoal && manualGoal > 0 ? manualGoal : rollingGoal(raised)
}

// True when the org is on the automatic rolling ladder (no manual goal set) — used to
// switch the goal-bar copy to milestone/momentum wording.
export function isRollingGoal(manualGoal: number | null | undefined): boolean {
  return !(manualGoal && manualGoal > 0)
}

// Baseline campaign description filled in automatically when an org signs up.
export function defaultFundraisingDescription(orgName: string | null | undefined): string {
  return `We are raising money for ${orgName || 'our organization'}. Please help support!`
}

// Cover for the auto-created "General Fund" pool when the org hasn't uploaded a logo.
// A friendly "let's get started" celebration GIF (Tenor public CDN — no key needed).
export const DEFAULT_POOL_GIF =
  'https://media.tenor.com/Ws6Dm1ZW_vMAAAAC/lets-go-lets-do-this.gif'

// Name for the auto-created default fundraiser pool.
export function defaultPoolName(orgName: string | null | undefined): string {
  const n = (orgName || '').trim()
  return n ? `${n} General Fund` : 'General Fund'
}
