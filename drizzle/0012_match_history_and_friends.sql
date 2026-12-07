CREATE TABLE `match_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`mode` text NOT NULL,
	`won` integer NOT NULL DEFAULT 0,
	`difficulty` text NOT NULL DEFAULT 'medio',
	`opponent_name` text NOT NULL DEFAULT '',
	`balls_potted` integer NOT NULL DEFAULT 0,
	`coins_earned` integer NOT NULL DEFAULT 0,
	`xp_earned` integer NOT NULL DEFAULT 0,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `friends` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`friend_profile_id` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `friends_profile_friend_uq` ON `friends` (`profile_id`,`friend_profile_id`);
