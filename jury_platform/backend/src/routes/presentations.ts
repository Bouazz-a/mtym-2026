import { Router } from "express";
import { db } from "../db";
import { authenticate } from "../middleware/auth";
import { juryCanAccessFinaleDayFile, juryCanAccessPresentation } from "../services/access";
import { REPORT_URL_TTL, signedReportUrl } from "../services/reportFiles";
import { asyncRoute, ForbiddenError, NotFoundError } from "../utils/errors";

const router = Router();

// GET /api/presentations/:id/url -> { url, expiresIn } — a short-lived link
// to the PDF a team shows when it defends, kept with the reports in the main
// site's private bucket.
router.get("/:id/url", authenticate, asyncRoute(async (req, res) => {
  const user = req.user!;
  const presentation = await db.teamPresentation.findUnique({ where: { id: req.params.id } });
  if (!presentation) throw new NotFoundError("Presentation not found");

  if (user.role === "jury" && !(await juryCanAccessPresentation(user.id, presentation.teamId, presentation.problemNumber))) {
    throw new ForbiddenError("Vous ne jugez pas cette défense");
  }

  res.json({ url: await signedReportUrl(presentation.fileUrl), expiresIn: REPORT_URL_TTL });
}));

// GET /api/presentations/finale/:id/url and /api/presentations/synthesis/:id/url:
// the finale's presentation (the defender's) and synthesis (the opponent's)
router.get("/finale/:id/url", authenticate, asyncRoute(async (req, res) => {
  const file = await db.finalePresentation.findUnique({ where: { id: req.params.id } });
  if (!file) throw new NotFoundError("Presentation not found");
  if (req.user!.role === "jury" && !(await juryCanAccessFinaleDayFile(req.user!.id, file, "defender"))) {
    throw new ForbiddenError("Vous ne jugez pas cette défense");
  }
  res.json({ url: await signedReportUrl(file.fileUrl), expiresIn: REPORT_URL_TTL });
}));

router.get("/synthesis/:id/url", authenticate, asyncRoute(async (req, res) => {
  const file = await db.finaleSynthesis.findUnique({ where: { id: req.params.id } });
  if (!file) throw new NotFoundError("Synthesis not found");
  if (req.user!.role === "jury" && !(await juryCanAccessFinaleDayFile(req.user!.id, file, "opponent"))) {
    throw new ForbiddenError("Vous ne jugez pas cette opposition");
  }
  res.json({ url: await signedReportUrl(file.fileUrl), expiresIn: REPORT_URL_TTL });
}));

export default router;
