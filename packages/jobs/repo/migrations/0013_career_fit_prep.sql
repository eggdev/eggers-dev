CREATE TABLE `jobs_interview_prep` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`state` text NOT NULL,
	`problem` text DEFAULT '' NOT NULL,
	`role_problems` text DEFAULT '[]' NOT NULL,
	`questions` text DEFAULT '[]' NOT NULL,
	`hiring_manager_note` text DEFAULT '' NOT NULL,
	`hiring_manager_fact_ids` text DEFAULT '[]' NOT NULL,
	`bank_version` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_interview_prep_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `jobs_triage_digest` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`window_hours` integer DEFAULT 24 NOT NULL,
	`screened_count` integer DEFAULT 0 NOT NULL,
	`kept_count` integer DEFAULT 0 NOT NULL,
	`rejected_count` integer DEFAULT 0 NOT NULL,
	`spam_count` integer DEFAULT 0 NOT NULL,
	`closest_rejected` text DEFAULT '[]' NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_triage_digest_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
ALTER TABLE `jobs_fits` ADD `role_problem` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_fits` ADD `hiring_context` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `repost_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_preferences` ADD `target_problems` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_preferences` ADD `career_direction` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_preferences` ADD `work_pace` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_preferences` ADD `target_stages` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_preferences` ADD `priorities` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_resumes` ADD `snapshots` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_screened` ADD `company` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_screened` ADD `title` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_screened` ADD `url` text DEFAULT '' NOT NULL;