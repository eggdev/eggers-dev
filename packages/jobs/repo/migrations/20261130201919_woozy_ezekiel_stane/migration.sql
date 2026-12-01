CREATE TABLE "jobs_resumes" (
	"id" text,
	"organization_id" text,
	"state" text NOT NULL,
	"problem" text DEFAULT '' NOT NULL,
	"lines" jsonb DEFAULT '[]' NOT NULL,
	"bank_version" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "jobs_resumes_pkey" PRIMARY KEY("organization_id","id")
);
