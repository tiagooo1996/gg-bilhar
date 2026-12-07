DELETE FROM `inventory` WHERE `id` NOT IN (SELECT MIN(`id`) FROM `inventory` GROUP BY `profile_id`, `item_id`);
--> statement-breakpoint
DELETE FROM `achievements` WHERE `id` NOT IN (SELECT MIN(`id`) FROM `achievements` GROUP BY `profile_id`, `achievement_id`);
--> statement-breakpoint
DELETE FROM `ad_claims` WHERE `id` NOT IN (SELECT MIN(`id`) FROM `ad_claims` GROUP BY `profile_id`, `tier`);
--> statement-breakpoint
CREATE UNIQUE INDEX `inventory_profile_item_uq` ON `inventory` (`profile_id`,`item_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `achievements_profile_ach_uq` ON `achievements` (`profile_id`,`achievement_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `ad_claims_profile_tier_uq` ON `ad_claims` (`profile_id`,`tier`);
