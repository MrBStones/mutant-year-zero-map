import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { ROT_LEVELS, TERRAINS, VISIBILITIES } from "../src/model";

export const campaigns = sqliteTable("campaigns", {
  id: text().primaryKey(),
  owner: text().notNull(),
  title: text().notNull(),
  party: text(),
  revision: integer().notNull().default(0),
});

export const sectors = sqliteTable("sectors", {
  campaignId: text("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  id: text().notNull(),
  name: text().notNull(),
  terrain: text({ enum: TERRAINS }).notNull(),
  rot: text({ enum: ROT_LEVELS }).notNull(),
  visibility: text({ enum: VISIBILITIES }).notNull(),
  description: text().notNull(),
  gmNotes: text("gm_notes").notNull(),
}, (table) => [primaryKey({ columns: [table.campaignId, table.id] })]);

export function openDatabase(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path, { create: true });
  sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  sqlite.transaction(() => {
    const { user_version } = sqlite.query<{ user_version: number }, []>("PRAGMA user_version").get()!;
    if (user_version > 1) throw new Error("This database was created by a newer version of Zone Atlas.");
    if (user_version === 1) return;
    sqlite.exec(`
      CREATE TABLE campaigns (
        id TEXT PRIMARY KEY NOT NULL, owner TEXT NOT NULL, title TEXT NOT NULL,
        party TEXT, revision INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE sectors (
        campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
        id TEXT NOT NULL, name TEXT NOT NULL, terrain TEXT NOT NULL, rot TEXT NOT NULL,
        visibility TEXT NOT NULL, description TEXT NOT NULL, gm_notes TEXT NOT NULL,
        PRIMARY KEY (campaign_id, id)
      );
      PRAGMA user_version = 1;
    `);
  }).immediate();
  return { sqlite, db: drizzle(sqlite) };
}
