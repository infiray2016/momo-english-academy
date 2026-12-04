CREATE TYPE "public"."tts_rest_reason" AS ENUM('safety_chars', 'outage', 'account');--> statement-breakpoint
CREATE TYPE "public"."tts_result" AS ENUM('ok', 'timeout', 'error', 'limit', 'resting');--> statement-breakpoint
CREATE TYPE "public"."tts_text_kind" AS ENUM('fixed', 'named', 'made');--> statement-breakpoint
CREATE TYPE "public"."tts_use" AS ENUM('teacher_en', 'teacher_ko', 'material', 'probe');--> statement-breakpoint
CREATE TABLE "tts_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid,
	"session_id" uuid,
	"called_at" timestamp with time zone NOT NULL,
	"learning_day" date NOT NULL,
	"use" "tts_use" NOT NULL,
	"text_kind" "tts_text_kind" NOT NULL,
	"family" text NOT NULL,
	"voice" text NOT NULL,
	"lang" text NOT NULL,
	"rate" numeric(4, 2) NOT NULL,
	"encoding" text NOT NULL,
	"chars" integer NOT NULL,
	"cache_key" text,
	"google_ms" integer,
	"prep_ms" integer,
	"token_fresh" boolean,
	"result" "tts_result" NOT NULL,
	"error_code" text
);
--> statement-breakpoint
ALTER TABLE "tts_calls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tts_status" (
	"id" smallint PRIMARY KEY NOT NULL,
	"resting" boolean NOT NULL,
	"reason" "tts_rest_reason",
	"started_at" timestamp with time zone,
	"resumes_at" timestamp with time zone,
	"next_check_at" timestamp with time zone,
	"check_step" smallint DEFAULT 0 NOT NULL,
	"failures" smallint DEFAULT 0 NOT NULL,
	"last_failure_at" timestamp with time zone,
	CONSTRAINT "tts_status_single_row_check" CHECK ("tts_status"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "tts_status" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tts_calls" ADD CONSTRAINT "tts_calls_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tts_calls" ADD CONSTRAINT "tts_calls_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tts_calls_learning_day_idx" ON "tts_calls" USING btree ("learning_day");