-- Grades of the finale reports (part B), apart from the qualifiers'.
-- CreateTable
CREATE TABLE "FinaleReportEvaluation" (
    "id" TEXT NOT NULL,
    "juryId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "problemNumber" INTEGER NOT NULL,
    "globalRemark" TEXT,

    CONSTRAINT "FinaleReportEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinaleReportGrade" (
    "id" TEXT NOT NULL,
    "reportEvaluationId" TEXT NOT NULL,
    "criterionId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "remark" TEXT,

    CONSTRAINT "FinaleReportGrade_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinaleReportEvaluation_juryId_teamId_problemNumber_key" ON "FinaleReportEvaluation"("juryId", "teamId", "problemNumber");

-- CreateIndex
CREATE UNIQUE INDEX "FinaleReportGrade_reportEvaluationId_criterionId_key" ON "FinaleReportGrade"("reportEvaluationId", "criterionId");

-- AddForeignKey
ALTER TABLE "FinaleReportEvaluation" ADD CONSTRAINT "FinaleReportEvaluation_juryId_fkey" FOREIGN KEY ("juryId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinaleReportEvaluation" ADD CONSTRAINT "FinaleReportEvaluation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinaleReportGrade" ADD CONSTRAINT "FinaleReportGrade_reportEvaluationId_fkey" FOREIGN KEY ("reportEvaluationId") REFERENCES "FinaleReportEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

