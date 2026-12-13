import { Router } from "express";
import { db } from "../db";

import authRouter from "./auth";
import accountsRouter from "./accounts";
import teamsRouter from "./teams";
import centerDaysRouter from "./center-days";
import reportsRouter from "./reports";
import presentationsRouter from "./presentations";
import drawsRouter from "./draws";
import poolsRouter from "./pools";
import duosRouter from "./duos";
import passagesRouter from "./passages";
import criteriaRouter from "./criteria";
import reportEvaluationsRouter from "./report-evaluations";
import finaleReportEvaluationsRouter from "./finale-report-evaluations";
import reportAssignmentsRouter from "./report-assignments";
import oralEvaluationsRouter from "./oral-evaluations";
import finalWeightsRouter from "./final-weights";
import auditLogRouter from "./audit-log";
import mailingsRouter from "./mailings";
import admissiblesRouter from "./admissibles";
import finaleRouter from "./finale";

const router = Router();

router.use("/auth", authRouter);
router.use("/accounts", accountsRouter);
router.use("/teams", teamsRouter);
router.use("/center-days", centerDaysRouter);
router.use("/center-days", drawsRouter);
router.use("/reports", reportsRouter);
router.use("/presentations", presentationsRouter);
router.use("/pools", poolsRouter);
router.use("/duos", duosRouter);
router.use("/passages", passagesRouter);
router.use("/criteria", criteriaRouter);
router.use("/report-evaluations", reportEvaluationsRouter);
router.use("/finale-report-evaluations", finaleReportEvaluationsRouter);
router.use("/report-assignments", reportAssignmentsRouter);
router.use("/oral-evaluations", oralEvaluationsRouter);
router.use("/final-weights", finalWeightsRouter);
router.use("/audit-log", auditLogRouter);
router.use("/mailings", mailingsRouter);
router.use("/admissibles", admissiblesRouter);
router.use("/finale", finaleRouter);

router.get("/health", async (_req, res) => {
  try {
    await db.$queryRaw`SELECT 1`;
    res.json({ status: "ok" });
  } catch {
    res.status(503).json({ status: "db_unreachable" });
  }
});

export default router;
