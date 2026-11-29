import { randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { ROT_LEVELS, TERRAINS, VISIBILITIES, type Atlas, type View } from "../src/model";
import { campaigns, openDatabase, sectors } from "./db";
import { startingSectors, strokesFor } from "./terrain";

const role = t.Union([t.Literal("gm"), t.Literal("player")]);
const roomParams = t.Object({ id: t.String({ pattern: "^[a-f0-9]{32}$" }) });
const sectorId = t.String({ pattern: "^[A-I][1-7]$" });
const title = t.String({ minLength: 1, maxLength: 80, pattern: "\\S" });
// PATCH fields must stay absent when the caller omits them.
const patchEnum = <const T extends readonly [string, ...string[]]>(values: T) =>
  t.UnionEnum(values, { default: undefined });
const digest = (secret: string) => new Bun.CryptoHasher("sha256").update(secret).digest("hex");
const ownerCookie = (id: string) => `zone_owner_${id}`;
const cookieAge = 60 * 60 * 24 * 365;

export function createApp(options: { dbPath: string; origin?: string; assets?: string; dev?: boolean }) {
  const { db, sqlite } = openDatabase(options.dbPath);
  const listeners = new Map<string, { id: string; view: View; send: (atlas: Atlas) => void }>();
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
    const data = db.select().from(sectors).where(and(
      eq(sectors.campaignId, campaign.id),
      gm ? undefined : ne(sectors.visibility, "hidden"),
    )).all();
    return {
      id: campaign.id,
      title: campaign.title,
      party: campaign.party,
      revision: campaign.revision,
      sectors: data.map(({ id, name, terrain, rot, visibility, description, gmNotes }) => ({
        id, name, terrain, rot, visibility, description, strokes: strokesFor(id),
        ...(gm ? { gmNotes } : {}),
      })),
    };
  }

  function publish(campaign: Campaign) {
    const snapshots: Partial<Record<View, Atlas>> = {};
    for (const listener of listeners.values()) {
      if (listener.id === campaign.id) {
        listener.send(snapshots[listener.view] ??= snapshot(campaign, listener.view));
      }
    }
  }

  function revise(id: string, changes: Partial<Pick<Campaign, "title" | "party">> = {}) {
    return db.update(campaigns).set({ ...changes, revision: sql`${campaigns.revision} + 1` })
      .where(eq(campaigns.id, id)).returning().get()!;
  }

  const app = new Elysia({ websocket: { idleTimeout: 120, sendPings: true } })
    .onStop(() => sqlite.close())
    .group("/api", (api) => api
      .onRequest(({ set }) => {
        set.headers["cache-control"] = "no-store";
      })
      .get("/health", () => ({ ok: true as const }))
      .post("/zones", ({ cookie, request, status }) => {
        if (!acceptsOrigin(request)) return status(403, { message: "This origin cannot create a campaign." });
        const id = randomBytes(16).toString("hex");
        const secret = randomBytes(32).toString("hex");
        const campaign = db.transaction((tx) => {
          const created = tx.insert(campaigns).values({
            id, owner: digest(secret), title: "The Northern Reach", party: "D4",
          }).returning().get();
          tx.insert(sectors).values(startingSectors.map((sector) => ({ ...sector, campaignId: id }))).run();
          return created;
        });
        cookie[ownerCookie(id)].set({
          value: secret, httpOnly: true, sameSite: "strict", path: "/", maxAge: cookieAge,
          secure: (options.origin ?? request.url).startsWith("https:"),
        });
        return status(201, snapshot(campaign, "gm"));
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
        if (body.title === undefined && body.party === undefined) {
          return status(422, { message: "Provide a campaign name or party location." });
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
          });
        });
        publish(updated);
        return snapshot(updated, "gm");
      }, {
        params: roomParams,
        body: t.Object({ title: t.Optional(title), party: t.Optional(t.Nullable(sectorId)) }, { additionalProperties: false }),
      })
      .patch("/zones/:id/sectors/:sector", ({ params: { id, sector }, body, cookie, request, status }) => {
        const campaign = room(id);
        if (!campaign) return status(404, { message: "Campaign not found." });
        if (!acceptsOrigin(request) || !canEdit(campaign, cookie[ownerCookie(id)].value)) {
          return status(403, { message: "GM access is required to change a sector." });
        }
        const { name, terrain, rot, visibility, description, gmNotes } = body;
        const changes = { name, terrain, rot, visibility, description, gmNotes };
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
        params: t.Object({ ...roomParams.properties, sector: sectorId }),
        body: t.Object({
          name: t.Optional(t.String({ maxLength: 70 })),
          terrain: t.Optional(patchEnum(TERRAINS)),
          rot: t.Optional(patchEnum(ROT_LEVELS)),
          visibility: t.Optional(patchEnum(VISIBILITIES)),
          description: t.Optional(t.String({ maxLength: 1800 })),
          gmNotes: t.Optional(t.String({ maxLength: 2400 })),
        }, { additionalProperties: false }),
      })
      .ws("/zones/:id/live", {
        params: roomParams,
        query: t.Object({ view: role }),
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
          listeners.set(ws.id, { id, view, send: (atlas) => { ws.send(atlas); } });
          ws.send(snapshot(campaign, view));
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
      if (path === "/" || /^\/(?:gm|play)\/[a-f0-9]{32}\/?$/.test(path)) {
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
