CREATE TABLE `bank_certifications` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`issuer` text DEFAULT '' NOT NULL,
	`year` text DEFAULT '' NOT NULL,
	`expires` text DEFAULT '' NOT NULL,
	`link` text DEFAULT '' NOT NULL,
	`is_private` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `bank_certifications_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `bank_education` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`school` text DEFAULT '' NOT NULL,
	`degree` text DEFAULT '' NOT NULL,
	`field` text DEFAULT '' NOT NULL,
	`start` text DEFAULT '' NOT NULL,
	`end` text DEFAULT '' NOT NULL,
	`honors` text DEFAULT '' NOT NULL,
	`is_private` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `bank_education_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `bank_suggestions` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`project_id` text NOT NULL,
	`record_id` text NOT NULL,
	`part` text NOT NULL,
	`state` text NOT NULL,
	`problem` text DEFAULT '' NOT NULL,
	`original` text DEFAULT '' NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `bank_suggestions_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
ALTER TABLE `bank_projects` ADD `team_size` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `bank_projects` ADD `partners` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `bank_projects` ADD `reach` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `bank_roles` ADD `standard_title` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `bank_roles` ADD `location` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `bank_roles` ADD `legal_name` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX `bank_suggestions_project` ON `bank_suggestions` (`organization_id`,`project_id`);