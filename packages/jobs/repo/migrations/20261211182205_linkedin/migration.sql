CREATE TABLE `jobs_linkedin` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`state` text NOT NULL,
	`problem` text DEFAULT '' NOT NULL,
	`headline` text DEFAULT '' NOT NULL,
	`about` text DEFAULT '' NOT NULL,
	`entries` text DEFAULT '[]' NOT NULL,
	`bank_version` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_linkedin_pk` PRIMARY KEY(`organization_id`, `id`)
);
