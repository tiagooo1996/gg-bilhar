CREATE TABLE `purchase_orders` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `profile_id` integer NOT NULL,
  `kind` text NOT NULL,
  `pack_id` text DEFAULT '' NOT NULL,
  `title` text NOT NULL,
  `amount_cents` integer NOT NULL,
  `gems` integer DEFAULT 0 NOT NULL,
  `coins` integer DEFAULT 0 NOT NULL,
  `status` text DEFAULT 'aguardando_pagamento' NOT NULL,
  `created_at` integer NOT NULL
);
