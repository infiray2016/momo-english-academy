-- 앞에 열린 거래를 오래 기다리면 뒤의 읽기도 줄을 선다. 5초 안에 잠그지 못하면 전부 되돌리고, 쓰는 사람이 없을 때 다시 넣는다.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."family_status" AS ENUM('invited', 'active', 'paused');--> statement-breakpoint
CREATE TABLE "families" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"status" "family_status" NOT NULL,
	"is_home" boolean DEFAULT false NOT NULL,
	"code_lookup" text,
	"code_generation" integer DEFAULT 1 NOT NULL,
	"own_code_set_at" timestamp with time zone,
	"invite_expires_at" timestamp with time zone,
	"recovery_lookup" text,
	"recovery_expires_at" timestamp with time zone,
	"kept_recovery_lookup" text,
	"created_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	CONSTRAINT "families_code_lookup_unique" UNIQUE("code_lookup")
);
--> statement-breakpoint
ALTER TABLE "families" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "family_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"notice_version" integer NOT NULL,
	"agreed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "family_consents_family_version_unique" UNIQUE("family_id","notice_version")
);
--> statement-breakpoint
ALTER TABLE "family_consents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- 요청자의 집(src/core/family/home.ts 의 HOME_FAMILY_ID). 아래 외래 키가 이 줄을 가리키므로 먼저 넣는다. 손으로 더한 문장이다.
INSERT INTO "families" ("id", "label", "status", "is_home", "code_generation", "created_at") VALUES ('00000000-0000-4000-8000-000000000001', '우리 집', 'active', true, 1, now());--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "family_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_calls" ADD COLUMN "family_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "parent_alerts" ADD COLUMN "family_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001' NOT NULL;--> statement-breakpoint
ALTER TABLE "parent_auth" ADD COLUMN "family_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "tts_calls" ADD COLUMN "family_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "family_consents" ADD CONSTRAINT "family_consents_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "families_one_home_unique" ON "families" USING btree ("is_home") WHERE "families"."is_home";--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parent_alerts" ADD CONSTRAINT "parent_alerts_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parent_auth" ADD CONSTRAINT "parent_auth_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tts_calls" ADD CONSTRAINT "tts_calls_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "parent_auth_family_pin_unique" ON "parent_auth" USING btree ("family_id") WHERE "parent_auth"."kind" = 'pin';--> statement-breakpoint
ALTER TABLE "parent_auth" ADD CONSTRAINT "parent_auth_pin_family_check" CHECK ("parent_auth"."kind" <> 'pin' OR "parent_auth"."family_id" IS NOT NULL);