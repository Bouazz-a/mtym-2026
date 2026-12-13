import { Router } from "express";
import { z } from "zod";
import { db } from "../db";
import { adminOnly } from "../middleware/auth";
import { audit } from "../services/audit";
import { sendMail, mailConfigured } from "../services/mailer";
import { recipientsOf, TEMPLATE_VARIABLES, unknownVariables, type MailTemplate } from "../services/convocation";
import {
  composeConvocation, composeFinaleConvocation, DEFAULT_TEMPLATES, logoAttachment, mailTemplate, TEMPLATE_ID, withInlineLogo,
} from "../services/mailings";
import { phaseWhere } from "../services/phase";
import { asyncRoute, BadRequestError, ConflictError, NotFoundError } from "../utils/errors";

// Convocation emails to the teams — mounted under /api/mailings, admins
// only. One team per request (the page loops over a day), so sending a
// whole day never runs into a request timeout.
const router = Router();
router.use(...adminOnly);

type Status = "never" | "sent" | "outdated";

// The finale's convocations: one email per finalist for both rounds,
// recorded as the finale's. ?phase=finale on every route below.
const isFinale = (query: { phase?: unknown }) => phaseWhere(query).phase === "finale";

// GET /api/mailings?phase=finale — each team of the finale's pools, its
// passages of both rounds, and whether its convocation was sent
async function finaleBoard() {
  const passages = await db.passage.findMany({
    where: { pool: { centerDay: { center: "finale" } } },
    include: { pool: { select: { label: true, round: true } } },
  });
  const ids = [...new Set(passages.flatMap((p) => [p.defenderTeamId, p.opponentTeamId, p.reporterTeamId]))];
  const teams = await db.team.findMany({
    where: { id: { in: ids } },
    include: { contacts: true, mailings: { where: { phase: "finale" }, orderBy: { sentAt: "desc" }, take: 1 } },
    orderBy: { quadrigram: "asc" },
  });
  const reports = await db.finaleReport.findMany({ where: { teamId: { in: ids } }, select: { teamId: true, problemNumber: true } });
  const hasReport = new Set(reports.map((r) => `${r.teamId}:${r.problemNumber}`));
  const quad = new Map(teams.map((t) => [t.id, t.quadrigram]));
  const drawn = (await db.pool.count({ where: { centerDay: { center: "finale" }, round: 2 } })) > 0;
  const against = (p: (typeof passages)[number] | undefined) =>
    p && { problem: p.problemNumber, defender: quad.get(p.defenderTeamId) ?? "?", reportFiled: hasReport.has(`${p.defenderTeamId}:${p.problemNumber}`) };
  return {
    mailConfigured: mailConfigured(),
    drawValidated: drawn, // both rounds drawn: the pools don't move any more
    teams: teams.map((t) => {
      const rounds = [1, 2].map((round) => {
        const mine = passages.filter((p) => p.pool.round === round);
        const defense = mine.find((p) => p.defenderTeamId === t.id);
        return {
          round,
          pool: defense?.pool.label ?? null,
          defense: defense ? { problem: defense.problemNumber } : null,
          opposition: against(mine.find((p) => p.opponentTeamId === t.id)) ?? null,
          report: against(mine.find((p) => p.reporterTeamId === t.id)) ?? null,
        };
      });
      const last = t.mailings[0];
      return {
        teamId: t.id,
        quadrigram: t.quadrigram,
        name: t.name,
        members: (t.members as unknown[]).length,
        recipients: recipientsOf(t.contacts).length,
        inPool: true,
        pool: rounds.map((r) => r.pool).filter(Boolean).join(", ") || null,
        defense: rounds[0].defense,
        opposition: rounds[0].opposition,
        report: rounds[0].report,
        rounds,
        status: last ? "sent" : "never",
        sentAt: last?.sentAt ?? null,
        sentBy: last?.sentBy ?? null,
      };
    }),
  };
}

// GET /api/mailings?centerDayId= — each team of the day: its recipients,
// its problems per role, missing reports, and whether it was sent (again
// needed when the day's draw was validated after the send)
router.get("/", asyncRoute(async (req, res) => {
  if (isFinale(req.query)) return void res.json(await finaleBoard());
  const centerDayId = z.string().uuid().parse(req.query.centerDayId);
  const day = await db.centerDay.findUnique({ where: { id: centerDayId } });
  if (!day) throw new NotFoundError("Center day not found");

  const teams = await db.team.findMany({
    where: { centerDayId },
    include: { contacts: true, mailings: { where: { phase: "qualifs" }, orderBy: { sentAt: "desc" }, take: 1 } },
    orderBy: { quadrigram: "asc" },
  });
  const passages = await db.passage.findMany({ where: { pool: { centerDayId } }, include: { pool: { select: { label: true } } } });
  const reports = await db.teamReport.findMany({
    where: { teamId: { in: teams.map((t) => t.id) } },
    select: { teamId: true, problemNumber: true },
  });
  const hasReport = new Set(reports.map((r) => `${r.teamId}:${r.problemNumber}`));
  const quad = new Map(teams.map((t) => [t.id, t.quadrigram]));

  res.json({
    mailConfigured: mailConfigured(),
    drawValidated: Boolean(day.drawValidatedAt),
    teams: teams.map((t) => {
      const defense = passages.find((p) => p.defenderTeamId === t.id);
      const opposition = passages.find((p) => p.opponentTeamId === t.id);
      const report = passages.find((p) => p.reporterTeamId === t.id);
      const against = (p: typeof opposition) =>
        p && { problem: p.problemNumber, defender: quad.get(p.defenderTeamId) ?? "?", reportFiled: hasReport.has(`${p.defenderTeamId}:${p.problemNumber}`) };
      const last = t.mailings[0];
      const status: Status = !last
        ? "never"
        : !day.drawValidatedAt || last.sentAt < day.drawValidatedAt ? "outdated" : "sent";
      return {
        teamId: t.id,
        quadrigram: t.quadrigram,
        name: t.name,
        members: (t.members as unknown[]).length,
        recipients: recipientsOf(t.contacts).length,
        inPool: Boolean(defense),
        pool: defense?.pool.label ?? null,
        defense: defense ? { problem: defense.problemNumber } : null,
        opposition: against(opposition) ?? null,
        report: against(report) ?? null,
        status,
        sentAt: last?.sentAt ?? null,
        sentBy: last?.sentBy ?? null,
      };
    }),
  });
}));

// ─── The admin's words: subject, title, opening ──────────────────────

// The template, cleaned up and checked: a one-line subject and title, an
// opening of paragraphs, and only {variables} that exist
function parseTemplate(body: unknown): MailTemplate {
  const raw = z.object({ subject: z.string(), title: z.string(), intro: z.string() }).parse(body);
  const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
  const template = { subject: oneLine(raw.subject), title: oneLine(raw.title), intro: raw.intro.replace(/\r\n?/g, "\n").trim() };
  if (!template.subject) throw new BadRequestError("L'objet ne peut pas être vide");
  if (!template.title) throw new BadRequestError("Le titre ne peut pas être vide");
  if (template.subject.length > 200 || template.title.length > 200) {
    throw new BadRequestError("L'objet et le titre font 200 caractères au plus");
  }
  if (template.intro.length > 5000) throw new BadRequestError("Le texte d'ouverture fait 5 000 caractères au plus");
  const unknown = unknownVariables(`${template.subject} ${template.title} ${template.intro}`);
  if (unknown.length > 0) {
    const known = Object.keys(TEMPLATE_VARIABLES).map((v) => `{${v}}`).join(", ");
    throw new BadRequestError(`Variable${unknown.length > 1 ? "s" : ""} inconnue${unknown.length > 1 ? "s" : ""} : ${unknown.map((v) => `{${v}}`).join(", ")}. Possibles : ${known}`);
  }
  return template;
}

// The template as the editor needs it: the current one, the defaults to go
// back to, the variables, and who changed it last (null: the defaults)
async function templateInfo(finale: boolean) {
  const phase = finale ? "finale" : "qualifs";
  const saved = await db.mailTemplate.findUnique({ where: { id: TEMPLATE_ID[phase] } });
  return {
    template: await mailTemplate(phase),
    defaults: DEFAULT_TEMPLATES[phase],
    variables: TEMPLATE_VARIABLES,
    updatedAt: saved?.updatedAt ?? null,
    updatedBy: saved?.updatedBy ?? null,
  };
}

const FIELD_NAMES: Record<keyof MailTemplate, string> = { subject: "objet", title: "titre", intro: "ouverture" };

// GET /api/mailings/template
router.get("/template", asyncRoute(async (req, res) => {
  res.json(await templateInfo(isFinale(req.query)));
}));

// PUT /api/mailings/template — { subject, title, intro }: every email from
// now on (the ones already sent stay as they were)
router.put("/template", asyncRoute(async (req, res) => {
  const template = parseTemplate(req.body);
  const finale = isFinale(req.query);
  const id = TEMPLATE_ID[finale ? "finale" : "qualifs"];
  const before = await mailTemplate(finale ? "finale" : "qualifs");
  const changed = (Object.keys(FIELD_NAMES) as (keyof MailTemplate)[]).filter((k) => before[k] !== template[k]);
  if (changed.length > 0) {
    const updatedBy = `${req.user!.firstName} ${req.user!.lastName}`;
    await db.$transaction(async (tx) => {
      await tx.mailTemplate.upsert({ where: { id }, create: { id, ...template, updatedBy }, update: { ...template, updatedBy } });
      await audit(tx, req.user!, {
        category: "Convocations",
        action: "mail.template",
        summary: `Texte des convocations${finale ? " de la finale" : ""} modifié : ${changed.map((k) => FIELD_NAMES[k]).join(", ")}`,
        details: { before: Object.fromEntries(changed.map((k) => [FIELD_NAMES[k], before[k]])), after: Object.fromEntries(changed.map((k) => [FIELD_NAMES[k], template[k]])) },
      });
    });
  }
  res.json(await templateInfo(finale));
}));

// DELETE /api/mailings/template — back to the default text
router.delete("/template", asyncRoute(async (req, res) => {
  const finale = isFinale(req.query);
  const before = await mailTemplate(finale ? "finale" : "qualifs");
  await db.$transaction(async (tx) => {
    const { count } = await tx.mailTemplate.deleteMany({ where: { id: TEMPLATE_ID[finale ? "finale" : "qualifs"] } });
    if (count > 0) {
      await audit(tx, req.user!, {
        category: "Convocations",
        action: "mail.template.reset",
        summary: `Texte des convocations${finale ? " de la finale" : ""} remis par défaut`,
        details: { before: { objet: before.subject, titre: before.title, ouverture: before.intro } },
      });
    }
  });
  res.json(await templateInfo(finale));
}));

// ─── One team's email ────────────────────────────────────────────────

// GET /api/mailings/:teamId/preview — the email as it will be sent
router.get("/:teamId/preview", asyncRoute(async (req, res) => {
  const c = await (isFinale(req.query) ? composeFinaleConvocation : composeConvocation)(req.params.teamId, "size");
  res.json({ to: c.to, subject: c.subject, html: withInlineLogo(c.html), attachments: c.attachmentInfo });
}));

// POST /api/mailings/:teamId/preview — { template }: the email with a
// template not saved yet (the editor's live preview; reports not fetched)
router.post("/:teamId/preview", asyncRoute(async (req, res) => {
  const template = parseTemplate(z.object({ template: z.unknown() }).parse(req.body).template);
  const c = await (isFinale(req.query) ? composeFinaleConvocation : composeConvocation)(req.params.teamId, "skip", template);
  res.json({ to: c.to, subject: c.subject, html: withInlineLogo(c.html), attachments: c.attachmentInfo });
}));

// POST /api/mailings/:teamId/send — { test, to }: a test goes to `to`, or
// the admin by default ("[TEST]", not recorded); a real send to every member
// with an email (`to` ignored), once the day's draw is validated
router.post("/:teamId/send", asyncRoute(async (req, res) => {
  const body = z.object({ test: z.boolean().optional(), to: z.string().optional() }).parse(req.body ?? {});
  const test = body.test ?? false;
  const testTo = body.to?.trim().toLowerCase() || undefined;
  if (test && testTo && !z.string().email().safeParse(testTo).success) {
    throw new BadRequestError(`Adresse de test invalide : « ${testTo} »`);
  }
  const finale = isFinale(req.query);
  const team = await db.team.findUnique({ where: { id: req.params.teamId }, include: { centerDay: true } });
  if (!team) throw new NotFoundError("Équipe introuvable");
  if (!test && finale && (await db.pool.count({ where: { centerDay: { center: "finale" }, round: 2 } })) === 0) {
    throw new ConflictError("Tirez d'abord les deux tours de la finale : les convocations partent quand les poules ne bougent plus");
  }
  if (!test && !finale && !team.centerDay?.drawValidatedAt) {
    throw new ConflictError("Validez d'abord le tirage de ce jour : les convocations partent quand les poules ne bougent plus");
  }

  const c = await (finale ? composeFinaleConvocation : composeConvocation)(team.id, "download");
  const to = test ? [testTo ?? req.user!.email] : c.to;
  if (to.length === 0) throw new BadRequestError(`Aucun membre de ${team.quadrigram} n'a d'adresse email`);
  await sendMail({
    to,
    subject: test ? `[TEST] ${c.subject}` : c.subject,
    html: c.html,
    text: c.text,
    attachments: [logoAttachment(), ...c.files],
  });

  if (!test) {
    const sentBy = `${req.user!.firstName} ${req.user!.lastName}`;
    await db.$transaction(async (tx) => {
      await tx.teamMailing.create({ data: { teamId: team.id, sentBy, recipients: to, phase: finale ? "finale" : "qualifs" } });
      await audit(tx, req.user!, {
        category: "Convocations",
        action: "mail.send",
        summary: `Convocation${finale ? " de la finale" : ""} envoyée à ${team.quadrigram} (${to.length} destinataire${to.length > 1 ? "s" : ""})`,
        details: { "pièces jointes": c.files.map((f) => f.filename) },
      });
    });
  }
  res.json({ test, sentTo: to, attachments: c.attachmentInfo });
}));

export default router;
