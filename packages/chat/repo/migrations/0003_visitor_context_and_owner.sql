ALTER TABLE `public_chat_turns` ADD COLUMN `is_owner` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `public_chat_turns` ADD COLUMN `location` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `public_chat_turns` ADD COLUMN `org` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `public_chat_turns` ADD COLUMN `source` text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE INDEX `public_chat_turns_org_owner_asked_at` ON `public_chat_turns` (`organization_id`, `is_owner`, `asked_at` DESC);
