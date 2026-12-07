ALTER TABLE `profiles` ADD COLUMN `gems` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `ad_views` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `trial_cue_until` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE `ad_claims` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`tier` text NOT NULL,
	`claimed_at` integer NOT NULL
);
