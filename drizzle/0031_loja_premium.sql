-- GG Bilhar — migração 0031 (v2.91, Loja Premium: VIP GG, Pacote
-- Iniciante e Baú GG). Colunas novas em profiles + histórico do baú.
ALTER TABLE `profiles` ADD `vip_until` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD `vip_daily_day` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD `starter_pack_claimed` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD `chest_count` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE `chest_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`prize_kind` text NOT NULL,
	`prize_label` text DEFAULT '' NOT NULL,
	`amount` integer DEFAULT 0 NOT NULL,
	`item_id` text DEFAULT '' NOT NULL,
	`converted` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `chest_history_profile_idx` ON `chest_history` (`profile_id`,`id`);
