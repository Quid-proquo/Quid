-- FE-042: saved missions and deadline reminders
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MISSION_DEADLINE_REMINDER';

CREATE TABLE "saved_missions" (
    "id" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "mission_id" TEXT NOT NULL,
    "reminder_sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_missions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "saved_missions_address_mission_id_key" ON "saved_missions"("address", "mission_id");
CREATE INDEX "saved_missions_address_created_at_idx" ON "saved_missions"("address", "created_at" DESC);
CREATE INDEX "saved_missions_reminder_sent_at_idx" ON "saved_missions"("reminder_sent_at");

ALTER TABLE "saved_missions" ADD CONSTRAINT "saved_missions_address_fkey" FOREIGN KEY ("address") REFERENCES "users"("address") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "saved_missions" ADD CONSTRAINT "saved_missions_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "missions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
