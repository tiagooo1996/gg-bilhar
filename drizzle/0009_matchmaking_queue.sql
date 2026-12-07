CREATE TABLE `matchmaking_queue` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `profile_id` integer NOT NULL,
  `mode` text NOT NULL,
  `level` integer NOT NULL,
  `status` text DEFAULT 'waiting' NOT NULL,
  `opponent_profile_id` integer,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `matchmaking_queue_profile_uq` ON `matchmaking_queue` (`profile_id`);
