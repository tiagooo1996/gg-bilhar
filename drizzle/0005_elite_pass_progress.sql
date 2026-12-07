CREATE TABLE `pass_progress` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`season` text DEFAULT 'temporada-1' NOT NULL,
	`points` integer DEFAULT 0 NOT NULL,
	`elite_owned` integer DEFAULT 0 NOT NULL,
	`claimed_free` text DEFAULT '[]' NOT NULL,
	`claimed_elite` text DEFAULT '[]' NOT NULL
);
