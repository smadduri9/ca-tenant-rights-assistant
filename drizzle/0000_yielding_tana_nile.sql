CREATE TABLE "agency_contacts" (
	"jurisdiction_id" text NOT NULL,
	"purpose" text NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"url" text,
	CONSTRAINT "agency_contacts_jurisdiction_id_purpose_pk" PRIMARY KEY("jurisdiction_id","purpose")
);
--> statement-breakpoint
CREATE TABLE "city_overlays" (
	"jurisdiction_id" text NOT NULL,
	"issue_id" text NOT NULL,
	"rule_type" text NOT NULL,
	"value" text NOT NULL,
	"source_url" text NOT NULL,
	"effective_date" date,
	CONSTRAINT "city_overlays_jurisdiction_id_issue_id_rule_type_pk" PRIMARY KEY("jurisdiction_id","issue_id","rule_type")
);
--> statement-breakpoint
CREATE TABLE "issues" (
	"id" text PRIMARY KEY NOT NULL,
	"topic" text NOT NULL,
	"label" text NOT NULL,
	"statute_sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"key_parameters" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jurisdictions" (
	"id" text PRIMARY KEY NOT NULL,
	"level" text NOT NULL,
	"name" text NOT NULL,
	"county" text
);
--> statement-breakpoint
CREATE TABLE "statutes" (
	"section" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"full_text" text NOT NULL,
	"effective_date" date,
	"last_verified" date,
	"source_url" text NOT NULL,
	"topic" text NOT NULL
);
