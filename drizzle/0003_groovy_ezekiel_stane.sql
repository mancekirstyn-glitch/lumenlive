CREATE TABLE `payidReviewActions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` int NOT NULL,
	`actorUserId` int NOT NULL,
	`action` enum('submitted','approved','rejected','note_added') NOT NULL,
	`reasonCode` varchar(64),
	`note` text,
	`beforeStatus` varchar(32) NOT NULL,
	`afterStatus` varchar(32) NOT NULL,
	`requestId` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payidReviewActions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payidSubmissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` int NOT NULL,
	`userId` int NOT NULL,
	`claimedAmountCents` int NOT NULL,
	`transferredAt` timestamp,
	`senderName` varchar(160),
	`bankReference` varchar(64),
	`evidenceNote` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payidSubmissions_id` PRIMARY KEY(`id`)
);
