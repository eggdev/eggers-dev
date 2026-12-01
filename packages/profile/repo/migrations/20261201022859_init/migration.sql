CREATE TABLE `profiles` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`headline` text DEFAULT '' NOT NULL,
	`pitch` text DEFAULT '' NOT NULL,
	`voice` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`place` text DEFAULT '' NOT NULL,
	`links` text DEFAULT '[]' NOT NULL,
	`search_title` text DEFAULT '' NOT NULL,
	`search_description` text DEFAULT '' NOT NULL,
	`preview_image` text DEFAULT '' NOT NULL,
	`show_in_search` integer DEFAULT true NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `profiles_pk` PRIMARY KEY(`organization_id`, `id`)
);
