-- The finale: one more center, a phase on criteria and final weights, and
-- the list of finalists.
ALTER TYPE "Center" ADD VALUE 'finale';

CREATE TYPE "Phase" AS ENUM ('qualifs', 'finale');

ALTER TABLE "Criterion" ADD COLUMN "phase" "Phase" NOT NULL DEFAULT 'qualifs';

ALTER TABLE "FinalWeights" ADD COLUMN "phase" "Phase" NOT NULL DEFAULT 'qualifs';
CREATE UNIQUE INDEX "FinalWeights_phase_key" ON "FinalWeights"("phase");

CREATE TABLE "FinalistList" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "teamIds" TEXT[],
    "fixedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fixedBy" TEXT NOT NULL,

    CONSTRAINT "FinalistList_pkey" PRIMARY KEY ("id")
);
