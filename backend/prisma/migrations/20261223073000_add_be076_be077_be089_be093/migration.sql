ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'ADMIN';

ALTER TABLE "missions"
ADD COLUMN IF NOT EXISTS "publish_tx_hash" TEXT,
ADD COLUMN IF NOT EXISTS "publish_started_at" TIMESTAMP(3);

ALTER TABLE "mission_drafts"
ADD COLUMN IF NOT EXISTS "publish_tx_hash" TEXT,
ADD COLUMN IF NOT EXISTS "publish_started_at" TIMESTAMP(3);

ALTER TABLE "cashouts"
ADD COLUMN IF NOT EXISTS "anchor_domain" TEXT;

ALTER TABLE "anchors"
ADD COLUMN IF NOT EXISTS "priority" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "notes" TEXT,
ADD COLUMN IF NOT EXISTS "failure_count" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "anchor_sessions" (
    "id" TEXT NOT NULL,
    "user_address" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "jwt_encrypted" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "anchor_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "anchor_sessions_user_address_domain_key"
ON "anchor_sessions"("user_address", "domain");
CREATE INDEX IF NOT EXISTS "anchor_sessions_domain_idx" ON "anchor_sessions"("domain");

CREATE TABLE IF NOT EXISTS "reconcile_runs" (
    "id" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "missions_scanned" INTEGER NOT NULL DEFAULT 0,
    "reads" INTEGER NOT NULL DEFAULT 0,
    "repairs" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "reconcile_runs_pkey" PRIMARY KEY ("id")
);
