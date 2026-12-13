// Copies the main site's teams and files into the jury platform. Run through
// scripts/import-dump.sh, which first loads the dump into the throwaway
// `mainsite_import` database on the same server. Two scopes (IMPORT_SCOPE):
//
// NATIONAL (default): the finale's files of the teams whose status is
// FINALIST on the main site (it decides who is a finalist): their reports,
// presentations and syntheses (NATIONAL_FINAL, NATIONAL_PRESENTATION,
// NATIONAL_SYNTHESIS), each in its own table. Teams, qualifier files and
// emails are left as they are. A team that filed nothing gets nothing.
//
// QUALIFS: the qualifiers' import, refused once the finale has started.
// Eligible = teams.status APPROVED + intermediate report PASS + a
// qualification center. Re-runnable: teams are matched on the main site's
// team id (sourceId). From `users`, only the names (Team.members) and the
// email addresses of the QUALIFIED students (TeamContact, for the
// convocation emails) are kept. From `team_reports`: the reports the jury
// grades, and the presentations the teams show when they defend.
import "dotenv/config";
import { Center, PrismaClient } from "@prisma/client";
import { teamsOf } from "../src/services/passages";
import { finaleStarted } from "../src/services/phase";

const SOURCE_DB = "mainsite_import";
const SCOPE = (process.env.IMPORT_SCOPE ?? "NATIONAL").toUpperCase();
if (!["NATIONAL", "QUALIFS"].includes(SCOPE)) throw new Error(`IMPORT_SCOPE must be NATIONAL or QUALIFS, got "${SCOPE}"`);
// Which main-site report the jury grades for each team × problem:
//   AUTO (default)        the FINAL report when there is one, otherwise the
//                         INTERMEDIATE one — it stands in until finals are in
//   FINAL / INTERMEDIATE  only that type
const REPORT_MODE = (process.env.REPORT_MODE ?? "AUTO").toUpperCase();
if (!["AUTO", "FINAL", "INTERMEDIATE"].includes(REPORT_MODE)) {
  throw new Error(`REPORT_MODE must be AUTO, FINAL or INTERMEDIATE, got "${REPORT_MODE}"`);
}
// What a team shows when it defends a problem: always imported, whatever
// REPORT_MODE says (it isn't graded)
const PRESENTATION = "PRESENTATION";
const CENTERS = new Set<string>(Object.values(Center));
// The application status of the students who get the convocation emails
const QUALIFIED = "QUALIFIED";

interface SourceTeam {
  id: number;
  name: string | null;
  quadrigram: string | null;
  qualifCenter: string;
  ranking: string | null; // teams.finalReportRanking as text, e.g. "[4, 2, 1, 3]"
}
interface SourceMember {
  teamId: number;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  applicationStatus: string | null; // applications_status.status, e.g. "QUALIFIED"
}
interface SourceReport {
  teamId: number;
  reportType: string;
  problemNumber: number | null;
  fileUrl: string | null;
}

function sourceUrl(): string {
  if (process.env.SOURCE_DATABASE_URL) return process.env.SOURCE_DATABASE_URL;
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = `/${SOURCE_DB}`;
  return url.toString();
}

async function readSource(src: PrismaClient) {
  // ::text casts: on the real main-site schema these columns are enums,
  // which Prisma's raw queries can't deserialize. The ranking goes through
  // to_jsonb: text whatever the column's type, and null (not an error) on
  // dumps from before the column existed.
  const teams = await src.$queryRaw<SourceTeam[]>`
    SELECT t.id, t.name, t.quadrigram, t."qualifCenter"::text AS "qualifCenter",
           to_jsonb(t) ->> 'finalReportRanking' AS ranking
    FROM teams t
    WHERE t.status::text = 'APPROVED'
      AND t."qualifCenter" IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM team_reviews r
        WHERE r."teamId" = t.id AND r."intermediateReportDecision"::text = 'PASS'
      )
    ORDER BY t.id`;
  const ids = teams.map((t) => t.id);

  // The email through to_jsonb too: null on dumps that don't carry it. The
  // application status is read only when the dump has those tables; without
  // it no student counts as QUALIFIED, so no email is kept.
  const [{ hasStatuses }] = await src.$queryRaw<{ hasStatuses: boolean }[]>`
    SELECT to_regclass('public.applications') IS NOT NULL
       AND to_regclass('public.applications_status') IS NOT NULL AS "hasStatuses"`;
  const members = hasStatuses
    ? await src.$queryRaw<SourceMember[]>`
        SELECT u."teamId", u."firstName", u."lastName", to_jsonb(u) ->> 'email' AS email,
               s.status::text AS "applicationStatus"
        FROM users u
        LEFT JOIN applications a ON a."userId" = u.id
        LEFT JOIN applications_status s ON s.id = a."statusId"
        WHERE u."teamId" = ANY(${ids})
        ORDER BY u."lastName", u."firstName"`
    : await src.$queryRaw<SourceMember[]>`
        SELECT u."teamId", u."firstName", u."lastName", to_jsonb(u) ->> 'email' AS email,
               NULL::text AS "applicationStatus"
        FROM users u
        WHERE u."teamId" = ANY(${ids})
        ORDER BY u."lastName", u."firstName"`;

  const files = await src.$queryRaw<SourceReport[]>`
    SELECT "teamId", "reportType"::text AS "reportType", "problemNumber", "fileUrl" FROM team_reports
    WHERE "reportType"::text IN ('FINAL', 'INTERMEDIATE', 'PRESENTATION') AND "teamId" = ANY(${ids})`;

  return {
    teams,
    members,
    reports: pickReports(files.filter((f) => f.reportType !== PRESENTATION)),
    presentations: files.filter((f) => f.reportType === PRESENTATION),
    hasStatuses,
  };
}

// The problems a team wants to defend, favorite first: each of 1–4 once, in
// the order given ("{4,2,1,3}", "[4, 2, 1, 3]"…); anything else is dropped.
function parseRanking(text: string | null): number[] {
  const problems = (text?.match(/\d+/g) ?? []).map(Number).filter((p) => p >= 1 && p <= 4);
  return [...new Set(problems)];
}

// One report per team × problem, following REPORT_MODE.
function pickReports(rows: SourceReport[]): SourceReport[] {
  if (REPORT_MODE !== "AUTO") return rows.filter((r) => r.reportType === REPORT_MODE);
  const chosen = new Map<string, SourceReport>();
  for (const r of rows) {
    const key = `${r.teamId}:${r.problemNumber}`;
    const current = chosen.get(key);
    if (!current || (current.reportType !== "FINAL" && r.reportType === "FINAL")) chosen.set(key, r);
  }
  return [...chosen.values()];
}

function groupBy<T>(rows: T[], key: (row: T) => number): Map<number, T[]> {
  const out = new Map<number, T[]>();
  for (const row of rows) out.set(key(row), [...(out.get(key(row)) ?? []), row]);
  return out;
}

// ─── National: the finale's files ───────────────────────────────────────

const FINALIST = "FINALIST";
// Each national type, and the table it goes to
const NATIONAL_TYPES = {
  NATIONAL_FINAL: { table: "finaleReport", label: "reports" },
  NATIONAL_PRESENTATION: { table: "finalePresentation", label: "presentations" },
  NATIONAL_SYNTHESIS: { table: "finaleSynthesis", label: "syntheses" },
} as const;
type NationalType = keyof typeof NATIONAL_TYPES;

// What the three finale tables have in common, for one loop over them
interface FileTable {
  upsert(args: {
    where: { teamId_problemNumber: { teamId: string; problemNumber: number } };
    create: { teamId: string; problemNumber: number; fileUrl: string };
    update: { fileUrl: string };
  }): Promise<unknown>;
  deleteMany(args: { where: object }): Promise<{ count: number }>;
}

async function importNational(src: PrismaClient, db: PrismaClient) {
  const warnings: string[] = [];
  const finalists = await src.$queryRaw<{ id: number; quadrigram: string | null }[]>`
    SELECT id, quadrigram FROM teams WHERE status::text = ${FINALIST} ORDER BY id`;
  const sourceIds = finalists.map((t) => t.id);
  const files = await src.$queryRaw<SourceReport[]>`
    SELECT "teamId", "reportType"::text AS "reportType", "problemNumber", "fileUrl" FROM team_reports
    WHERE "reportType"::text IN ('NATIONAL_FINAL', 'NATIONAL_PRESENTATION', 'NATIONAL_SYNTHESIS')
      AND "teamId" = ANY(${sourceIds})`;

  // Finalists come from the qualifiers: a team the platform doesn't have
  // can't play (it has no history here), so it is only named
  const teams = await db.team.findMany({ where: { sourceId: { in: sourceIds } }, select: { id: true, sourceId: true, quadrigram: true } });
  const known = new Set(teams.map((t) => t.sourceId));
  for (const t of finalists) {
    if (!known.has(t.id)) warnings.push(`finalist ${t.quadrigram ?? `#${t.id}`} (team #${t.id}) is not in the platform: its files are skipped`);
  }
  // The list fixed in Classements, if any: the main site wins, a difference is said
  const list = await db.finalistList.findUnique({ where: { id: 1 } });
  if (list) {
    const listed = new Set(list.teamIds);
    const onlyMainSite = teams.filter((t) => !listed.has(t.id)).map((t) => t.quadrigram);
    const onlyList = await db.team.findMany({ where: { id: { in: list.teamIds.filter((id) => !teams.some((t) => t.id === id)) } }, select: { quadrigram: true } });
    if (onlyMainSite.length) warnings.push(`FINALIST on the main site but not in the platform's list of finalists: ${onlyMainSite.join(", ")}`);
    if (onlyList.length) warnings.push(`in the platform's list of finalists but not FINALIST on the main site (their finale files are removed): ${onlyList.map((t) => t.quadrigram).join(", ")}`);
  }

  const counts = Object.fromEntries(Object.keys(NATIONAL_TYPES).map((k) => [k, 0])) as Record<NationalType, number>;
  let withNothing = 0;
  await db.$transaction(async (tx) => {
    for (const [type, { table }] of Object.entries(NATIONAL_TYPES) as [NationalType, (typeof NATIONAL_TYPES)[NationalType]][]) {
      const store = tx[table] as unknown as FileTable;
      for (const team of teams) {
        const rows = files.filter((f) => f.teamId === team.sourceId && f.reportType === type).filter((r) => {
          if (r.problemNumber && r.problemNumber >= 1 && r.problemNumber <= 4 && r.fileUrl) return true;
          warnings.push(`${team.quadrigram}: ${type} with problem ${r.problemNumber} / file "${r.fileUrl}" — skipped`);
          return false;
        });
        for (const r of rows) {
          await store.upsert({
            where: { teamId_problemNumber: { teamId: team.id, problemNumber: r.problemNumber! } },
            create: { teamId: team.id, problemNumber: r.problemNumber!, fileUrl: r.fileUrl! },
            update: { fileUrl: r.fileUrl! },
          });
        }
        await store.deleteMany({ where: { teamId: team.id, problemNumber: { notIn: rows.map((r) => r.problemNumber!) } } });
        counts[type] += new Set(rows.map((r) => r.problemNumber)).size;
      }
      // Teams that are no longer finalists keep no finale file
      await store.deleteMany({ where: { teamId: { notIn: teams.map((t) => t.id) } } });
    }
  }, { timeout: 120_000 });
  for (const team of teams) if (!files.some((f) => f.teamId === team.sourceId)) withNothing++;

  console.log(`Finalists (status ${FINALIST} on the main site): ${finalists.length}, ${teams.length} in the platform`);
  console.log(`Finale files: ${Object.entries(NATIONAL_TYPES).map(([type, { label }]) => `${counts[type as NationalType]} ${label}`).join(", ")} — ${withNothing} finalist(s) filed nothing yet`);
  for (const w of warnings) console.warn(`warning: ${w}`);
}

// ─── Qualifiers ─────────────────────────────────────────────────────────

async function main() {
  const src = new PrismaClient({ datasources: { db: { url: sourceUrl() } } });
  const db = new PrismaClient();
  const warnings: string[] = [];

  try {
    if (SCOPE === "NATIONAL") return await importNational(src, db);

    // It replaces and deletes qualifier teams and reports: the qualifiers are
    // an archive once the finale has started
    if (await finaleStarted(db)) throw new Error("La finale a commencé : les qualifications sont archivées, l'import est refusé.");
    const source = await readSource(src);
    const membersByTeam = groupBy(source.members, (m) => m.teamId);
    const reportsByTeam = groupBy(source.reports, (r) => r.teamId);
    const presentationsByTeam = groupBy(source.presentations, (p) => p.teamId);

    const teams = source.teams.filter((t) => {
      if (CENTERS.has(t.qualifCenter)) return true;
      warnings.push(`team #${t.id}: unknown center "${t.qualifCenter}" — skipped`);
      return false;
    });

    // Teams already placed in a pool (or graded) must not be deleted or
    // moved to another center behind the organizers' back.
    const passages = await db.passage.findMany({
      select: { defenderTeamId: true, opponentTeamId: true, reporterTeamId: true, extraTeamId: true },
    });
    const graded = await db.reportEvaluation.findMany({ select: { teamId: true }, distinct: ["teamId"] });
    const locked = new Set<string>([...passages.flatMap(teamsOf), ...graded.map((g) => g.teamId)]);

    const existing = new Map((await db.team.findMany()).map((t) => [t.sourceId, t]));
    const stats = {
      created: 0, updated: 0, removed: 0, withoutReport: 0, presentations: 0,
      members: 0, emails: 0, notQualified: 0, qualifiedWithoutEmail: 0,
      reports: { FINAL: 0, INTERMEDIATE: 0 } as Record<string, number>,
    };
    const kept: string[] = [];

    await db.$transaction(async (tx) => {
      for (const t of teams) {
        const center = t.qualifCenter as Center;
        const prev = existing.get(t.id);
        const members = (membersByTeam.get(t.id) ?? []).map((m) => ({
          firstName: m.firstName ?? "",
          lastName: m.lastName ?? "",
        }));
        const data = {
          name: t.name?.trim() || `Équipe #${t.id}`,
          quadrigram: t.quadrigram?.trim() ?? "",
          members,
          problemRanking: parseRanking(t.ranking),
        };

        let teamId: string;
        if (!prev) {
          teamId = (await tx.team.create({ data: { ...data, sourceId: t.id, center } })).id;
          stats.created++;
        } else {
          let centerUpdate = {};
          if (prev.center !== center) {
            if (locked.has(prev.id)) {
              warnings.push(`${data.quadrigram}: center changed ${prev.center} → ${center} on the main site, but the team is already drawn — kept in ${prev.center}`);
            } else {
              centerUpdate = { center, centerDayId: null };
            }
          }
          teamId = (await tx.team.update({ where: { id: prev.id }, data: { ...data, ...centerUpdate } })).id;
          stats.updated++;
        }

        // A file the platform can open: one of the four problems, and a key
        const usable = (r: SourceReport) => {
          if (r.problemNumber && r.problemNumber >= 1 && r.problemNumber <= 4 && r.fileUrl) return true;
          warnings.push(`${data.quadrigram}: ${r.reportType} report with problem ${r.problemNumber} / file "${r.fileUrl}" — skipped`);
          return false;
        };
        const reports = (reportsByTeam.get(t.id) ?? []).filter(usable);
        for (const r of reports) {
          await tx.teamReport.upsert({
            where: { teamId_problemNumber: { teamId, problemNumber: r.problemNumber! } },
            create: { teamId, problemNumber: r.problemNumber!, fileUrl: r.fileUrl! },
            update: { fileUrl: r.fileUrl! },
          });
        }
        await tx.teamReport.deleteMany({
          where: { teamId, problemNumber: { notIn: reports.map((r) => r.problemNumber!) } },
        });
        for (const r of reports) stats.reports[r.reportType]++;
        if (!reports.length) stats.withoutReport++;

        // Its presentations, mirrored the same way: one per problem
        const presentations = (presentationsByTeam.get(t.id) ?? []).filter(usable);
        for (const p of presentations) {
          await tx.teamPresentation.upsert({
            where: { teamId_problemNumber: { teamId, problemNumber: p.problemNumber! } },
            create: { teamId, problemNumber: p.problemNumber!, fileUrl: p.fileUrl! },
            update: { fileUrl: p.fileUrl! },
          });
        }
        await tx.teamPresentation.deleteMany({
          where: { teamId, problemNumber: { notIn: presentations.map((p) => p.problemNumber!) } },
        });
        stats.presentations += presentations.length;

        // The addresses of the QUALIFIED members, for the convocation emails:
        // replaced as a whole. The others stay members, but get no email.
        const contacts = (membersByTeam.get(t.id) ?? []).flatMap((m) => {
          stats.members++;
          if (m.applicationStatus !== QUALIFIED) {
            stats.notQualified++;
            return [];
          }
          const email = m.email?.trim().toLowerCase();
          if (!email) {
            stats.qualifiedWithoutEmail++;
            return [];
          }
          return [{ teamId, firstName: m.firstName ?? "", lastName: m.lastName ?? "", email }];
        });
        await tx.teamContact.deleteMany({ where: { teamId } });
        if (contacts.length) await tx.teamContact.createMany({ data: contacts });
        stats.emails += contacts.length;
      }

      // Teams that are no longer eligible on the main site
      const eligible = new Set(teams.map((t) => t.id));
      for (const [sourceId, team] of existing) {
        if (eligible.has(sourceId)) continue;
        if (locked.has(team.id)) {
          kept.push(`${team.quadrigram} (${team.name})`);
        } else {
          await tx.team.delete({ where: { id: team.id } });
          stats.removed++;
        }
      }
    }, { timeout: 120_000 });

    const perCenter = new Map<string, number>();
    for (const t of teams) perCenter.set(t.qualifCenter, (perCenter.get(t.qualifCenter) ?? 0) + 1);

    console.log(`Eligible teams in the dump: ${teams.length}`);
    console.log(`  ${[...perCenter].sort().map(([c, n]) => `${c} ${n}`).join(" · ")}`);
    console.log(`Teams: ${stats.created} created, ${stats.updated} updated, ${stats.removed} removed (no longer eligible)`);
    const { FINAL, INTERMEDIATE } = stats.reports;
    console.log(`Reports graded (mode ${REPORT_MODE.toLowerCase()}): ${FINAL + INTERMEDIATE} — ${FINAL} final, ${INTERMEDIATE} intermediate — ${stats.withoutReport} team(s) have none yet`);
    console.log(`Presentations (for the duo judging the defense): ${stats.presentations}`);
    console.log(
      `Emails for the convocations (QUALIFIED students only): ${stats.emails} of ${stats.members} members`
        + ` — ${stats.notQualified} not QUALIFIED left out, ${stats.qualifiedWithoutEmail} QUALIFIED without an email`,
    );
    if (!source.hasStatuses) {
      warnings.push("the dump has no application statuses (tables applications / applications_status): no email imported");
    }
    if (kept.length) {
      console.log(`Kept although no longer eligible (already drawn or graded): ${kept.join(", ")}`);
    }
    for (const w of warnings) console.warn(`warning: ${w}`);
  } finally {
    await Promise.all([src.$disconnect(), db.$disconnect()]);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
