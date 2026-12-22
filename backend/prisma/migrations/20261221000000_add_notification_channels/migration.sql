-- BE-079: email notification channel with verified addresses
-- BE-080: Telegram and Discord direct notification channels
-- BE-083: new notification types across the mission lifecycle
-- BE-084: real-time notifications over SSE (stream tokens)

-- Extend NotificationType enum with lifecycle events
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SUBMISSION_RECEIVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PROOF_VERIFIED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PROOF_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DISPUTE_OPENED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DISPUTE_RESOLVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MISSION_EXPIRING';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TIP_RECEIVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'BADGE_EARNED';

-- Extend NotificationChannelName enum
ALTER TYPE "NotificationChannelName" ADD VALUE IF NOT EXISTS 'EMAIL';
ALTER TYPE "NotificationChannelName" ADD VALUE IF NOT EXISTS 'TELEGRAM';
ALTER TYPE "NotificationChannelName" ADD VALUE IF NOT EXISTS 'DISCORD';

-- BE-079: email verification fields on users
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" TIMESTAMP(3);

-- Admin ban fields on users (audit module)
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "banned_at" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "ban_reason" TEXT;

-- Audit log table
CREATE TABLE IF NOT EXISTS "audit_entries" (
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
CREATE INDEX IF NOT EXISTS "audit_entries_actor_created_at_idx" ON "audit_entries"("actor", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "audit_entries_action_created_at_idx" ON "audit_entries"("action", "created_at" DESC);

-- BE-083: idempotency key on notifications
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "idempotency_key" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "notifications_idempotency_key_key" ON "notifications"("idempotency_key");

-- BE-079: email verification tokens (hashed, expire after 30 minutes)
CREATE TABLE IF NOT EXISTS "email_verification_tokens" (
    "id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "user_address" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "email_verification_tokens_token_hash_key" ON "email_verification_tokens"("token_hash");
CREATE INDEX IF NOT EXISTS "email_verification_tokens_user_address_idx" ON "email_verification_tokens"("user_address");
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_user_address_fkey" FOREIGN KEY ("user_address") REFERENCES "users"("address") ON DELETE CASCADE ON UPDATE CASCADE;

-- BE-080: notification links (Telegram / Discord)
CREATE TABLE IF NOT EXISTS "notification_links" (
    "id" TEXT NOT NULL,
    "user_address" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_links_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "notification_links_user_address_channel_key" ON "notification_links"("user_address", "channel");
CREATE UNIQUE INDEX IF NOT EXISTS "notification_links_channel_external_id_key" ON "notification_links"("channel", "external_id");
CREATE INDEX IF NOT EXISTS "notification_links_user_address_idx" ON "notification_links"("user_address");
ALTER TABLE "notification_links" ADD CONSTRAINT "notification_links_user_address_fkey" FOREIGN KEY ("user_address") REFERENCES "users"("address") ON DELETE CASCADE ON UPDATE CASCADE;

-- BE-080: one-time link codes (single-use, expire after 10 minutes)
CREATE TABLE IF NOT EXISTS "notification_link_codes" (
    "id" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "user_address" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_link_codes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "notification_link_codes_code_hash_key" ON "notification_link_codes"("code_hash");
CREATE INDEX IF NOT EXISTS "notification_link_codes_user_address_idx" ON "notification_link_codes"("user_address");

-- BE-084: SSE stream tokens (short-lived, expire on use or timeout)
CREATE TABLE IF NOT EXISTS "stream_tokens" (
    "id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "user_address" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stream_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "stream_tokens_token_hash_key" ON "stream_tokens"("token_hash");
CREATE INDEX IF NOT EXISTS "stream_tokens_user_address_idx" ON "stream_tokens"("user_address");
