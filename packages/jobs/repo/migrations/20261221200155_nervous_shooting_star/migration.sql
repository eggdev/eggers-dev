CREATE TABLE `jobs_company_apply_guides` (
	`id` text NOT NULL,
	`organization_id` text NOT NULL,
	`company` text DEFAULT '' NOT NULL,
	`careers_url` text DEFAULT '' NOT NULL,
	`channel` text DEFAULT 'ats' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`subject_hint` text DEFAULT '' NOT NULL,
	`external_url` text DEFAULT '' NOT NULL,
	`artifacts` text DEFAULT '[]' NOT NULL,
	`snippet` text DEFAULT '' NOT NULL,
	`overrides_ats` integer DEFAULT false NOT NULL,
	`last_checked_at` integer,
	`last_problem` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `jobs_company_apply_guides_pk` PRIMARY KEY(`organization_id`, `id`)
);
