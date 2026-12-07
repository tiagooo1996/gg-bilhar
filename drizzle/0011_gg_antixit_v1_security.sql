ALTER TABLE `profiles` ADD COLUMN `last_match_at` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `last_ad_at` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `tournaments` ADD COLUMN `paid_stages` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
CREATE TABLE `security_events` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `profile_id` integer,
  `kind` text NOT NULL,
  `detail` text DEFAULT '' NOT NULL,
  `created_at` integer NOT NULL
);
