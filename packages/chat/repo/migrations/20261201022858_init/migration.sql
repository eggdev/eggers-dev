CREATE TABLE `chat_days` (
	`organization_id` text NOT NULL,
	`day` text NOT NULL,
	`questions` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `chat_days_pk` PRIMARY KEY(`organization_id`, `day`)
);
--> statement-breakpoint
CREATE TABLE `chat_questions` (
	`visitor` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `chat_questions_visitor` ON `chat_questions` (`visitor`,`at`);--> statement-breakpoint
CREATE INDEX `chat_questions_at` ON `chat_questions` (`at`);