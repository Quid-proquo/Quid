CREATE TABLE "audit_entries" (
    "id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_entries_created_at_id_idx"
    ON "audit_entries"("created_at" DESC, "id" DESC);

CREATE INDEX "audit_entries_actor_created_at_idx"
    ON "audit_entries"("actor", "created_at" DESC);

CREATE INDEX "audit_entries_action_created_at_idx"
    ON "audit_entries"("action", "created_at" DESC);

ALTER TABLE "users"
    ADD COLUMN "banned_at" TIMESTAMP(3),
    ADD COLUMN "ban_reason" TEXT;

ALTER TABLE "anchors"
    ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true;
