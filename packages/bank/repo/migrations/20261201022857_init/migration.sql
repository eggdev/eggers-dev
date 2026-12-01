CREATE TABLE `bank_facts` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`project_id` text NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`is_private` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `bank_facts_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `bank_projects` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`role_id` text DEFAULT '' NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`context` text DEFAULT '' NOT NULL,
	`action` text DEFAULT '' NOT NULL,
	`result` text DEFAULT '' NOT NULL,
	`learning` text DEFAULT '' NOT NULL,
	`is_private` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `bank_projects_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `bank_roles` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`employer` text DEFAULT '' NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`start` text DEFAULT '' NOT NULL,
	`end` text DEFAULT '' NOT NULL,
	`is_private` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `bank_roles_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE INDEX `bank_facts_project` ON `bank_facts` (`organization_id`,`project_id`);--> statement-breakpoint
CREATE INDEX `bank_projects_role` ON `bank_projects` (`organization_id`,`role_id`);