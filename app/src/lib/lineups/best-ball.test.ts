import { describe, expect, it } from "vitest";

import { DEFAULT_ROSTER_TEMPLATE } from "../leagues/settings";

import { bestBallAssignment, type BestBallPlayer } from "./best-ball-assign";

const p = (gsisId: string, position: string, points: number): BestBallPlayer => ({
  gsisId,
  position,
  points,
});

describe("bestBallAssignment", () => {
  it("starts the best legal lineup and puts the best leftover RB/WR/TE at FLEX", () => {
    const roster = [
      p("qb1", "QB", 20),
      p("qb2", "QB", 30),
      p("rb1", "RB", 10),
      p("rb2", "RB", 25),
      p("rb3", "RB", 18),
      p("wr1", "WR", 22),
      p("wr2", "WR", 5),
      p("wr3", "WR", 12),
      p("te1", "TE", 40),
      p("te2", "TE", 15),
      p("c1", "COACH", 7),
      p("c2", "COACH", 3),
    ];
    const a = bestBallAssignment(DEFAULT_ROSTER_TEMPLATE, roster);
    expect(a.get("QB#0")).toBe("qb2");
    expect(new Set([a.get("RB#0"), a.get("RB#1")])).toEqual(new Set(["rb2", "rb3"]));
    expect(new Set([a.get("WR#0"), a.get("WR#1")])).toEqual(new Set(["wr1", "wr3"]));
    expect(a.get("TE#0")).toBe("te1");
    expect(a.get("COACH#0")).toBe("c1");
    // leftovers: te2 15, rb1 10, wr2 5 → FLEX takes te2 (TE is FLEX-eligible)
    expect(a.get("FLEX#0")).toBe("te2");
    const bench = [0, 1, 2, 3].map((i) => a.get(`BENCH#${i}`));
    expect(new Set(bench)).toEqual(new Set(["qb1", "rb1", "wr2", "c2"]));
  });

  it("never puts a QB or COACH at FLEX and leaves a slot empty when nobody is eligible", () => {
    const roster = [p("qb1", "QB", 30), p("qb2", "QB", 25), p("rb1", "RB", 4)];
    const a = bestBallAssignment(DEFAULT_ROSTER_TEMPLATE, roster);
    expect(a.get("QB#0")).toBe("qb1");
    expect(a.get("FLEX#0")).toBeUndefined();
    expect(a.get("RB#0")).toBe("rb1");
    expect(a.get("TE#0")).toBeUndefined();
    expect(a.get("BENCH#0")).toBe("qb2");
  });

  it("still starts a negative-scoring player over leaving the slot empty", () => {
    const a = bestBallAssignment(DEFAULT_ROSTER_TEMPLATE, [p("wr1", "WR", -1.5)]);
    expect(a.get("WR#0")).toBe("wr1");
  });

  describe("with the current lineup as a tie-break", () => {
    // One Thursday game scored (qb2); everybody else is level on 0.
    const roster = [
      p("qb1", "QB", 0),
      p("qb2", "QB", 39),
      p("rb1", "RB", 0),
      p("rb2", "RB", 0),
      p("rb3", "RB", 0),
      p("rb4", "RB", 0),
      p("wr1", "WR", 0),
      p("wr2", "WR", 0),
      p("wr3", "WR", 0),
      p("te1", "TE", 0),
      p("te2", "TE", 0),
      p("c1", "COACH", 0),
    ];
    const current = new Map([
      ["QB#0", "qb1"],
      ["RB#0", "rb2"],
      ["RB#1", "rb4"],
      ["WR#0", "wr3"],
      ["WR#1", "wr1"],
      ["TE#0", "te2"],
      ["FLEX#0", "rb1"],
      ["COACH#0", "c1"],
      ["BENCH#0", "qb2"],
      ["BENCH#1", "wr2"],
      ["BENCH#2", "te1"],
      ["BENCH#3", "rb3"],
    ]);

    it("moves only the player who outscored a starter; unplayed players stay put", () => {
      const a = bestBallAssignment(DEFAULT_ROSTER_TEMPLATE, roster, current);
      const want = new Map(current);
      want.set("QB#0", "qb2");
      want.set("BENCH#0", "qb1");
      expect(Object.fromEntries(a)).toEqual(Object.fromEntries(want));
    });

    it("is a no-op when nothing separates the players", () => {
      const level = roster.map((r) => ({ ...r, points: 0 }));
      const a = bestBallAssignment(DEFAULT_ROSTER_TEMPLATE, level, current);
      expect(Object.fromEntries(a)).toEqual(Object.fromEntries(current));
    });

    it("never changes the starting total", () => {
      const scored = roster.map((r, i) => ({ ...r, points: [12, 39, 7, 7, 7, 0, 15, 15, 3, 9, 9, 4][i] }));
      const total = (a: Map<string, string>) =>
        [...a].reduce(
          (sum, [key, id]) =>
            key.startsWith("BENCH") ? sum : sum + scored.find((r) => r.gsisId === id)!.points,
          0,
        );
      expect(total(bestBallAssignment(DEFAULT_ROSTER_TEMPLATE, scored, current))).toBe(
        total(bestBallAssignment(DEFAULT_ROSTER_TEMPLATE, scored)),
      );
    });

    it("ignores a current occupant who is no longer on the roster", () => {
      const stale = new Map(current).set("RB#0", "gone");
      const a = bestBallAssignment(DEFAULT_ROSTER_TEMPLATE, roster, stale);
      expect([...a.values()]).not.toContain("gone");
      expect(new Set(a.values()).size).toBe(roster.length);
    });
  });
});
