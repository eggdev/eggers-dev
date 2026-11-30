CREATE TABLE "jobs_companies" (
	"id" text,
	"organization_id" text,
	"name" text DEFAULT '' NOT NULL,
	"board_url" text NOT NULL,
	"last_read_at" timestamp with time zone,
	"last_posting_count" integer DEFAULT 0 NOT NULL,
	"last_kept_count" integer DEFAULT 0 NOT NULL,
	"last_problem" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "jobs_companies_pkey" PRIMARY KEY("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "jobs_dismissed" (
	"organization_id" text,
	"posting_key" text,
	"dismissed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "jobs_dismissed_pkey" PRIMARY KEY("organization_id","posting_key")
);
--> statement-breakpoint
CREATE TABLE "jobs_jobs" (
	"id" text,
	"organization_id" text,
	"company" text DEFAULT '' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"place" text DEFAULT '' NOT NULL,
	"posting" text DEFAULT '' NOT NULL,
	"url" text DEFAULT '' NOT NULL,
	"source" text NOT NULL,
	"posting_key" text DEFAULT '' NOT NULL,
	"company_id" text DEFAULT '' NOT NULL,
	"stage" text DEFAULT 'Found' NOT NULL,
	"listed" boolean DEFAULT true NOT NULL,
	"read_state" text DEFAULT 'done' NOT NULL,
	"read_problem" text DEFAULT '' NOT NULL,
	"found_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "jobs_jobs_pkey" PRIMARY KEY("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "jobs_preferences" (
	"id" text,
	"organization_id" text,
	"title_words" text[] DEFAULT '{}'::text[] NOT NULL,
	"excluded_words" text[] DEFAULT '{}'::text[] NOT NULL,
	"places" text[] DEFAULT '{}'::text[] NOT NULL,
	"remote" boolean DEFAULT false NOT NULL,
	"left_out" text[] DEFAULT '{}'::text[] NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "jobs_preferences_pkey" PRIMARY KEY("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "jobs_pulls" (
	"id" text,
	"organization_id" text,
	"running" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "jobs_pulls_pkey" PRIMARY KEY("organization_id","id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_jobs_posting" ON "jobs_jobs" ("organization_id","posting_key") WHERE "posting_key" <> '';--> statement-breakpoint
CREATE INDEX "jobs_jobs_company" ON "jobs_jobs" ("organization_id","company_id");