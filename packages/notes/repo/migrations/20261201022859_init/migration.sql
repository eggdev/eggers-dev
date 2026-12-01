CREATE TABLE `notes` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`space_id` text DEFAULT 'general' NOT NULL,
	`title` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `space_note_counts` (
	`organization_id` text NOT NULL,
	`space_id` text NOT NULL,
	`note_count` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `space_note_counts_pk` PRIMARY KEY(`organization_id`, `space_id`)
);
