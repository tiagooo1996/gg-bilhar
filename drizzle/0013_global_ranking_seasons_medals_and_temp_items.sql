CREATE TABLE `season_stats` (
	`season` text NOT NULL,
	`profile_id` integer NOT NULL,
	`wins` integer DEFAULT 0 NOT NULL,
	`xp` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`season`, `profile_id`)
);
--> statement-breakpoint
CREATE TABLE `season_rewards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`season` text NOT NULL,
	`board` text NOT NULL,
	`place` integer NOT NULL,
	`coins` integer DEFAULT 0 NOT NULL,
	`temp_item_id` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `season_rewards_season_board_place_uq` ON `season_rewards` (`season`,`board`,`place`);
--> statement-breakpoint
CREATE TABLE `temp_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`item_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`source` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `temp_items_profile_item_uq` ON `temp_items` (`profile_id`,`item_id`);
