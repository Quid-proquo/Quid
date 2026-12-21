CREATE TABLE "upload_usages" (
    "address" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "bytes_used" BIGINT NOT NULL DEFAULT 0,
    "upload_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "upload_usages_pkey" PRIMARY KEY ("address", "day")
);

CREATE INDEX "upload_usages_day_idx" ON "upload_usages"("day");

ALTER TABLE "upload_usages"
ADD CONSTRAINT "upload_usages_address_fkey"
FOREIGN KEY ("address") REFERENCES "users"("address")
ON DELETE CASCADE ON UPDATE CASCADE;
