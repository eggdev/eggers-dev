CREATE TABLE `public_chat_turns` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`visitor` text NOT NULL,
	`asked_at` integer NOT NULL,
	`turn_index` integer DEFAULT 0 NOT NULL,
	`question` text NOT NULL,
	`answer` text NOT NULL,
	`known` integer DEFAULT 1 NOT NULL,
	`fit_verdict` text DEFAULT '' NOT NULL,
	`latency_ms` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'answered' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `public_chat_turns_org_asked_at` ON `public_chat_turns` (`organization_id`, `asked_at` DESC);
--> statement-breakpoint
CREATE INDEX `public_chat_turns_org_known_asked_at` ON `public_chat_turns` (`organization_id`, `known`, `asked_at` DESC);
