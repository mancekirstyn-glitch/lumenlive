ALTER TABLE `payidPurchases` MODIFY COLUMN `status` enum('pending','under_review','approved','rejected','expired') NOT NULL DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE `payidReviewActions` MODIFY COLUMN `action` enum('submitted','marked_under_review','approved','rejected','expired','note_added') NOT NULL;--> statement-breakpoint
ALTER TABLE `payidPurchases` ADD `expiresAt` timestamp NOT NULL;--> statement-breakpoint
ALTER TABLE `payidPurchases` ADD `claimedByUserId` int;--> statement-breakpoint
ALTER TABLE `payidPurchases` ADD `claimedAt` timestamp;