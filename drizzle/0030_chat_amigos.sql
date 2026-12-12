-- GG Bilhar — migração 0030 (v2.77, chat entre amigos + cargo de admin (staff)): nova tabela
-- friend_messages para a conversa 1 a 1 fora da partida, só entre
-- amigos (regra imposta nas ações). read_at = 0 = não lida.
CREATE TABLE `friend_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sender_profile_id` integer NOT NULL,
	`recipient_profile_id` integer NOT NULL,
	`body` text NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL,
	`read_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `friend_messages_pair_idx` ON `friend_messages` (`sender_profile_id`,`recipient_profile_id`,`id`);
--> statement-breakpoint
CREATE INDEX `friend_messages_recipient_idx` ON `friend_messages` (`recipient_profile_id`,`read_at`);
--> statement-breakpoint
ALTER TABLE `profiles` ADD `role` text DEFAULT 'player' NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD `role_granted_at` integer DEFAULT 0 NOT NULL;
