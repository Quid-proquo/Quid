-- BE-103: network dimension
CREATE TYPE "network" AS ENUM ('testnet', 'mainnet');

ALTER TABLE "missions" ADD COLUMN IF NOT EXISTS "network" "network" NOT NULL DEFAULT 'testnet';
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "network" "network" NOT NULL DEFAULT 'testnet';
ALTER TABLE "cashouts" ADD COLUMN IF NOT EXISTS "network" "network" NOT NULL DEFAULT 'testnet';

-- IndexerState may already exist with different shape; add column if table exists
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'indexer_states') THEN
    ALTER TABLE "indexer_states" ADD COLUMN IF NOT EXISTS "network" "network" NOT NULL DEFAULT 'testnet';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "proofs_of_test" (
  "id" TEXT PRIMARY KEY,
  "network" "network" NOT NULL DEFAULT 'testnet',
  "mission_id" TEXT NOT NULL,
  "hunter" TEXT NOT NULL,
  "tx_hash" TEXT NOT NULL,
  "valid" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "proofs_of_test_network_mission_id_hunter_idx"
  ON "proofs_of_test" ("network", "mission_id", "hunter");

-- BE-086: webhook delivery log
CREATE TABLE IF NOT EXISTS "webhook_deliveries" (
  "id" TEXT PRIMARY KEY,
  "subscription_id" TEXT NOT NULL,
  "event_id" TEXT NOT NULL,
  "event_type" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_status_code" INTEGER,
  "last_error" TEXT,
  "next_attempt_at" TIMESTAMP(3),
  "consecutive_failures" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "webhook_deliveries_status_next_attempt_at_idx"
  ON "webhook_deliveries" ("status", "next_attempt_at");
CREATE INDEX IF NOT EXISTS "webhook_deliveries_subscription_id_idx"
  ON "webhook_deliveries" ("subscription_id");
