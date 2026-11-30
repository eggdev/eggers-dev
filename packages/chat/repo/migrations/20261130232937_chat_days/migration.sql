CREATE TABLE "chat_days" (
	"organization_id" text,
	"day" text,
	"questions" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "chat_days_pkey" PRIMARY KEY("organization_id","day")
);
