CREATE TABLE `bank_agent_stats` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`as_of` text NOT NULL,
	`document` text NOT NULL,
	`written` text NOT NULL,
	`hidden` text NOT NULL,
	`private_keys` text NOT NULL,
	`project_made` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `bank_agent_stats_pk` PRIMARY KEY(`organization_id`, `id`)
);
--> statement-breakpoint
ALTER TABLE `bank_facts` ADD `source` text DEFAULT 'owner' NOT NULL;