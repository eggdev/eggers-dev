CREATE TABLE `chat_days` (
	`day` text PRIMARY KEY,
	`chats` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_counters` (
	`organization_id` text PRIMARY KEY,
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
CREATE UNIQUE INDEX `sync_events_transaction` ON `sync_events` (`organization_id`,`transaction_id`);