CREATE TABLE `app_rewards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`device_id` text NOT NULL,
	`claimed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `app_rewards_profile_uq` ON `app_rewards` (`profile_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `app_rewards_device_uq` ON `app_rewards` (`device_id`);
