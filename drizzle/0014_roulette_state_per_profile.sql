CREATE TABLE `roulette_state` (
	`profile_id` integer PRIMARY KEY NOT NULL,
	`spins` integer DEFAULT 0 NOT NULL,
	`daily_day` text DEFAULT '' NOT NULL,
	`play_seconds` integer DEFAULT 0 NOT NULL,
	`last_tick_at` integer DEFAULT 0 NOT NULL,
	`ads_window_start` integer DEFAULT 0 NOT NULL,
	`ads_in_window` integer DEFAULT 0 NOT NULL,
	`last_ad_at` integer DEFAULT 0 NOT NULL,
	`last_spin_at` integer DEFAULT 0 NOT NULL
);
