-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "tokenDigest" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Plan" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "parentId" TEXT,
    "revision" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "schedule" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "engineVersion" TEXT NOT NULL,
    "reportingRuleVersion" TEXT NOT NULL,
    "inputVersion" INTEGER NOT NULL,
    "asOf" TEXT NOT NULL,
    "openingCashPaise" BIGINT NOT NULL,
    "reservePaise" BIGINT NOT NULL,
    "totalPaise" BIGINT NOT NULL,
    "input" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanAction" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "initiateOn" TEXT NOT NULL,
    "postOn" TEXT NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "PlanAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Observation" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "amountPaise" BIGINT,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Observation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenDigest_key" ON "Session"("tokenDigest");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Plan_sessionId_createdAt_idx" ON "Plan"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "Plan_parentId_idx" ON "Plan"("parentId");

-- CreateIndex
CREATE UNIQUE INDEX "Plan_sessionId_idempotencyKey_key" ON "Plan"("sessionId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PlanAction_planId_actionId_key" ON "PlanAction"("planId", "actionId");

-- CreateIndex
CREATE UNIQUE INDEX "Observation_planId_idempotencyKey_key" ON "Observation"("planId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Observation_planId_seq_key" ON "Observation"("planId", "seq");

-- AddForeignKey
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Plan"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "PlanAction" ADD CONSTRAINT "PlanAction_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Observation" ADD CONSTRAINT "Observation_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Saved forecasts and evidence are append-only. Deleting a whole session still cascades.
CREATE FUNCTION credittwin_reject_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER plan_immutable BEFORE UPDATE ON "Plan" FOR EACH ROW EXECUTE FUNCTION credittwin_reject_update();
CREATE TRIGGER plan_action_immutable BEFORE UPDATE ON "PlanAction" FOR EACH ROW EXECUTE FUNCTION credittwin_reject_update();
CREATE TRIGGER observation_immutable BEFORE UPDATE ON "Observation" FOR EACH ROW EXECUTE FUNCTION credittwin_reject_update();
