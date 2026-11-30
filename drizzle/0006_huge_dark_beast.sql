CREATE TABLE `liveBroadcasts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`provider` varchar(64) NOT NULL,
	`roomName` varchar(128) NOT NULL,
	`providerRoomId` varchar(128),
	`playbackUrl` varchar(512),
	`status` enum('provisioning','ready','live','ended','failed') NOT NULL DEFAULT 'provisioning',
	`failureReason` varchar(255),
	`providerMetadata` text,
	`startedAt` timestamp,
	`endedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `liveBroadcasts_id` PRIMARY KEY(`id`),
	CONSTRAINT `liveBroadcasts_sessionId_unique` UNIQUE(`sessionId`),
	CONSTRAINT `liveBroadcasts_roomName_unique` UNIQUE(`roomName`)
);
--> statement-breakpoint
CREATE TABLE `liveSessionEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`broadcastId` int,
	`actorUserId` int,
	`type` enum('session_created','broadcast_preparing','broadcast_ready','session_live','session_ending','session_ended','session_failed','broadcast_ended','heartbeat') NOT NULL,
	`beforeStatus` varchar(32),
	`afterStatus` varchar(32) NOT NULL,
	`requestId` varchar(64),
	`metadata` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `liveSessionEvents_id` PRIMARY KEY(`id`),
	CONSTRAINT `liveSessionEvents_requestId_unique` UNIQUE(`requestId`)
);
--> statement-breakpoint
CREATE TABLE `liveSessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`creatorId` int NOT NULL,
	`sessionKey` varchar(64) NOT NULL,
	`creationRequestId` varchar(64),
	`title` varchar(160) NOT NULL,
	`category` varchar(64) NOT NULL,
	`status` enum('created','preparing','ready','live','ending','ended','failed') NOT NULL DEFAULT 'created',
	`failureReason` varchar(255),
	`startedAt` timestamp,
	`endedAt` timestamp,
	`lastHeartbeatAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `liveSessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `liveSessions_sessionKey_unique` UNIQUE(`sessionKey`),
	CONSTRAINT `liveSessions_creationRequestId_unique` UNIQUE(`creationRequestId`)
);
--> statement-breakpoint
CREATE INDEX `liveSessionEvents_session_created_idx` ON `liveSessionEvents` (`sessionId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `liveSessions_creator_status_idx` ON `liveSessions` (`creatorId`,`status`);