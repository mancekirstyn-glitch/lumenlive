CREATE TABLE `payidPurchases` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`packId` varchar(32) NOT NULL,
	`tokenAmount` int NOT NULL,
	`priceCents` int NOT NULL,
	`currency` varchar(3) NOT NULL DEFAULT 'AUD',
	`referenceId` varchar(32) NOT NULL,
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`reviewedByUserId` int,
	`reviewedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payidPurchases_id` PRIMARY KEY(`id`),
	CONSTRAINT `payidPurchases_referenceId_unique` UNIQUE(`referenceId`)
);
