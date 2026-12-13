CREATE TABLE `jobs_screened` (
	`organization_id` text NOT NULL,
	`posting_key` text NOT NULL,
	`content_hash` text NOT NULL,
	`profile_version` text NOT NULL,
	`decision` text NOT NULL,
	`score` integer DEFAULT 0 NOT NULL,
	`confidence` integer DEFAULT 0 NOT NULL,
	`screened_at` integer NOT NULL,
	CONSTRAINT `jobs_screened_pk` PRIMARY KEY(`organization_id`, `posting_key`)
);
--> statement-breakpoint
ALTER TABLE `jobs_fits` ADD `depth` text DEFAULT 'deep' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_fits` ADD `confidence` integer DEFAULT 0 NOT NULL;