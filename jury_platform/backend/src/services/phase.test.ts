import { describe, expect, it } from "vitest";
import type { Prisma } from "@prisma/client";
import { assertOralOpen, assertWritable, copyCriteria, phaseWhere, reopenFinale, startFinale } from "./phase";
import { BadRequestError, ConflictError, ForbiddenError } from "../utils/errors";

// The few tables these functions touch, in memory
type Row = Record<string, unknown>;
function fakeDb(seed: { criteria?: Row[]; weights?: Row[]; finalePools?: number; closedCards?: number } = {}) {
  const state = {
    criteria: [...(seed.criteria ?? [])],
    weights: [...(seed.weights ?? [])],
    list: null as Row | null,
    finalePools: seed.finalePools ?? 0,
  };
  const matches = (row: Row, where: Row = {}) => Object.entries(where).every(([k, v]) => row[k] === v);
  const tx = {
    finalistList: {
      create: async ({ data }: { data: Row }) => (state.list = { id: 1, ...data }),
      count: async () => (state.list ? 1 : 0),
      deleteMany: async () => ((state.list = null), { count: 1 }),
    },
    criterion: {
      findMany: async ({ where }: { where?: Row } = {}) => state.criteria.filter((c) => matches(c, where)),
      createMany: async ({ data }: { data: Row[] }) => {
        data.forEach((d, i) => state.criteria.push({ id: `new${state.criteria.length + i}`, ...d }));
        return { count: data.length };
      },
      deleteMany: async ({ where }: { where: Row }) => {
        const before = state.criteria.length;
        state.criteria = state.criteria.filter((c) => !matches(c, where));
        return { count: before - state.criteria.length };
      },
    },
    finalWeights: {
      findUnique: async ({ where }: { where: Row }) => state.weights.find((w) => matches(w, where)) ?? null,
      create: async ({ data }: { data: Row }) => (state.weights.push(data), data),
      deleteMany: async ({ where }: { where: Row }) => {
        state.weights = state.weights.filter((w) => !matches(w, where));
        return { count: 1 };
      },
    },
    pool: { count: async () => state.finalePools },
    finaleCard: { count: async () => seed.closedCards ?? 0 },
    finaleCeremony: { deleteMany: async () => ({ count: 0 }) },
  };
  return { state, tx: tx as unknown as Prisma.TransactionClient };
}

const QUALIF_WEIGHTS = { id: 1, phase: "qualifs", defender: 9, opponent: 3, reporter: 2, report: 5, problemWeights: { 1: 25 }, reportDefendedOnly: true };
const criteria = () => [
  { id: "o1", label: "Exposé", coefficient: 2, type: "oral", role: "defender", problemNumber: null, theme: "Débat", description: null, order: 1, phase: "qualifs" },
  { id: "r1", label: "Rigueur", coefficient: 3, type: "report", role: null, problemNumber: 1, theme: null, description: null, order: 1, phase: "qualifs" },
];

describe("phaseWhere", () => {
  it("reads the qualifiers when no phase is asked for", () => {
    expect(phaseWhere({})).toEqual({ phase: "qualifs" });
  });

  it("reads the finale when asked", () => {
    expect(phaseWhere({ phase: "finale" })).toEqual({ phase: "finale" });
  });

  it("refuses anything else", () => {
    expect(() => phaseWhere({ phase: "demi" })).toThrow(BadRequestError);
  });
});

describe("startFinale", () => {
  it("copies the oral criteria only, as finale criteria", async () => {
    const { state, tx } = fakeDb({ criteria: criteria(), weights: [QUALIF_WEIGHTS] });
    await startFinale(tx, ["A", "B"], "Ines Admin");
    const finale = state.criteria.filter((c) => c.phase === "finale");
    expect(finale).toHaveLength(1);
    expect(finale[0]).toMatchObject({ label: "Exposé", type: "oral", role: "defender", coefficient: 2 });
    expect(state.criteria.filter((c) => c.phase === "qualifs")).toHaveLength(2);
  });

  it("gives the finale its own weights, a copy of the qualifier ones", async () => {
    const { state, tx } = fakeDb({ criteria: criteria(), weights: [QUALIF_WEIGHTS] });
    await startFinale(tx, ["A"], "Ines Admin");
    expect(state.weights.find((w) => w.phase === "finale")).toEqual({ ...QUALIF_WEIGHTS, id: 2, phase: "finale" });
  });

  it("stores the list with who fixed it", async () => {
    const { state, tx } = fakeDb({ weights: [QUALIF_WEIGHTS] });
    await startFinale(tx, ["A", "B"], "Ines Admin");
    expect(state.list).toMatchObject({ teamIds: ["A", "B"], fixedBy: "Ines Admin" });
  });
});

describe("reopenFinale", () => {
  it("refuses while finale pools exist", async () => {
    const { tx } = fakeDb({ finalePools: 3 });
    await expect(reopenFinale(tx)).rejects.toThrow(ConflictError);
    await expect(reopenFinale(tx)).rejects.toThrow("Des poules de la finale existent : effacez le tirage avant de rouvrir la liste");
  });

  it("refuses while the public draw is under way", async () => {
    const { state, tx } = fakeDb({ closedCards: 12 });
    await startFinale(tx, ["A"], "Ines Admin").catch(() => {});
    await expect(reopenFinale(tx)).rejects.toThrow("Un tirage public est en cours");
    expect(state.list).not.toBeNull();
  });

  it("removes the list, the finale criteria and the finale weights", async () => {
    const { state, tx } = fakeDb({ criteria: criteria(), weights: [QUALIF_WEIGHTS] });
    await startFinale(tx, ["A"], "Ines Admin");
    await reopenFinale(tx);
    expect(state.list).toBeNull();
    expect(state.criteria.map((c) => c.id)).toEqual(["o1", "r1"]);
    expect(state.weights).toEqual([QUALIF_WEIGHTS]);
  });
});

describe("assertWritable", () => {
  const LOCKED = "Les qualifications sont archivées : lecture seule.";
  const started = async () => {
    const { tx } = fakeDb({ weights: [QUALIF_WEIGHTS] });
    await startFinale(tx, ["A"], "Ines Admin");
    return tx;
  };

  it("lets everything through before the finale", async () => {
    const { tx } = fakeDb();
    await expect(assertWritable(tx, { center: "rabat" })).resolves.toBeUndefined();
    await expect(assertWritable(tx, { phase: "qualifs" })).resolves.toBeUndefined();
  });

  it("refuses qualifier data once the finale has started", async () => {
    const tx = await started();
    await expect(assertWritable(tx, { center: "rabat" })).rejects.toThrow(ForbiddenError);
    await expect(assertWritable(tx, { center: "rabat" })).rejects.toThrow(LOCKED);
    await expect(assertWritable(tx, { phase: "qualifs" })).rejects.toThrow(LOCKED);
  });

  it("always lets the finale through", async () => {
    const tx = await started();
    await expect(assertWritable(tx, { center: "finale" })).resolves.toBeUndefined();
    await expect(assertWritable(tx, { phase: "finale" })).resolves.toBeUndefined();
  });
});

describe("copyCriteria", () => {
  const grids = () => [
    { id: "a1", label: "Rigueur", coefficient: 3, type: "report", role: null, problemNumber: 1, theme: null, description: null, order: 1, phase: "qualifs" },
    { id: "a2", label: "Clarté", coefficient: 2, type: "report", role: null, problemNumber: 2, theme: null, description: null, order: 1, phase: "qualifs" },
    { id: "b1", label: "Extension", coefficient: 4, type: "report", role: null, problemNumber: 1, theme: null, description: null, order: 1, phase: "finale" },
  ];

  it("copies a finale grid onto another problem, part A untouched", async () => {
    const { state, tx } = fakeDb({ criteria: grids() });
    const copied = await copyCriteria(tx, { from: 1, to: 2, phase: "finale" });
    expect(copied.map((c) => c.label)).toEqual(["Extension"]);
    expect(state.criteria.filter((c) => c.problemNumber === 2 && c.phase === "finale").map((c) => c.label)).toEqual(["Extension"]);
    expect(state.criteria.find((c) => c.id === "a2")).toBeDefined();
  });

  it("replaces only the same phase's grid of the target problem", async () => {
    const { state, tx } = fakeDb({ criteria: grids() });
    await copyCriteria(tx, { from: 1, to: 2, phase: "qualifs" });
    expect(state.criteria.filter((c) => c.problemNumber === 2).map((c) => c.label)).toEqual(["Rigueur"]);
    expect(state.criteria.find((c) => c.id === "b1")).toBeDefined();
  });
});

describe("assertOralOpen", () => {
  const passageOf = (center: string) =>
    ({ passage: { findUnique: async () => ({ pool: { centerDay: { center } } }) }, finalistList: { count: async () => 1 } }) as unknown as Prisma.TransactionClient;

  it("refuses a finale passage: its grading isn't open, and a note would freeze the draw", async () => {
    await expect(assertOralOpen(passageOf("finale"), "p")).rejects.toThrow("La notation de la finale n'est pas encore ouverte.");
  });

  it("refuses a qualifier passage once the finale has started", async () => {
    await expect(assertOralOpen(passageOf("rabat"), "p")).rejects.toThrow("Les qualifications sont archivées : lecture seule.");
  });
});
