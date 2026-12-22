import { sqliteTable, integer, text, primaryKey } from "drizzle-orm/sqlite-core"
export const records = sqliteTable(
  "records",
  {
    owner: text("owner").notNull(),
    id: text("id").notNull(),
    changed: integer("changed").notNull(),
    body: text("body").notNull(),
  },
  (t) => [primaryKey({ columns: [t.owner, t.id] })],
)
