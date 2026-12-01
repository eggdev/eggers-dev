CREATE TABLE `sync_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text,
	`name` text NOT NULL,
	`payload` text NOT NULL,
	`status` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`run_at` integer NOT NULL,
	`locked_until` integer,
	`last_error` text,
	`created_at` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE TABLE `sync_counters` (
	`organization_id` text PRIMARY KEY NOT NULL,
	`next_sync_id` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_events` (
	`organization_id` text NOT NULL,
	`sync_id` integer NOT NULL,
	`transaction_id` text,
	`changes` text NOT NULL,
	`groups` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `sync_events_pk` PRIMARY KEY(`organization_id`, `sync_id`)
);
--> statement-breakpoint
CREATE TABLE `sync_records` (
	`organization_id` text NOT NULL,
	`model` text NOT NULL,
	`record_id` text NOT NULL,
	`groups` text NOT NULL,
	`sync_id` integer NOT NULL,
	`data` text,
	`deleted` integer DEFAULT false NOT NULL,
	CONSTRAINT `sync_records_pk` PRIMARY KEY(`organization_id`, `model`, `record_id`)
);
--> statement-breakpoint
CREATE TABLE `sync_transactions` (
	`organization_id` text NOT NULL,
	`transaction_id` text NOT NULL,
	`sync_id` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `sync_transactions_pk` PRIMARY KEY(`organization_id`, `transaction_id`)
);
--> statement-breakpoint
CREATE INDEX `sync_jobs_due` ON `sync_jobs` (`status`,`run_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `sync_events_transaction` ON `sync_events` (`organization_id`,`transaction_id`);