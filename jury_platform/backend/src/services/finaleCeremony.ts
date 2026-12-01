import type { Prisma } from "@prisma/client";
import { dealSeats, drawRound2, round1From, type Seat } from "../algorithms/finaleDraw";
import { QUALIFS_PROBLEMS, shuffle } from "../algorithms/poolDraw";
import { BadRequestError, ConflictError, NotFoundError } from "../utils/errors";
import { roundDays, saveFinaleRounds } from "./finaleDraw";

// The public draw of the finale. Round 1's 36 places are dealt behind cards
// numbered 1 to 36; an admin calls the teams one by one, each chooses a card
// and opens it on the problem it defends, with its pool and its time. The
// last card saves round 1 as the cards say and draws round 2 by itself, at
// random but for the one rule (algorithms/finaleDraw.ts), all at once: there
// is never half a draw.
//
// What a closed card hides stays on the server until it is opened. A number
// tells nothing either: were the cards laid out by pool and time, the last
// teams could work out what is left from what is open.

type Tx = Prisma.TransactionClient;

// One change to the finale's draw at a time: the others wait for this one to
// be saved, then see it
export async function lockFinaleDraw(tx: Tx): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "FinalistList" WHERE id = 1 FOR UPDATE`;
}

const find = (tx: Tx) => tx.finaleCeremony.findUnique({ where: { id: 1 }, include: { cards: true } });

const isRunning = (ceremony: { cards: { teamId: string | null }[] } | null) => Boolean(ceremony?.cards.some((c) => c.teamId === null));

// Within a transaction of its own, like everything below: the first thing it
// does is to wait for its turn
export async function startCeremony(tx: Tx, startedBy: string): Promise<void> {
  await lockFinaleDraw(tx);
  const list = await tx.finalistList.findUnique({ where: { id: 1 } });
  if (!list) throw new BadRequestError("Arrêtez d'abord la liste des finalistes");
  await roundDays(tx);
  await assertNoPools(tx);
  if (isRunning(await find(tx))) throw new ConflictError("Un tirage public est déjà en cours");

  await tx.finaleCeremony.deleteMany({}); // an ended one, whose pools are gone
  await tx.finaleCeremony.create({
    data: {
      id: 1,
      startedBy,
      callOrder: shuffle(list.teamIds),
      cards: { create: dealSeats(list.teamIds.length, QUALIFS_PROBLEMS).map((seat, i) => ({ number: i + 1, ...seat })) },
    },
  });
}

export async function openCard(tx: Tx, number: number, teamId: string): Promise<Seat & { number: number; last: boolean }> {
  await lockFinaleDraw(tx);
  const ceremony = await find(tx);
  if (!ceremony || !isRunning(ceremony)) throw new ConflictError("Aucun tirage public n'est en cours");
  const card = ceremony.cards.find((c) => c.number === number);
  if (!card) throw new NotFoundError(`Il n'y a pas de carte ${number}`);
  if (card.teamId) throw new ConflictError(`La carte ${number} est déjà ouverte`);
  if (!ceremony.callOrder.includes(teamId)) throw new BadRequestError("Cette équipe n'est pas en finale");
  if (ceremony.cards.some((c) => c.teamId === teamId)) throw new ConflictError("Cette équipe a déjà ouvert une carte");

  await tx.finaleCard.update({ where: { number }, data: { teamId, openedAt: new Date() } });
  const opened = ceremony.cards.map((c) => ({ ...c, teamId: c.number === number ? teamId : c.teamId }));
  const placed = opened.flatMap((c) => (c.teamId ? [{ ...c, teamId: c.teamId }] : []));
  const last = placed.length === opened.length;
  if (last) {
    await assertNoPools(tx);
    const round1 = round1From(placed);
    await saveFinaleRounds(tx, await roundDays(tx), { round1, round2: drawRound2(round1, QUALIFS_PROBLEMS) });
  }
  return { number, problemNumber: card.problemNumber, pool: card.pool, slot: card.slot, last };
}

async function assertNoPools(tx: Tx) {
  if ((await tx.pool.count({ where: { centerDay: { center: "finale" } } })) > 0) {
    throw new ConflictError("Un tirage existe déjà : effacez-le avant d'en refaire un");
  }
}

// What the page may know: nothing of the cards still closed
interface CeremonyRow {
  startedAt: Date;
  startedBy: string;
  callOrder: string[];
  cards: (Seat & { number: number; teamId: string | null })[];
}

export function ceremonyView({ startedAt, startedBy, callOrder, cards }: CeremonyRow) {
  return {
    startedAt,
    startedBy,
    callOrder,
    cards: [...cards].sort((a, b) => a.number - b.number).map(({ number, teamId, problemNumber, pool, slot }) =>
      teamId === null
        ? { number, teamId: null, problemNumber: null, pool: null, slot: null }
        : { number, teamId, problemNumber, pool: `A${pool}`, slot }),
  };
}
