/** Pure best-ball lineup assignment (no DB) — see best-ball.ts. */

import { SLOT_ELIGIBILITY, type RosterSlot, type RosterTemplate } from "../leagues/settings";

function eligible(template: RosterTemplate, slot: string): string[] {
  const def = template.slots.find((d) => d.slot === slot);
  if (def?.eligible?.length) return def.eligible;
  return SLOT_ELIGIBILITY[slot as RosterSlot] ?? [];
}

export interface BestBallPlayer {
  gsisId: string;
  position: string;
  points: number;
}

/** Pure assignment: fills starter slots most-restrictive first, each with the
 *  best remaining eligible player, then BENCH/IR with the rest by points.
 *  Exact for nested eligibility (single-position slots + FLEX ⊂ SUPERFLEX),
 *  which every supported template is. Returns slotKey ("SLOT#idx") → gsisId.
 *
 *  `current` (slotKey → gsisId, the lineup as it stands) only breaks ties:
 *  equal-scoring players keep their existing slots. Without it a mid-week
 *  rollup — one game scored, everyone else level on 0 — reshuffled every
 *  lineup arbitrarily and managers read it as their roster being reset. It
 *  never changes a total: only players on identical points trade places. */
export function bestBallAssignment(
  template: RosterTemplate,
  roster: BestBallPlayer[],
  current?: Map<string, string>,
): Map<string, string> {
  // Rank by where each player sits now, in template order (starters first).
  const rank = new Map<string, number>();
  if (current) {
    let n = 0;
    for (const def of template.slots) {
      for (let i = 0; i < def.count; i++) {
        const id = current.get(`${def.slot}#${i}`);
        if (id && !rank.has(id)) rank.set(id, n);
        n++;
      }
    }
  }
  const rankOf = (id: string) => rank.get(id) ?? Number.MAX_SAFE_INTEGER;
  const pool = [...roster].sort(
    (a, b) => b.points - a.points || rankOf(a.gsisId) - rankOf(b.gsisId),
  );
  const used = new Set<string>();
  const out = new Map<string, string>();

  const starters: { key: string; elig: string[] }[] = [];
  const reserves: string[] = [];
  for (const def of template.slots) {
    for (let i = 0; i < def.count; i++) {
      const key = `${def.slot}#${i}`;
      if (def.slot === "BENCH" || def.slot === "IR") reserves.push(key);
      else starters.push({ key, elig: eligible(template, def.slot) });
    }
  }
  starters.sort((a, b) => (a.elig.length || 99) - (b.elig.length || 99));

  for (const s of starters) {
    const fits = (p: BestBallPlayer) =>
      !used.has(p.gsisId) && (s.elig.length === 0 || s.elig.includes(p.position));
    let pick = pool.find(fits);
    // Level on points with this slot's present occupant → the occupant stays.
    const holder = current?.get(s.key);
    if (pick && holder && holder !== pick.gsisId) {
      const keep = pool.find((p) => p.gsisId === holder && fits(p) && p.points === pick!.points);
      if (keep) pick = keep;
    }
    if (pick) {
      used.add(pick.gsisId);
      out.set(s.key, pick.gsisId);
    }
  }
  for (const key of reserves) {
    const next = pool.find((p) => !used.has(p.gsisId));
    if (!next) break;
    used.add(next.gsisId);
    out.set(key, next.gsisId);
  }
  return out;
}
