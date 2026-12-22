-- Additive: manual score history, and a label separating demo plans from the user's own.
ALTER TABLE "Plan" ADD COLUMN "dataSet" TEXT NOT NULL DEFAULT 'personal';

CREATE TABLE "ScoreEntry" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "dataSet" TEXT NOT NULL,
    "bureau" TEXT NOT NULL,
    "reportDate" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScoreEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ScoreEntry_score_range" CHECK ("score" BETWEEN 300 AND 900)
);

CREATE UNIQUE INDEX "ScoreEntry_sessionId_dataSet_bureau_reportDate_key" ON "ScoreEntry"("sessionId", "dataSet", "bureau", "reportDate");

ALTER TABLE "ScoreEntry" ADD CONSTRAINT "ScoreEntry_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;
