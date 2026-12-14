CREATE TABLE `courses` (
	`term` text NOT NULL,
	`version` text NOT NULL,
	`id` text NOT NULL,
	`details` text NOT NULL,
	`rules` text,
	PRIMARY KEY(`term`, `version`, `id`)
);
--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`payload` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `terms` (
	`term` text PRIMARY KEY NOT NULL,
	`version` text NOT NULL,
	`stamp` text NOT NULL
);
