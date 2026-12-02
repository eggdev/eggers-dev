ALTER TABLE `jobs_fits` ADD `stops` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_fits` ADD `grade` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_fits` ADD `qualifications` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_fits` ADD `skills` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_fits` ADD `level` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_fits` ADD `gap_types` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_preferences` ADD `authorized_in` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_preferences` ADD `needs_sponsorship` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_preferences` ADD `pay_floor` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_preferences` ADD `pay_currency` text DEFAULT 'USD' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs_preferences` ADD `workplaces` text DEFAULT '[]' NOT NULL;