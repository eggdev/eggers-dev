CREATE TABLE `space_memberships` (
	`organization_id` text NOT NULL,
	`space_id` text NOT NULL,
	`user_id` text NOT NULL,
	`joined_at` integer NOT NULL,
	CONSTRAINT `space_memberships_pk` PRIMARY KEY(`organization_id`, `space_id`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `spaces` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
