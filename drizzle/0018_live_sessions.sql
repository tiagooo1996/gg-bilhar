CREATE TABLE `live_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`pair_key` text NOT NULL,
	`mode` text NOT NULL,
	`player_a_id` integer NOT NULL,
	`player_b_id` integer NOT NULL,
	`status` text NOT NULL DEFAULT 'waiting',
	`turn_profile_id` integer NOT NULL,
	`version` integer NOT NULL DEFAULT 1,
	`turn_deadline_ms` integer NOT NULL DEFAULT 0,
	`winner_profile_id` integer,
	`state` text NOT NULL DEFAULT '{}',
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
