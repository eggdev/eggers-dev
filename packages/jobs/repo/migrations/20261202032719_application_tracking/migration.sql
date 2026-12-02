CREATE TABLE `jobs_contacts` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`job_id` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`kind` text DEFAULT 'other' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`profile_url` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`last_contacted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_contacts_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `posted_at` integer;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `closes_at` integer;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `workplace` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `employment` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `department` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `pay` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `stage_history` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `applied_at` integer;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `applied_via` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `follow_up_at` integer;--> statement-breakpoint
ALTER TABLE `jobs_jobs` ADD `notes` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX `jobs_contacts_job` ON `jobs_contacts` (`organization_id`,`job_id`);