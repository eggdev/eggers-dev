CREATE TABLE `jobs_deep_attempts` (
	`organization_id` text NOT NULL,
	`id` text NOT NULL,
	`job_id` text NOT NULL,
	`requested_at` integer NOT NULL,
	CONSTRAINT `jobs_deep_attempts_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE INDEX `jobs_deep_attempts_recent` ON `jobs_deep_attempts` (`organization_id`,`requested_at`);