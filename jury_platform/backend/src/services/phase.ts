import type { Center, Phase, Prisma } from "@prisma/client";
import { BadRequestError, ConflictError, ForbiddenError } from "../utils/errors";

// The two phases: the qualifiers, now an archive, and the finale. The finale
// starts when an admin fixes its finalists (FinalistList): from then on the
// qualifiers are read only (assertWritable), and the finale has its own oral
// criteria and final weights, copied from the qualifier ones.

export const FINALISTS = 36;

type Db = Prisma.TransactionClient;

// A read's phase, from its query string: the qualifiers unless asked, so
// every reader written before the finale keeps getting qualifier data
export function phaseWhere(query: { phase?: unknown }): { phase: Phase } {
  const phase = query.phase ?? "qualifs";
  if (phase !== "qualifs" && phase !== "finale") throw new BadRequestError("Phase inconnue");
  return { phase };
}

export async function finaleStarted(db: Db): Promise<boolean> {
  return (await db.finalistList.count()) > 0;
}

export async function startFinale(tx: Db, teamIds: string[], fixedBy: string): Promise<void> {
  await tx.finalistList.create({ data: { id: 1, teamIds, fixedBy } });
  const oral = await tx.criterion.findMany({ where: { type: "oral", phase: "qualifs" } });
  await tx.criterion.createMany({ data: oral.map(({ id: _id, ...c }) => ({ ...c, phase: "finale" as const })) });
  const weights = await tx.finalWeights.findUnique({ where: { phase: "qualifs" } });
  const { id: _id, phase: _phase, ...values } = weights ?? {};
  await tx.finalWeights.create({ data: { ...values, problemWeights: weights?.problemWeights ?? undefined, id: 2, phase: "finale" } });
}

// The public draw of the finale is under way: some of its cards are closed
export async function ceremonyRunning(db: Db): Promise<boolean> {
  return (await db.finaleCard.count({ where: { teamId: null } })) > 0;
}

export async function reopenFinale(tx: Db): Promise<void> {
  if ((await tx.pool.count({ where: { centerDay: { center: "finale" } } })) > 0) {
    throw new ConflictError("Des poules de la finale existent : effacez le tirage avant de rouvrir la liste");
  }
  if (await ceremonyRunning(tx)) throw new ConflictError("Un tirage public est en cours : annulez-le avant de rouvrir la liste");
  await tx.finaleCeremony.deleteMany({}); // an ended one, whose pools are gone
  await tx.finalistList.deleteMany({});
  await tx.criterion.deleteMany({ where: { phase: "finale" } });
  await tx.finalWeights.deleteMany({ where: { phase: "finale" } });
}

// Every change to qualifier data goes through here: refused once the finale
// has started. A target is qualifier data by its center (pools, passages,
// duos, center days and the notes on them) or its phase (criteria, weights).
export async function assertWritable(db: Db, target: { center: Center } | { phase: Phase }): Promise<void> {
  const qualifs = "center" in target ? target.center !== "finale" : target.phase === "qualifs";
  if (qualifs && (await finaleStarted(db))) throw new ForbiddenError("Les qualifications sont archivées : lecture seule.");
}

// The same, for a change to a passage or to a note on it
export async function assertPassageWritable(db: Db, passageId: string): Promise<void> {
  const passage = await db.passage.findUnique({ where: { id: passageId }, select: { pool: { select: { centerDay: { select: { center: true } } } } } });
  const center = passage?.pool.centerDay?.center;
  if (center) await assertWritable(db, { center });
}

// A juror's oral note: refused on a qualifier passage once the finale has
// started. Returns the passage's phase, whose oral grids apply.
export async function assertOralOpen(db: Db, passageId: string): Promise<Phase> {
  await assertPassageWritable(db, passageId);
  return passagePhase(db, passageId);
}

export async function passagePhase(db: Db, passageId: string): Promise<Phase> {
  const passage = await db.passage.findUnique({ where: { id: passageId }, select: { pool: { select: { centerDay: { select: { center: true } } } } } });
  return passage?.pool.centerDay?.center === "finale" ? "finale" : "qualifs";
}

// Problem `to`'s report grid becomes a copy of problem `from`'s, within one
// phase: a part B grid is copied onto part B, never over part A
export async function copyCriteria(tx: Db, { from, to, phase }: { from: number; to: number; phase: Phase }) {
  const source = await tx.criterion.findMany({ where: { type: "report", problemNumber: from, phase }, orderBy: { order: "asc" } });
  if (source.length === 0) throw new BadRequestError(`La grille du problème ${from} est vide : rien à copier`);
  await tx.criterion.deleteMany({ where: { type: "report", problemNumber: to, phase } });
  await tx.criterion.createMany({ data: source.map(({ id: _id, ...c }) => ({ ...c, problemNumber: to })) });
  return tx.criterion.findMany({ where: { type: "report", problemNumber: to, phase }, orderBy: { order: "asc" } });
}
