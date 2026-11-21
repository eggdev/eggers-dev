CREATE TABLE "bank_facts" (
	"id" text,
	"organization_id" text,
	"project_id" text NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"is_private" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "bank_facts_pkey" PRIMARY KEY("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "bank_projects" (
	"id" text,
	"organization_id" text,
	"role_id" text DEFAULT '' NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"context" text DEFAULT '' NOT NULL,
	"action" text DEFAULT '' NOT NULL,
	"result" text DEFAULT '' NOT NULL,
	"learning" text DEFAULT '' NOT NULL,
	"is_private" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "bank_projects_pkey" PRIMARY KEY("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "bank_roles" (
	"id" text,
	"organization_id" text,
	"employer" text DEFAULT '' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"start" text DEFAULT '' NOT NULL,
	"end" text DEFAULT '' NOT NULL,
	"is_private" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "bank_roles_pkey" PRIMARY KEY("organization_id","id")
);
--> statement-breakpoint
CREATE INDEX "bank_facts_project" ON "bank_facts" ("organization_id","project_id");--> statement-breakpoint
CREATE INDEX "bank_projects_role" ON "bank_projects" ("organization_id","role_id");