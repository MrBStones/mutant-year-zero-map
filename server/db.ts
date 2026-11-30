import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { blob, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { DEFAULT_ARK, DEFAULT_GRID, MAP_SOURCES, ROT_LEVELS, TERRAINS, VISIBILITIES } from "../src/model";

export const campaigns = sqliteTable("campaigns", {
  id: text().primaryKey(),
  owner: text().notNull(),
  title: text().notNull(),
  party: text(),
  ark: text().notNull().default(DEFAULT_ARK.blank),
  revision: integer().notNull().default(0),
  columns: integer().notNull().default(DEFAULT_GRID.columns),
  rows: integer().notNull().default(DEFAULT_GRID.rows),
  source: text({ enum: ["northern-reach", ...MAP_SOURCES] }).notNull().default("northern-reach"),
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
  image: blob({ mode: "buffer" }),
  pinned: integer({ mode: "boolean" }).notNull().default(false),
}, (table) => [primaryKey({ columns: [table.campaignId, table.id] })]);

export function openDatabase(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path, { create: true });
  sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  sqlite.transaction(() => {
    const { user_version } = sqlite.query<{ user_version: number }, []>("PRAGMA user_version").get()!;
    if (user_version > 3) throw new Error("This database was created by a newer version of Zone Atlas.");
    if (user_version === 0) sqlite.exec(`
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
    `);
    if (user_version < 2) sqlite.exec(`
      ALTER TABLE campaigns ADD COLUMN columns INTEGER NOT NULL DEFAULT ${DEFAULT_GRID.columns};
      ALTER TABLE campaigns ADD COLUMN rows INTEGER NOT NULL DEFAULT ${DEFAULT_GRID.rows};
      ALTER TABLE campaigns ADD COLUMN source TEXT NOT NULL DEFAULT 'northern-reach';
      ALTER TABLE sectors ADD COLUMN image BLOB;
      PRAGMA user_version = 2;
    `);
    if (user_version < 3) sqlite.exec(`
      ALTER TABLE campaigns ADD COLUMN ark TEXT NOT NULL DEFAULT '${DEFAULT_ARK.blank}';
      UPDATE campaigns SET ark = CASE source
        WHEN 'northern-reach' THEN '${DEFAULT_ARK["northern-reach"]}'
        WHEN 'copenhagen' THEN '${DEFAULT_ARK.copenhagen}'
        ELSE ark
      END;
      ALTER TABLE sectors ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
      PRAGMA user_version = 3;
    `);
  }).immediate();
  return { sqlite, db: drizzle(sqlite) };
}
