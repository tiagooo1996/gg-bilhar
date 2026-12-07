CREATE TABLE `game_invites` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`inviter_profile_id` integer NOT NULL,
	`mode` text NOT NULL,
	`status` text DEFAULT 'waiting' NOT NULL,
	`guest_profile_id` integer,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `game_invites_code_uq` ON `game_invites` (`code`);
