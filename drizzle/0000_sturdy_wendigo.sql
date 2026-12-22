CREATE TABLE `records` (
	`owner` text NOT NULL,
	`id` text NOT NULL,
	`changed` integer NOT NULL,
	`body` text NOT NULL,
	PRIMARY KEY(`owner`, `id`)
);
