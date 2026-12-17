import { sqliteTable, text, integer, primaryKey, index } from "drizzle-orm/sqlite-core";
export const terms = sqliteTable("terms", {
  term: text().primaryKey(),
  version: text().notNull(),
  stamp: text().notNull(),
  checked: text(),
  previous: text(),
  older: text(),
  enrollment: text(),
});
export const courses = sqliteTable(
  "courses",
  {
    term: text().notNull(),
    version: text().notNull(),
    id: text().notNull(),
    details: text().notNull(),
    rules: text(),
  },
  (t) => [primaryKey({ columns: [t.term, t.version, t.id] })],
);
export const plans = sqliteTable(
  "plans",
  {
    id: text().primaryKey(),
    payload: text().notNull(),
    expires: integer().notNull(),
  },
  (t) => [index("plans_expires").on(t.expires)],
);
export const changes = sqliteTable(
  "changes",
  {
    term: text().notNull(),
    published: text().notNull(),
    course: text().notNull(),
    version: text().notNull(),
    previous: text().notNull(),
    stamp: text().notNull(),
    payload: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.term, t.published, t.course] })],
);

// One aggregate per UTC day. No client identifiers are stored.
export const shareUsage = sqliteTable("share_usage", {
  day: integer("day").primaryKey(),
  created: integer("created").notNull(),
  bytes: integer("bytes").notNull(),
});
