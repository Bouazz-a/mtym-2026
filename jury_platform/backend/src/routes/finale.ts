import { Router } from "express";
import { z } from "zod";
import { db } from "../db";
import { adminOnly } from "../middleware/auth";
import { audit } from "../services/audit";
import { ceremonyRunning, FINALISTS, reopenFinale, startFinale } from "../services/phase";
import { ceremonyView, lockFinaleDraw, openCard, startCeremony } from "../services/finaleCeremony";
import { planFinaleDraw, saveFinaleRounds } from "../services/finaleDraw";
import { clearDrawValidation, findPools } from "../services/pools";
import { asyncRoute, BadRequestError, ConflictError, NotFoundError } from "../utils/errors";

// The finale (services/phase.ts): its finalists, whose list switches the
// platform over to the finale and locks the qualifiers.
const router = Router();
router.use(...adminOnly);

const FinalistsSchema = z.object({
  teamIds: z
    .array(z.string().uuid())
    .length(FINALISTS, `La finale réunit ${FINALISTS} équipes`)
    .refine((ids) => new Set(ids).size === ids.length, "Une équipe apparaît deux fois"),
});

// GET /api/finale/finalists — the list, or null before the finale
router.get("/finalists", asyncRoute(async (_req, res) => {
  res.json(await db.finalistList.findUnique({ where: { id: 1 } }));
}));

// PUT /api/finale/finalists — { teamIds }, in the order of the ranking
router.put("/finalists", asyncRoute(async (req, res) => {
  const { teamIds } = FinalistsSchema.parse(req.body);
  if (await db.finalistList.findUnique({ where: { id: 1 } })) throw new ConflictError("La liste des finalistes est déjà arrêtée");
  const teams = await db.team.findMany({ where: { id: { in: teamIds } }, select: { id: true, quadrigram: true } });
  if (teams.length !== teamIds.length) throw new BadRequestError("Certaines équipes n'existent plus : rechargez la page");
  const quads = new Map(teams.map((t) => [t.id, t.quadrigram]));
  const fixedBy = `${req.user!.firstName} ${req.user!.lastName}`;

  await db.$transaction(async (tx) => {
    await startFinale(tx, teamIds, fixedBy);
    await audit(tx, req.user!, {
      category: "Finale",
      action: "finale.start",
      summary: `Liste des ${FINALISTS} finalistes arrêtée : la plateforme passe à la finale, les qualifications sont en lecture seule`,
      details: { finalistes: teamIds.map((id) => quads.get(id) ?? id) },
    });
  });
  res.json(await db.finalistList.findUnique({ where: { id: 1 } }));
}));

// DELETE /api/finale/finalists — reopens the list (only before the draw)
router.delete("/finalists", asyncRoute(async (req, res) => {
  const list = await db.finalistList.findUnique({ where: { id: 1 } });
  if (!list) throw new NotFoundError("Aucune liste arrêtée");
  await db.$transaction(async (tx) => {
    await lockFinaleDraw(tx);
    await reopenFinale(tx);
    await audit(tx, req.user!, {
      category: "Finale",
      action: "finale.reopen",
      summary: `Liste des finalistes rouverte (arrêtée par ${list.fixedBy}) : les qualifications sont de nouveau modifiables`,
    });
  });
  res.status(204).send();
}));

// GET /api/finale/files — the finale's files the import brought, per team
// (only teams that filed something): ids and problems, the files themselves
// through /reports/finale/:id/url and /presentations/{finale,synthesis}/:id/url
router.get("/files", asyncRoute(async (_req, res) => {
  const files = { select: { id: true, problemNumber: true }, orderBy: { problemNumber: "asc" as const } };
  res.json(await db.team.findMany({
    where: { OR: [{ finaleReports: { some: {} } }, { finalePresentations: { some: {} } }, { finaleSyntheses: { some: {} } }] },
    select: { id: true, quadrigram: true, name: true, finaleReports: files, finalePresentations: files, finaleSyntheses: files },
    orderBy: { quadrigram: "asc" },
  }));
}));

// ─── The draw ─────────────────────────────────────────────────────────

const drawSummary = (how: string) => `${how} : 12 poules au tour 1, 12 au tour 2`;

// POST /api/finale/draw — both rounds at once, on the two finale days
router.post("/draw", asyncRoute(async (req, res) => {
  await db.$transaction(async (tx) => {
    await lockFinaleDraw(tx);
    const list = await tx.finalistList.findUnique({ where: { id: 1 } });
    if (!list) throw new BadRequestError("Arrêtez d'abord la liste des finalistes");
    if (await ceremonyRunning(tx)) throw new ConflictError("Un tirage public est en cours : terminez-le ou annulez-le");
    if ((await tx.pool.count({ where: { centerDay: { center: "finale" } } })) > 0) {
      throw new ConflictError("Un tirage existe déjà : effacez-le avant d'en refaire un");
    }
    const days = await tx.centerDay.findMany({ where: { center: "finale" }, select: { id: true, date: true } });
    const { round1, round2 } = planFinaleDraw(list.teamIds, days);
    await saveFinaleRounds(tx, [round1.dayId, round2.dayId], { round1: round1.pools, round2: round2.pools });
    await audit(tx, req.user!, { category: "Finale", action: "finale.draw", summary: drawSummary("Tirage de la finale, d'un coup") });
  }, { timeout: 20_000 });
  res.status(201).json(await findPools({ centerDay: { center: "finale" } }));
}));

// DELETE /api/finale/draw — both rounds' pools, and the public draw (running
// or done): all of it or nothing
router.delete("/draw", asyncRoute(async (req, res) => {
  await db.$transaction(async (tx) => {
    await lockFinaleDraw(tx);
    const orals = await tx.oralEvaluation.count({ where: { passage: { pool: { centerDay: { center: "finale" } } } } });
    if (orals + (await tx.finaleReportEvaluation.count()) > 0) {
      throw new ConflictError("Des passages de la finale sont déjà notés : le tirage ne peut plus être effacé");
    }
    const opened = await tx.finaleCard.count({ where: { NOT: { teamId: null } } });
    const running = await ceremonyRunning(tx);
    await tx.finaleCeremony.deleteMany({});
    const { count } = await tx.pool.deleteMany({ where: { centerDay: { center: "finale" } } });
    if (!running && count === 0) throw new NotFoundError("Aucun tirage à effacer");
    for (const day of await tx.centerDay.findMany({ where: { center: "finale" } })) await clearDrawValidation(tx, day.id);
    await audit(tx, req.user!, {
      category: "Finale",
      action: "finale.draw.cancel",
      summary: running
        ? `Tirage public de la finale annulé (${opened} carte${opened > 1 ? "s" : ""} ouverte${opened > 1 ? "s" : ""})`
        : `Tirage de la finale effacé (${count} poules supprimées)`,
    });
  });
  res.status(204).send();
}));

// ─── The public draw, card by card (services/finaleCeremony.ts) ───────

const findCeremony = async () => {
  const ceremony = await db.finaleCeremony.findUnique({ where: { id: 1 }, include: { cards: true } });
  return ceremony && ceremonyView(ceremony);
};

// GET /api/finale/ceremony — the cards as they are now, or null
router.get("/ceremony", asyncRoute(async (_req, res) => {
  res.json(await findCeremony());
}));

// POST /api/finale/ceremony — deals the cards and draws the order of calls
router.post("/ceremony", asyncRoute(async (req, res) => {
  await db.$transaction(async (tx) => {
    await startCeremony(tx, `${req.user!.firstName} ${req.user!.lastName}`);
    await audit(tx, req.user!, { category: "Finale", action: "finale.ceremony.start", summary: "Tirage public de la finale ouvert : cartes distribuées, ordre d'appel tiré au sort" });
  });
  res.status(201).json(await findCeremony());
}));

// POST /api/finale/ceremony/cards/:number — { teamId }: the team opens it
router.post("/ceremony/cards/:number", asyncRoute(async (req, res) => {
  const number = z.coerce.number().int().parse(req.params.number);
  const { teamId } = z.object({ teamId: z.string().uuid() }).parse(req.body);
  await db.$transaction(async (tx) => {
    const card = await openCard(tx, number, teamId);
    const team = await tx.team.findUnique({ where: { id: teamId }, select: { quadrigram: true } });
    await audit(tx, req.user!, {
      category: "Finale",
      action: "finale.ceremony.card",
      summary: `Carte ${number} ouverte par ${team?.quadrigram ?? "?"} : défend le problème ${card.problemNumber} (passage A${card.pool}P${card.slot})`,
    });
    if (card.last) await audit(tx, req.user!, { category: "Finale", action: "finale.draw", summary: drawSummary("Tirage public de la finale terminé") });
  }, { timeout: 20_000 });
  res.json(await findCeremony());
}));

export default router;
