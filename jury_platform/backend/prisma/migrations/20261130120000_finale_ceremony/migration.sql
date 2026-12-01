-- The public draw of the finale: its call order, and the 36 cards that hide
-- round 1's places.
CREATE TABLE "FinaleCeremony" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "callOrder" TEXT[],
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedBy" TEXT NOT NULL,

    CONSTRAINT "FinaleCeremony_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinaleCard" (
    "number" INTEGER NOT NULL,
    "ceremonyId" INTEGER NOT NULL DEFAULT 1,
    "pool" INTEGER NOT NULL,
    "slot" INTEGER NOT NULL,
    "problemNumber" INTEGER NOT NULL,
    "teamId" TEXT,
    "openedAt" TIMESTAMP(3),

    CONSTRAINT "FinaleCard_pkey" PRIMARY KEY ("number")
);

CREATE UNIQUE INDEX "FinaleCard_teamId_key" ON "FinaleCard"("teamId");

ALTER TABLE "FinaleCard" ADD CONSTRAINT "FinaleCard_ceremonyId_fkey" FOREIGN KEY ("ceremonyId") REFERENCES "FinaleCeremony"("id") ON DELETE CASCADE ON UPDATE CASCADE;
