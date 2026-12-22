CREATE TABLE `jobs_board_summaries` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`board_url` text NOT NULL,
	`total_openings` integer DEFAULT 0 NOT NULL,
	`swe_openings` integer DEFAULT 0 NOT NULL,
	`newest_posted_at` integer,
	`newest_swe_at` integer,
	`workplaces` text DEFAULT '[]' NOT NULL,
	`pay_summary` text DEFAULT '' NOT NULL,
	`checked_at` integer NOT NULL,
	CONSTRAINT `jobs_board_summaries_pk` PRIMARY KEY(`organization_id`, `id`)
);
