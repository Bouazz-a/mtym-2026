import { Router } from "express";
import { z } from "zod";
import { db } from "../db";
import { adminOnly } from "../middleware/auth";
import { audit } from "../services/audit";
import { FINALISTS, reopenFinale, startFinale } from "../services/phase";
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
    await reopenFinale(tx);
    await audit(tx, req.user!, {
      category: "Finale",
      action: "finale.reopen",
      summary: `Liste des finalistes rouverte (arrêtée par ${list.fixedBy}) : les qualifications sont de nouveau modifiables`,
    });
  });
  res.status(204).send();
}));

export default router;
