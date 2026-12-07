CREATE TABLE `item_overrides` (
	`item_id` text PRIMARY KEY NOT NULL,
	`data` text,
	`removed` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `game_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
