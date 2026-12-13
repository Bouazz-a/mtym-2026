-- The finale's files from the main site's national report types (NATIONAL_FINAL,
-- NATIONAL_PRESENTATION, NATIONAL_SYNTHESIS), apart from the qualifiers'.
-- CreateTable
CREATE TABLE "FinaleReport" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "problemNumber" INTEGER NOT NULL,
    "fileUrl" TEXT NOT NULL,

    CONSTRAINT "FinaleReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinalePresentation" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "problemNumber" INTEGER NOT NULL,
    "fileUrl" TEXT NOT NULL,

    CONSTRAINT "FinalePresentation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinaleSynthesis" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "problemNumber" INTEGER NOT NULL,
    "fileUrl" TEXT NOT NULL,

    CONSTRAINT "FinaleSynthesis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinaleReport_teamId_problemNumber_key" ON "FinaleReport"("teamId", "problemNumber");

-- CreateIndex
CREATE UNIQUE INDEX "FinalePresentation_teamId_problemNumber_key" ON "FinalePresentation"("teamId", "problemNumber");

-- CreateIndex
CREATE UNIQUE INDEX "FinaleSynthesis_teamId_problemNumber_key" ON "FinaleSynthesis"("teamId", "problemNumber");

-- AddForeignKey
ALTER TABLE "FinaleReport" ADD CONSTRAINT "FinaleReport_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalePresentation" ADD CONSTRAINT "FinalePresentation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinaleSynthesis" ADD CONSTRAINT "FinaleSynthesis_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

