ALTER TYPE "public"."ai_purpose" ADD VALUE 'reading_tutor';--> statement-breakpoint
ALTER TYPE "public"."lesson_kind" ADD VALUE 'tutor';--> statement-breakpoint
ALTER TYPE "public"."session_kind" ADD VALUE 'tutor';--> statement-breakpoint
CREATE TABLE "tutor_lessons" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"phase" text NOT NULL,
	"turn_no" smallint NOT NULL,
	"round_no" smallint NOT NULL,
	"round_token" uuid,
	"round_started_at" timestamp with time zone,
	"last_attempt_id" text,
	"check_base" smallint NOT NULL,
	"allow_more" boolean NOT NULL,
	"speed" text NOT NULL,
	"prompt_key" text NOT NULL,
	"engine_version" text NOT NULL,
	"state" json,
	"peeks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"recap" jsonb,
	"base_done_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tutor_lessons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tutor_turns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"turn_no" smallint NOT NULL,
	"client_attempt_id" text NOT NULL,
	"segment" text NOT NULL,
	"input_kind" text NOT NULL,
	"desk_kind" text NOT NULL,
	"material_id" text,
	"sentence_id" text,
	"batch_no" smallint,
	"input" jsonb,
	"output" jsonb,
	"no_reply" text,
	"check_kind" text,
	"result" text,
	"helped" boolean,
	"timing" jsonb,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tutor_turns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_calls" ADD COLUMN "speed" text;--> statement-breakpoint
ALTER TABLE "tutor_lessons" ADD CONSTRAINT "tutor_lessons_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_lessons" ADD CONSTRAINT "tutor_lessons_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_lessons" ADD CONSTRAINT "tutor_lessons_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_turns" ADD CONSTRAINT "tutor_turns_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_turns" ADD CONSTRAINT "tutor_turns_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tutor_turns_session_turn_unique" ON "tutor_turns" USING btree ("session_id","turn_no");--> statement-breakpoint
CREATE UNIQUE INDEX "tutor_turns_client_attempt_id_unique" ON "tutor_turns" USING btree ("client_attempt_id");--> statement-breakpoint
CREATE INDEX "tutor_turns_profile_created_idx" ON "tutor_turns" USING btree ("profile_id","created_at");