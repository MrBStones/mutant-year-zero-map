import { randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, getTableColumns, ne, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { copenhagenGrid, copenhagenSectors } from "../src/copenhagen";
import {
  containsSector, DEFAULT_ARK, DEFAULT_GRID, MAP_SOURCES, MAX_GRID_SIZE, MAX_MAP_LENGTH, MAX_TILE_LENGTH,
  MIN_GRID_SIZE, PING_COOLDOWN_MS, ROT_LEVELS, SECTOR_ID_PATTERN, TERRAINS, VISIBILITIES, sectorIds,
  type Atlas, type Grid, type LiveMessage, type SectorPing, type View,
} from "../src/model";
import { campaigns, openDatabase, sectors } from "./db";
import { startingSectors, strokesFor } from "./terrain";

const role = t.Union([t.Literal("gm"), t.Literal("player")]);
const roomParams = t.Object({ id: t.String({ pattern: "^[a-f0-9]{32}$" }) });
const sectorId = t.String({ pattern: SECTOR_ID_PATTERN });
const sectorParams = t.Object({ ...roomParams.properties, sector: sectorId });
const gridSize = t.Integer({ minimum: MIN_GRID_SIZE, maximum: MAX_GRID_SIZE });
const { image: sectorImage, ...sectorColumns } = getTableColumns(sectors);
const copenhagenStrokes = new Map(copenhagenSectors.map(({ id, strokes }) => [id, strokes]));
const title = t.String({ minLength: 1, maxLength: 80, pattern: "\\S" });
// PATCH fields must stay absent when the caller omits them.
const enumWithoutDefault = <const T extends readonly [string, ...string[]]>(values: T) =>
  t.UnionEnum(values, { default: undefined });
const digest = (secret: string) => new Bun.CryptoHasher("sha256").update(secret).digest("hex");
const ownerCookie = (id: string) => `zone_owner_${id}`;
const cookieAge = 60 * 60 * 24 * 365;

export function createApp(options: { dbPath: string; origin?: string; assets?: string; dev?: boolean }) {
  const { db, sqlite } = openDatabase(options.dbPath);
  const listeners = new Map<string, { id: string; view: View; lastPingAt: number; send: (message: LiveMessage) => void }>();
  type Campaign = typeof campaigns.$inferSelect;

  function room(id: string) {
    return db.select().from(campaigns).where(eq(campaigns.id, id)).get();
  }

  function canEdit(campaign: Campaign, secret: unknown) {
    return typeof secret === "string" && /^[a-f0-9]{64}$/.test(secret)
      && timingSafeEqual(Buffer.from(campaign.owner), Buffer.from(digest(secret)));
  }

  function acceptsOrigin(request: Request) {
    const origin = request.headers.get("origin");
    if (!origin) return true;
    const target = new URL(request.url);
    if (origin === (options.origin ?? target.origin)) return true;
    if (!options.dev || options.origin || !URL.canParse(origin)) return false;
    const source = new URL(origin);
    return source.protocol === target.protocol && source.hostname === target.hostname && source.port === "5173";
  }

  function snapshot(campaign: Campaign, view: View): Atlas {
    const gm = view === "gm";
    const data = db.select({
      ...sectorColumns,
      hasArt: sql<number>`${sectorImage} IS NOT NULL`,
    }).from(sectors).where(and(
      eq(sectors.campaignId, campaign.id),
      gm ? undefined : ne(sectors.visibility, "hidden"),
    )).all();
    const expeditionPins = db.select({ id: sectors.id }).from(sectors).where(and(
      eq(sectors.campaignId, campaign.id), eq(sectors.pinned, true),
    )).all().map(({ id }) => id);
    return {
      id: campaign.id,
      title: campaign.title,
      party: campaign.party,
      ark: campaign.ark,
      expeditionPins,
      revision: campaign.revision,
      grid: { columns: campaign.columns, rows: campaign.rows },
      source: campaign.source,
      sectors: data.map(({ id, name, terrain, rot, visibility, description, gmNotes, hasArt }) => ({
        id, name, terrain, rot, visibility, description,
        strokes: campaign.source === "northern-reach" ? strokesFor(id) : (campaign.source === "copenhagen" ? copenhagenStrokes.get(id) ?? [] : []),
        ...(hasArt ? { hasArt: true } : {}),
        ...(gm ? { gmNotes } : {}),
      })),
    };
  }

  type NewCampaign = {
    title: string; source: Campaign["source"]; grid: Grid; party: string | null;
    areas: Omit<typeof sectors.$inferInsert, "campaignId">[];
  };

  function createCampaign({ title, source, grid, party, areas }: NewCampaign) {
    const id = randomBytes(16).toString("hex");
    const secret = randomBytes(32).toString("hex");
    const campaign = db.transaction((tx) => {
      const created = tx.insert(campaigns).values({
        id, owner: digest(secret), title, source, party, ark: party ?? DEFAULT_ARK[source], ...grid,
      }).returning().get();
      // Keep each insert below SQLite's variable limit, including image tiles.
      const batchSize = 80;
      for (let offset = 0; offset < areas.length; offset += batchSize) {
        const batch = areas.slice(offset, offset + batchSize);
        tx.insert(sectors).values(batch.map((sector) => ({ ...sector, campaignId: id }))).run();
      }
      return created;
    });
    return { secret, campaign };
  }

  function publish(campaign: Campaign) {
    const snapshots: Partial<Record<View, Atlas>> = {};
    for (const listener of listeners.values()) {
      if (listener.id === campaign.id) {
        listener.send(snapshots[listener.view] ??= snapshot(campaign, listener.view));
      }
    }
  }

  function revise(id: string, changes: Partial<Pick<Campaign, "title" | "party" | "ark">> = {}) {
    return db.update(campaigns).set({ ...changes, revision: sql`${campaigns.revision} + 1` })
      .where(eq(campaigns.id, id)).returning().get()!;
  }

  const app = new Elysia({
    serve: { maxRequestBodySize: MAX_MAP_LENGTH + 10_000 },
    websocket: { idleTimeout: 120, sendPings: true },
  })
    .onStop(() => sqlite.close())
    .group("/api", (api) => api
      .onRequest(({ set }) => {
        set.headers["cache-control"] = "no-store";
      })
      .get("/health", () => ({ ok: true as const }))
      .post("/zones", ({ cookie, request, status }) => {
        if (!acceptsOrigin(request)) return status(403, { message: "This origin cannot create a campaign." });
        const { secret, campaign } = createCampaign({
          title: "The Northern Reach", source: "northern-reach", grid: DEFAULT_GRID, party: DEFAULT_ARK["northern-reach"], areas: startingSectors,
        });
        cookie[ownerCookie(campaign.id)].set({
          value: secret, httpOnly: true, sameSite: "strict", path: "/", maxAge: cookieAge,
          secure: (options.origin ?? request.url).startsWith("https:"),
        });
        return status(201, snapshot(campaign, "gm"));
      })
      .post("/zones/create", ({ body, cookie, request, status }) => {
        if (!acceptsOrigin(request)) return status(403, { message: "This origin cannot create a campaign." });
        const { source, title, startingSector: party, tiles } = body;
        const grid = source === "copenhagen" ? copenhagenGrid : { columns: body.columns, rows: body.rows };
        if (party && !containsSector(grid, party)) return status(422, { message: "Choose a starting sector inside the grid." });
        const ids = sectorIds(grid);
        let images: Buffer[] | undefined;
        if (source === "image") {
          if (!tiles || tiles.length !== ids.length || tiles.reduce((size, tile) => size + tile.length, 0) > MAX_MAP_LENGTH) {
            return status(422, { message: "Upload a complete map that fits within the image size limit." });
          }
          images = tiles.map((tile) => Buffer.from(tile, "base64"));
          if (images.some((image, index) =>
            image.length < 6 || image[0] !== 255 || image[1] !== 216 || image[2] !== 255 ||
            image[image.length - 2] !== 255 || image[image.length - 1] !== 217 ||
            image.toString("base64") !== tiles[index]
          )) return status(422, { message: "One or more map image tiles could not be read." });
        } else if (tiles) {
          return status(422, { message: "Image tiles require an image map." });
        }
        const areas: NewCampaign["areas"] = ids.map((id, index) => {
          const preset = source === "copenhagen" ? copenhagenSectors[index] : undefined;
          return {
            id, name: preset?.name ?? "", terrain: preset?.terrain ?? "Open ground", rot: preset?.rot ?? "None",
            visibility: id === party ? "revealed" : "hidden", description: "", gmNotes: "",
            ...(images ? { image: images[index] } : {}),
          };
        });
        const { secret, campaign } = createCampaign({ title: title.trim(), source, grid, party, areas });
        cookie[ownerCookie(campaign.id)].set({
          value: secret, httpOnly: true, sameSite: "strict", path: "/", maxAge: cookieAge,
          secure: (options.origin ?? request.url).startsWith("https:"),
        });
        return status(201, snapshot(campaign, "gm"));
      }, {
        body: t.Object({
          title, source: enumWithoutDefault(MAP_SOURCES), columns: gridSize, rows: gridSize,
          startingSector: t.Nullable(sectorId),
          tiles: t.Optional(t.Array(t.String({ maxLength: MAX_TILE_LENGTH }), { maxItems: MAX_GRID_SIZE ** 2 })),
        }, { additionalProperties: false }),
      })
      .get("/zones/:id", ({ params: { id }, query, cookie, status }) => {
        const campaign = room(id);
        if (!campaign) return status(404, { message: "Campaign not found. Check the link with your GM." });
        if (query.view === "gm" && !canEdit(campaign, cookie[ownerCookie(id)].value)) {
          return status(403, { message: "GM access belongs to the browser that created this campaign." });
        }
        return snapshot(campaign, query.view);
      }, { params: roomParams, query: t.Object({ view: role }) })
      .patch("/zones/:id", ({ params: { id }, body, cookie, request, status }) => {
        const campaign = room(id);
        if (!campaign) return status(404, { message: "Campaign not found." });
        if (!acceptsOrigin(request) || !canEdit(campaign, cookie[ownerCookie(id)].value)) {
          return status(403, { message: "GM access is required to change the campaign." });
        }
        if (body.party && !containsSector(campaign, body.party)) {
          return status(422, { message: "Choose a party location inside the grid." });
        }
        if (body.ark && !containsSector(campaign, body.ark)) {
          return status(422, { message: "Choose an Ark location inside the grid." });
        }
        if (body.title === undefined && body.party === undefined && body.ark === undefined) {
          return status(422, { message: "Provide a campaign change." });
        }
        const updated = db.transaction(() => {
          if (body.party) {
            db.update(sectors).set({ visibility: "revealed" }).where(and(
              eq(sectors.campaignId, id), eq(sectors.id, body.party), eq(sectors.visibility, "hidden"),
            )).run();
          }
          return revise(id, {
            ...(body.title !== undefined ? { title: body.title.trim() } : {}),
            ...(body.party !== undefined ? { party: body.party } : {}),
            ...(body.ark !== undefined ? { ark: body.ark } : {}),
          });
        });
        publish(updated);
        return snapshot(updated, "gm");
      }, {
        params: roomParams,
        body: t.Object({
          title: t.Optional(title), party: t.Optional(t.Nullable(sectorId)), ark: t.Optional(sectorId),
        }, { additionalProperties: false }),
      })
      .get("/zones/:id/sectors/:sector/art", ({ params: { id, sector }, query, cookie, status }) => {
        const campaign = room(id);
        if (!campaign) return status(404, { message: "Map image unavailable." });
        if (query.view === "gm" && !canEdit(campaign, cookie[ownerCookie(id)].value)) {
          return status(403, { message: "GM access is required to view this image." });
        }
        const area = db.select({ image: sectorImage }).from(sectors).where(and(
          eq(sectors.campaignId, id), eq(sectors.id, sector),
          query.view === "player" ? ne(sectors.visibility, "hidden") : undefined,
        )).get();
        if (!area?.image) return status(404, { message: "Map image unavailable." });
        return new Response(new Uint8Array(area.image), {
          headers: { "content-type": "image/jpeg", "cache-control": "no-store", "x-content-type-options": "nosniff" },
        });
      }, { params: sectorParams, query: t.Object({ view: role }) })
      .patch("/zones/:id/sectors/:sector", ({ params: { id, sector }, body, cookie, request, status }) => {
        const campaign = room(id);
        if (!campaign) return status(404, { message: "Campaign not found." });
        if (!acceptsOrigin(request) || !canEdit(campaign, cookie[ownerCookie(id)].value)) {
          return status(403, { message: "GM access is required to change a sector." });
        }
        if (!containsSector(campaign, sector)) return status(404, { message: "Sector not found." });
        const { name, terrain, rot, visibility, description, gmNotes, pinned } = body;
        const changes = { name, terrain, rot, visibility, description, gmNotes, pinned };
        if (Object.values(changes).every((value) => value === undefined)) {
          return status(422, { message: "Provide at least one sector change." });
        }
        const updated = db.transaction(() => {
          db.update(sectors).set(changes).where(and(eq(sectors.campaignId, id), eq(sectors.id, sector))).run();
          return revise(id, visibility === "hidden" && campaign.party === sector ? { party: null } : {});
        });
        publish(updated);
        return snapshot(updated, "gm");
      }, {
        params: sectorParams,
        body: t.Object({
          name: t.Optional(t.String({ maxLength: 70 })),
          terrain: t.Optional(enumWithoutDefault(TERRAINS)),
          rot: t.Optional(enumWithoutDefault(ROT_LEVELS)),
          visibility: t.Optional(enumWithoutDefault(VISIBILITIES)),
          description: t.Optional(t.String({ maxLength: 1800 })),
          gmNotes: t.Optional(t.String({ maxLength: 2400 })),
          pinned: t.Optional(t.Boolean()),
        }, { additionalProperties: false }),
      })
      .ws("/zones/:id/live", {
        params: roomParams,
        query: t.Object({ view: role }),
        body: t.Object({ sector: sectorId }, { additionalProperties: false }),
        beforeHandle({ params: { id }, query, cookie, request, status }) {
          const campaign = room(id);
          if (!campaign) return status(404, { message: "Campaign not found." });
          if (!acceptsOrigin(request) || (query.view === "gm" && !canEdit(campaign, cookie[ownerCookie(id)].value))) {
            return status(403, { message: "The live map is unavailable from this session." });
          }
        },
        open(ws) {
          const { params: { id }, query: { view } } = ws.data;
          const campaign = room(id);
          if (!campaign) return ws.close(1008);
          listeners.set(ws.id, { id, view, lastPingAt: 0, send: (message) => { ws.send(message); } });
          ws.send(snapshot(campaign, view));
        },
        message(ws, { sector }) {
          const sender = listeners.get(ws.id);
          const now = Date.now();
          if (!sender || sender.view !== "player" || now - sender.lastPingAt < PING_COOLDOWN_MS) return;
          const campaign = room(sender.id);
          if (!campaign || !containsSector(campaign, sector)) return;
          sender.lastPingAt = now;
          const ping: SectorPing = { type: "ping", sender: ws.id, sector };
          for (const listener of listeners.values()) {
            if (listener.id === sender.id) listener.send(ping);
          }
        },
        close(ws) {
          listeners.delete(ws.id);
        },
      }));

  if (options.assets) {
    const root = options.assets;
    app.get("/*", async ({ path, set, status }) => {
      if (path.startsWith("/api/")) return status(404, { message: "API endpoint not found." });
      if (path.includes("..") || path.includes("\\")) return status(404, "Not found");
      if (path === "/" || path === "/create" || path === "/create/" || /^\/(?:gm|play)\/[a-f0-9]{32}\/?$/.test(path)) {
        set.headers["cache-control"] = "no-cache";
        return Bun.file(`${root}/index.html`);
      }
      const file = Bun.file(`${root}${path}`);
      if (!await file.exists()) return status(404, "Not found");
      if (path.startsWith("/assets/")) set.headers["cache-control"] = "public, max-age=31536000, immutable";
      return file;
    });
  }

  return app;
}

export type App = ReturnType<typeof createApp>;
