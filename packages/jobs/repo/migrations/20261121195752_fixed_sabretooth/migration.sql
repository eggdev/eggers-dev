CREATE TABLE "jobs_fit_status" (
	"id" text,
	"organization_id" text,
	"connected" boolean DEFAULT false NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "jobs_fit_status_pkey" PRIMARY KEY("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "jobs_fits" (
	"id" text,
	"organization_id" text,
	"state" text DEFAULT 'rating' NOT NULL,
	"problem" text DEFAULT '' NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"recommendation" text DEFAULT '' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"strengths" jsonb DEFAULT '[]' NOT NULL,
	"gaps" text[] DEFAULT '{}'::text[] NOT NULL,
	"bank_version" text DEFAULT '' NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"rated_at" timestamp with time zone,
	CONSTRAINT "jobs_fits_pkey" PRIMARY KEY("organization_id","id")
);
