import { beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@prisma/client";
import { ceremonyView, openCard, startCeremony } from "./finaleCeremony";
import { BadRequestError, ConflictError, NotFoundError } from "../utils/errors";

// The few tables the public draw touches, in memory
type Card = { number: number; pool: number; slot: number; problemNumber: number; teamId: string | null; openedAt: Date | null };
type Pool = { label: string; round: number; centerDayId: string; passages: { create: { defenderTeamId: string; problemNumber: number; slot: number }[] } };
const teamIds = Array.from({ length: 36 }, (_, i) => `team-${i}`);

function fakeDb({ days = 2, pools = 0, list = true } = {}) {
  const state = {
    ceremony: null as { id: number; callOrder: string[]; startedBy: string; startedAt: Date; cards: Card[] } | null,
    pools: Array.from({ length: pools }, () => ({})) as Pool[],
    locks: 0,
  };
  const tx = {
    $queryRaw: async () => (state.locks++, []),
    finalistList: { findUnique: async () => (list ? { id: 1, teamIds } : null) },
    centerDay: { findMany: async () => [{ id: "sat", date: "2026-12-26" }, { id: "fri", date: "2026-12-25" }].slice(0, days) },
    pool: { count: async () => state.pools.length, create: async ({ data }: { data: Pool }) => state.pools.push(data) },
    finaleCard: {
      update: async ({ where, data }: { where: { number: number }; data: Partial<Card> }) =>
        Object.assign(state.ceremony!.cards.find((c) => c.number === where.number)!, data),
    },
    finaleCeremony: {
      findUnique: async () => state.ceremony,
      deleteMany: async () => void (state.ceremony = null),
      create: async ({ data }: { data: { callOrder: string[]; startedBy: string; cards: { create: Omit<Card, "teamId" | "openedAt">[] } } }) =>
        (state.ceremony = { id: 1, callOrder: data.callOrder, startedBy: data.startedBy, startedAt: new Date(), cards: data.cards.create.map((c) => ({ ...c, teamId: null, openedAt: null })) }),
    },
  };
  return { state, tx: tx as unknown as Prisma.TransactionClient };
}

describe("startCeremony", () => {
  it("deals 36 closed cards and draws the order of the calls", async () => {
    const { state, tx } = fakeDb();
    await startCeremony(tx, "Admin Démo");
    expect(state.ceremony!.cards.map((c) => c.number)).toEqual(Array.from({ length: 36 }, (_, i) => i + 1));
    expect(state.ceremony!.cards.every((c) => c.teamId === null)).toBe(true);
    expect([...state.ceremony!.callOrder].sort()).toEqual([...teamIds].sort());
    expect(state.ceremony!.callOrder).not.toEqual(teamIds); // 1 chance in 36! to be the same
    expect(state.locks).toBe(1);
  });

  it.each([
    ["without the finalists", { list: false }, BadRequestError],
    ["without the two days", { days: 1 }, BadRequestError],
    ["when the finale is drawn already", { pools: 1 }, ConflictError],
  ])("refuses %s", async (_, seed, error) => {
    const { state, tx } = fakeDb(seed);
    await expect(startCeremony(tx, "A")).rejects.toThrow(error);
    expect(state.ceremony).toBeNull();
  });

  it("never deals again while one is running", async () => {
    const { state, tx } = fakeDb();
    await startCeremony(tx, "A");
    const before = state.ceremony;
    await expect(startCeremony(tx, "B")).rejects.toThrow("déjà en cours");
    expect(state.ceremony).toBe(before);
  });

  it("starts over one that ended and whose pools were deleted since", async () => {
    const { state, tx } = fakeDb();
    await startCeremony(tx, "A");
    state.ceremony!.cards.forEach((c, i) => (c.teamId = teamIds[i]));
    await startCeremony(tx, "B");
    expect(state.ceremony!.startedBy).toBe("B");
    expect(state.ceremony!.cards.every((c) => c.teamId === null)).toBe(true);
  });
});

describe("openCard", () => {
  let db: ReturnType<typeof fakeDb>;
  beforeEach(async () => {
    db = fakeDb();
    await startCeremony(db.tx, "A");
  });

  it("gives the card to the team, and nothing more before the last one", async () => {
    const card = db.state.ceremony!.cards[16];
    const opened = await openCard(db.tx, 17, "team-3");
    expect(opened).toMatchObject({ number: 17, problemNumber: card.problemNumber, pool: card.pool, slot: card.slot, last: false });
    expect(db.state.ceremony!.cards.filter((c) => c.teamId)).toEqual([expect.objectContaining({ number: 17, teamId: "team-3" })]);
    expect(db.state.pools).toHaveLength(0);
  });

  it("locks the draw first, so two admins opening at once wait for each other", async () => {
    const locks = db.state.locks;
    await openCard(db.tx, 1, "team-0");
    expect(db.state.locks).toBe(locks + 1);
  });

  it("refuses a card already open, a team already served, an unknown card and a team that is not in the finale", async () => {
    await openCard(db.tx, 1, "team-0");
    await expect(openCard(db.tx, 1, "team-1")).rejects.toThrow("La carte 1 est déjà ouverte");
    await expect(openCard(db.tx, 2, "team-0")).rejects.toThrow(ConflictError);
    await expect(openCard(db.tx, 37, "team-1")).rejects.toThrow(NotFoundError);
    await expect(openCard(db.tx, 2, "someone")).rejects.toThrow(BadRequestError);
    expect(db.state.ceremony!.cards.filter((c) => c.teamId)).toHaveLength(1);
  });

  it("refuses when no public draw is running", async () => {
    await expect(openCard(fakeDb().tx, 1, "team-0")).rejects.toThrow("Aucun tirage public");
  });

  it("with the last card, saves round 1 as the cards say and draws round 2, nobody defending twice the same problem", async () => {
    for (let i = 0; i < 35; i++) expect((await openCard(db.tx, 36 - i, teamIds[i])).last).toBe(false);
    expect(db.state.pools).toHaveLength(0);
    expect((await openCard(db.tx, 1, teamIds[35])).last).toBe(true);

    const [first, second] = [1, 2].map((round) => db.state.pools.filter((p) => p.round === round));
    expect([first.length, second.length]).toEqual([12, 12]);
    expect(new Set(first.map((p) => p.centerDayId))).toEqual(new Set(["fri"]));
    expect(new Set(second.map((p) => p.centerDayId))).toEqual(new Set(["sat"]));
    for (const card of db.state.ceremony!.cards) {
      const passage = first.find((p) => p.label === `A${card.pool}`)!.passages.create.find((p) => p.slot === card.slot)!;
      expect([passage.defenderTeamId, passage.problemNumber]).toEqual([card.teamId, card.problemNumber]);
      const again = second.flatMap((p) => p.passages.create).find((p) => p.defenderTeamId === card.teamId)!;
      expect(again.problemNumber).not.toBe(card.problemNumber);
    }
    await expect(openCard(db.tx, 1, teamIds[35])).rejects.toThrow(ConflictError);
  });

  it("does not take the last card while pools were made some other way meanwhile", async () => {
    for (let i = 0; i < 35; i++) await openCard(db.tx, i + 1, teamIds[i]);
    db.state.pools.push({} as Pool);
    await expect(openCard(db.tx, 36, teamIds[35])).rejects.toThrow(ConflictError);
  });
});

describe("ceremonyView", () => {
  it("says nothing of what is behind a closed card", async () => {
    const { state, tx } = fakeDb();
    await startCeremony(tx, "A");
    await openCard(tx, 5, "team-0");
    const view = ceremonyView(state.ceremony!);
    const open = view.cards.find((c) => c.number === 5)!;
    expect(open).toEqual({ number: 5, teamId: "team-0", problemNumber: state.ceremony!.cards[4].problemNumber, pool: `A${state.ceremony!.cards[4].pool}`, slot: state.ceremony!.cards[4].slot });
    for (const card of view.cards.filter((c) => c.number !== 5)) {
      expect(card).toEqual({ number: card.number, teamId: null, problemNumber: null, pool: null, slot: null });
    }
  });

  it("lists the cards by number", async () => {
    const { state, tx } = fakeDb();
    await startCeremony(tx, "A");
    state.ceremony!.cards.reverse();
    expect(ceremonyView(state.ceremony!).cards.map((c) => c.number)).toEqual(Array.from({ length: 36 }, (_, i) => i + 1));
  });
});
