CREATE TABLE `jobs_sources` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`available` integer DEFAULT true NOT NULL,
	`last_read_at` integer,
	`problem` text DEFAULT '' NOT NULL,
	`cursor` text DEFAULT '' NOT NULL,
	`cycle_started_at` integer,
	`progress` integer DEFAULT 0 NOT NULL,
	`total` integer DEFAULT 0 NOT NULL,
	`day` text DEFAULT '' NOT NULL,
	`day_reads` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_sources_pk` PRIMARY KEY(`organization_id`, `id`)
);
