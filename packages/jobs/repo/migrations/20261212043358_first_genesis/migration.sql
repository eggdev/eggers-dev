CREATE TABLE `jobs_board_index` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`running` integer DEFAULT false NOT NULL,
	`cursor` text DEFAULT '' NOT NULL,
	`indexed_boards` integer DEFAULT 0 NOT NULL,
	`total_boards` integer DEFAULT 0 NOT NULL,
	`total_openings` integer DEFAULT 0 NOT NULL,
	`swe_openings` integer DEFAULT 0 NOT NULL,
	`last_run_at` integer,
	`cycle_started_at` integer,
	`cycle_finished_at` integer,
	`problem` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_board_index_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `jobs_board_openings` (
	`organization_id` text NOT NULL,
	`board_id` text NOT NULL,
	`posting_id` text NOT NULL,
	`board_url` text NOT NULL,
	`company_name` text DEFAULT '' NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`department` text DEFAULT '' NOT NULL,
	`place` text DEFAULT '' NOT NULL,
	`workplace` text DEFAULT '' NOT NULL,
	`posted_at` integer,
	`closes_at` integer,
	`pay` text DEFAULT '' NOT NULL,
	`url` text DEFAULT '' NOT NULL,
	`is_software` integer DEFAULT false NOT NULL,
	`checked_at` integer NOT NULL,
	CONSTRAINT `jobs_board_openings_pk` PRIMARY KEY(`organization_id`, `board_id`, `posting_id`)
);
--> statement-breakpoint
CREATE INDEX `jobs_board_openings_org_swe_posted` ON `jobs_board_openings` (`organization_id`,`is_software`,`posted_at`);--> statement-breakpoint
CREATE INDEX `jobs_board_openings_org_board` ON `jobs_board_openings` (`organization_id`,`board_id`);--> statement-breakpoint
CREATE INDEX `jobs_board_openings_org_workplace` ON `jobs_board_openings` (`organization_id`,`workplace`);