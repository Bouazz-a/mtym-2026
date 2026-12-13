import { readFileSync } from "node:fs";
import path from "node:path";
import { db } from "../db";
import { AppError, BadRequestError, NotFoundError } from "../utils/errors";
import { centerName } from "./centers";
import type { Phase } from "@prisma/client";
import {
  buildConvocation, buildFinaleConvocation, DEFAULT_FINALE_TEMPLATE, DEFAULT_TEMPLATE, recipientsOf, reportFilename,
  type Convocation, type ConvocationTeam, type MailTemplate, type ReportState,
} from "./convocation";
import { LOGO_CID } from "./emailLayout";
import { reportFile, reportFileSize } from "./reportFiles";

// Loads what a team's convocation email is made of — its day, passages,
// the teams it meets, its members' addresses — and the defending teams'
// report files, then hands them to the pure builder (convocation.ts).

// Where the teams upload their presentation
export const UPLOAD_URL = "mtym.mathmaroc.org";
// Above this, a report isn't attached (mailboxes reject heavy emails)
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

// The header's logo: frontend/src/assets/MTYM2.svg rendered as a PNG (mail
// clients don't show SVG), embedded in each email. Same path from src/ and
// dist/ (backend/assets).
let logo: Buffer | undefined;
const logoPng = () => (logo ??= readFileSync(path.join(__dirname, "../../assets/mtym-logo.png")));

export const logoAttachment = () => ({ filename: "mtym-logo.png", content: logoPng(), contentType: "image/png", cid: LOGO_CID });

// The email as a page can show it: the logo inlined instead of referenced
export const withInlineLogo = (html: string) =>
  html.replaceAll(`cid:${LOGO_CID}`, `data:image/png;base64,${logoPng().toString("base64")}`);

const playsIn = (teamId: string) => ({
  OR: [{ defenderTeamId: teamId }, { opponentTeamId: teamId }, { reporterTeamId: teamId }, { extraTeamId: teamId }],
});

export interface AttachmentInfo {
  name: string;
  size: number | null; // bytes; null when the size couldn't be read
  state: ReportState;
  error?: string;
}

// Where each phase's words are kept, and what they are until saved
export const TEMPLATE_ID: Record<Phase, number> = { qualifs: 1, finale: 2 };
export const DEFAULT_TEMPLATES: Record<Phase, MailTemplate> = { qualifs: DEFAULT_TEMPLATE, finale: DEFAULT_FINALE_TEMPLATE };

// The admin's subject, title and opening, or the defaults while none is saved
export async function mailTemplate(phase: Phase = "qualifs"): Promise<MailTemplate> {
  const saved = await db.mailTemplate.findUnique({ where: { id: TEMPLATE_ID[phase] } });
  return saved ? { subject: saved.subject, title: saved.title, intro: saved.intro } : DEFAULT_TEMPLATES[phase];
}

// How the defending teams' reports are handled:
//   · "download" — fetched, to attach (sending)
//   · "size"     — only their size read (the preview: too heavy?)
//   · "skip"     — nothing fetched, assumed attached (the template editor's
//                  live preview, called at each pause in the typing)
export type ReportFiles = "download" | "size" | "skip";

export interface ComposedConvocation extends Convocation {
  to: string[];
  attachmentInfo: AttachmentInfo[];
  files: { filename: string; content: Buffer }[]; // only when asked (sending)
}

// `template`: a draft to show instead of the saved one (the editor's preview)
export async function composeConvocation(
  teamId: string,
  reportFiles: ReportFiles,
  template?: MailTemplate,
): Promise<ComposedConvocation> {
  const team = await db.team.findUnique({ where: { id: teamId }, include: { centerDay: true, contacts: true } });
  if (!team) throw new NotFoundError("Équipe introuvable");
  const day = team.centerDay;
  if (!day) throw new BadRequestError(`${team.quadrigram} n'a pas encore de jour`);

  const passages = await db.passage.findMany({
    where: { pool: { centerDayId: day.id }, ...playsIn(team.id) },
    include: { pool: { select: { label: true } } },
  });
  if (passages.length === 0) throw new BadRequestError(`${team.quadrigram} n'est dans aucune poule de son jour`);

  const ids = [...new Set(passages.flatMap((p) => [p.defenderTeamId, p.opponentTeamId, p.reporterTeamId, p.extraTeamId]).filter((id): id is string => Boolean(id)))];
  const teams = new Map((await db.team.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, quadrigram: true } })).map((t) => [t.id, t]));

  // The reports the email is about: the defenders the team opposes or reports on
  const wanted = passages.filter((p) => p.opponentTeamId === team.id || p.reporterTeamId === team.id);
  const reports = await db.teamReport.findMany({
    where: { OR: wanted.map((p) => ({ teamId: p.defenderTeamId, problemNumber: p.problemNumber })) },
  });
  const { states, attachmentInfo, buffers } = await reportFilesFor(wanted, teams, reports, reportFiles);

  const convocation = buildConvocation({
    team,
    center: { name: centerName(day.center), online: day.center === "online" },
    date: day.date,
    passages: passages.map((p) => ({ ...p, poolLabel: p.pool.label })),
    teams,
    reportState: (teamId, problem) => states.get(key(teamId, problem)) ?? "missing",
    uploadUrl: UPLOAD_URL,
    template: template ?? (await mailTemplate()),
  });

  return withFiles(convocation, team.contacts, attachmentInfo, buffers);
}

const key = (teamId: string, problem: number) => `${teamId}:${problem}`;

function withFiles(convocation: Convocation, contacts: { email: string }[], attachmentInfo: AttachmentInfo[], buffers: Map<string, Buffer>): ComposedConvocation {
  const files = convocation.attachments.flatMap((a) => {
    const content = buffers.get(key(a.teamId, a.problemNumber));
    return content ? [{ filename: a.filename, content }] : [];
  });
  return { ...convocation, to: recipientsOf(contacts), attachmentInfo, files };
}

// The defending teams' reports a team's email is about: whether each can go
// with it, and their content when sending
async function reportFilesFor(
  wanted: { defenderTeamId: string; problemNumber: number }[],
  teams: Map<string, ConvocationTeam>,
  reports: { teamId: string; problemNumber: number; fileUrl: string }[],
  reportFiles: ReportFiles,
) {
  const states = new Map<string, ReportState>();
  const attachmentInfo: AttachmentInfo[] = [];
  const buffers = new Map<string, Buffer>();
  for (const p of wanted) {
    const quad = teams.get(p.defenderTeamId)?.quadrigram ?? "?";
    const name = reportFilename(quad, p.problemNumber);
    const report = reports.find((r) => r.teamId === p.defenderTeamId && r.problemNumber === p.problemNumber);
    if (!report) {
      states.set(key(p.defenderTeamId, p.problemNumber), "missing");
      attachmentInfo.push({ name, size: null, state: "missing" });
      continue;
    }
    let size: number | null = null;
    let error: string | undefined;
    if (reportFiles === "download") {
      try {
        const content = await reportFile(report.fileUrl);
        size = content.length;
        buffers.set(key(p.defenderTeamId, p.problemNumber), content);
      } catch (err) {
        // Never send a convocation silently missing a report that exists
        throw new AppError(502, `Impossible de récupérer le rapport de ${quad} (problème ${p.problemNumber}) : ${(err as Error).message}`);
      }
    } else if (reportFiles === "size") {
      try {
        size = await reportFileSize(report.fileUrl);
      } catch (err) {
        error = (err as Error).message;
      }
    }
    const state: ReportState = size !== null && size > MAX_ATTACHMENT_BYTES ? "tooLarge" : "attached";
    states.set(key(p.defenderTeamId, p.problemNumber), state);
    attachmentInfo.push({ name, size, state, ...(error ? { error } : {}) });
  }
  return { states, attachmentInfo, buffers };
}

// The finale's email of a finalist: its passages of both rounds, and the
// part B reports of the teams it opposes and reports on
export async function composeFinaleConvocation(
  teamId: string,
  reportFiles: ReportFiles,
  template?: MailTemplate,
): Promise<ComposedConvocation> {
  const team = await db.team.findUnique({ where: { id: teamId }, include: { contacts: true } });
  if (!team) throw new NotFoundError("Équipe introuvable");
  const passages = await db.passage.findMany({
    where: { pool: { centerDay: { center: "finale" } }, ...playsIn(team.id) },
    include: { pool: { select: { label: true, round: true, centerDay: { select: { date: true } } } } },
  });
  if (passages.length === 0) throw new BadRequestError(`${team.quadrigram} n'est dans aucune poule de la finale`);

  const ids = [...new Set(passages.flatMap((p) => [p.defenderTeamId, p.opponentTeamId, p.reporterTeamId]))];
  const teams = new Map((await db.team.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, quadrigram: true } })).map((t) => [t.id, t]));
  const wanted = passages.filter((p) => p.opponentTeamId === team.id || p.reporterTeamId === team.id);
  const reports = await db.finaleReport.findMany({
    where: { OR: wanted.map((p) => ({ teamId: p.defenderTeamId, problemNumber: p.problemNumber })) },
  });
  const { states, attachmentInfo, buffers } = await reportFilesFor(wanted, teams, reports, reportFiles);

  const byRound = new Map<number, typeof passages>();
  for (const p of passages) byRound.set(p.pool.round, [...(byRound.get(p.pool.round) ?? []), p]);
  const convocation = buildFinaleConvocation({
    team,
    rounds: [...byRound].map(([round, list]) => ({
      round,
      date: list[0].pool.centerDay?.date ?? "",
      passages: list.map((p) => ({ ...p, poolLabel: p.pool.label })),
    })),
    teams,
    reportState: (id, problem) => states.get(key(id, problem)) ?? "missing",
    uploadUrl: UPLOAD_URL,
    template: template ?? (await mailTemplate("finale")),
  });
  return withFiles(convocation, team.contacts, attachmentInfo, buffers);
}
