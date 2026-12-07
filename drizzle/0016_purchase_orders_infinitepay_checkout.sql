ALTER TABLE `purchase_orders` ADD COLUMN `checkout_url` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD COLUMN `order_nsu` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD COLUMN `transaction_nsu` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD COLUMN `capture_method` text DEFAULT '' NOT NULL;
