-- GG Bilhar — migração 0035 (Avisos globais + Baú drop do dono).
CREATE TABLE `broadcasts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`created_by` integer NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL,
	`expires_at` integer DEFAULT 0 NOT NULL,
	`ended_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `broadcast_dismissals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`broadcast_id` integer NOT NULL,
	`profile_id` integer NOT NULL,
	`dismissed_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `broadcast_dismissals_uq` ON `broadcast_dismissals` (`broadcast_id`,`profile_id`);
--> statement-breakpoint
CREATE TABLE `chest_drops` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`reward_kind` text NOT NULL,
	`reward_amount` integer DEFAULT 0 NOT NULL,
	`reward_item_id` text DEFAULT '' NOT NULL,
	`total_quantity` integer DEFAULT 0 NOT NULL,
	`claimed_count` integer DEFAULT 0 NOT NULL,
	`created_by` integer NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL,
	`expires_at` integer DEFAULT 0 NOT NULL,
	`ended_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `chest_drop_claims` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`drop_id` integer NOT NULL,
	`profile_id` integer NOT NULL,
	`claimed_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chest_drop_claims_uq` ON `chest_drop_claims` (`drop_id`,`profile_id`);
