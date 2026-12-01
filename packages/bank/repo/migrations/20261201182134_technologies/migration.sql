CREATE TABLE `bank_project_technologies` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`project_id` text NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`status` text NOT NULL,
	`source` text NOT NULL,
	`evidence` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `bank_project_technologies_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
ALTER TABLE `bank_projects` ADD `is_active` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `bank_project_technologies_project` ON `bank_project_technologies` (`organization_id`,`project_id`);