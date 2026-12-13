-- GG Bilhar — migração 0034 (v3.2, Fragmentos de Tacos).
CREATE TABLE `cue_fragments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`profile_id` integer NOT NULL,
	`cue_id` text NOT NULL,
	`amount` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cue_fragments_profile_cue_uq` ON `cue_fragments` (`profile_id`,`cue_id`);
