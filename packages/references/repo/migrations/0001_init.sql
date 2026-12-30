CREATE TABLE `references_references` (
	`organization_id` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`title` text NOT NULL,
	`employer` text NOT NULL,
	`email` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY (`organization_id`, `id`)
);
--> statement-breakpoint
CREATE INDEX `references_references_org_order` ON `references_references` (`organization_id`, `sort_order`, `created_at`);
--> statement-breakpoint
CREATE TABLE `references_intro_requests` (
	`organization_id` text NOT NULL,
	`id` text NOT NULL,
	`reference_id` text NOT NULL,
	`requester_name` text NOT NULL,
	`requester_email` text NOT NULL,
	`requester_company_role` text DEFAULT '' NOT NULL,
	`context_message` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY (`organization_id`, `id`)
);
--> statement-breakpoint
CREATE INDEX `references_intro_requests_org_status_created` ON `references_intro_requests` (`organization_id`, `status`, `created_at` DESC);
--> statement-breakpoint
CREATE INDEX `references_intro_requests_org_created` ON `references_intro_requests` (`organization_id`, `created_at` DESC);
--> statement-breakpoint
CREATE TABLE `references_intro_limits` (
	`visitor` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `references_intro_limits_at` ON `references_intro_limits` (`at`);
--> statement-breakpoint
CREATE INDEX `references_intro_limits_visitor_at` ON `references_intro_limits` (`visitor`, `at`);
