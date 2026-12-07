ALTER TABLE `profiles` ADD COLUMN `email` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `password_hash` text DEFAULT '' NOT NULL;
