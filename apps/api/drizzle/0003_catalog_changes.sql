CREATE TABLE `changes` (
	`term` text NOT NULL,
	`published` text NOT NULL,
	`course` text NOT NULL,
	`version` text NOT NULL,
	`previous` text NOT NULL,
	`stamp` text NOT NULL,
	`payload` text NOT NULL,
	PRIMARY KEY(`term`, `published`, `course`)
);
