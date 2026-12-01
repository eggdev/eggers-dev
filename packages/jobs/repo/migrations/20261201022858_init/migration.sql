CREATE TABLE `jobs_companies` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`board_url` text NOT NULL,
	`last_read_at` integer,
	`last_posting_count` integer DEFAULT 0 NOT NULL,
	`last_kept_count` integer DEFAULT 0 NOT NULL,
	`last_problem` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_companies_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `jobs_dismissed` (
	`organization_id` text NOT NULL,
	`posting_key` text NOT NULL,
	`dismissed_at` integer NOT NULL,
	CONSTRAINT `jobs_dismissed_pk` PRIMARY KEY(`organization_id`, `posting_key`)
);
--> statement-breakpoint
CREATE TABLE `jobs_fit_status` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`connected` integer DEFAULT false NOT NULL,
	`checked_at` integer NOT NULL,
	CONSTRAINT `jobs_fit_status_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `jobs_fits` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`state` text DEFAULT 'rating' NOT NULL,
	`problem` text DEFAULT '' NOT NULL,
	`score` integer DEFAULT 0 NOT NULL,
	`recommendation` text DEFAULT '' NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`strengths` text DEFAULT '[]' NOT NULL,
	`gaps` text DEFAULT '[]' NOT NULL,
	`bank_version` text DEFAULT '' NOT NULL,
	`requested_at` integer NOT NULL,
	`rated_at` integer,
	CONSTRAINT `jobs_fits_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `jobs_jobs` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`company` text DEFAULT '' NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`place` text DEFAULT '' NOT NULL,
	`posting` text DEFAULT '' NOT NULL,
	`url` text DEFAULT '' NOT NULL,
	`source` text NOT NULL,
	`posting_key` text DEFAULT '' NOT NULL,
	`company_id` text DEFAULT '' NOT NULL,
	`stage` text DEFAULT 'Found' NOT NULL,
	`listed` integer DEFAULT true NOT NULL,
	`read_state` text DEFAULT 'done' NOT NULL,
	`read_problem` text DEFAULT '' NOT NULL,
	`found_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_jobs_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `jobs_preferences` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`title_words` text DEFAULT '[]' NOT NULL,
	`excluded_words` text DEFAULT '[]' NOT NULL,
	`places` text DEFAULT '[]' NOT NULL,
	`remote` integer DEFAULT false NOT NULL,
	`left_out` text DEFAULT '[]' NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_preferences_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `jobs_pulls` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`running` integer DEFAULT false NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	CONSTRAINT `jobs_pulls_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `jobs_resumes` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`state` text NOT NULL,
	`problem` text DEFAULT '' NOT NULL,
	`lines` text DEFAULT '[]' NOT NULL,
	`bank_version` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_resumes_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_jobs_posting` ON `jobs_jobs` (`organization_id`,`posting_key`) WHERE "jobs_jobs"."posting_key" <> '';--> statement-breakpoint
CREATE INDEX `jobs_jobs_company` ON `jobs_jobs` (`organization_id`,`company_id`);