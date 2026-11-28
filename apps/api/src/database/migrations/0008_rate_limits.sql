-- Rate-limit counters, replacing Redis (common/rate-limit/rate-limiter.ts). UNLOGGED: no write-ahead
-- log, so updates are cheap, and the table is emptied after a crash, which only resets counters.
CREATE UNLOGGED TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "rate_limits_reset_idx" ON "rate_limits" USING btree ("reset_at");
--> statement-breakpoint
SELECT mm_secure_tables();
