import { Database } from "bun:sqlite";
import { treaty } from "@elysia/eden";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app";
import type { Atlas, LiveMessage } from "../src/model";

function start(dbPath: string) {
  const app = createApp({ dbPath }).listen({ hostname: "127.0.0.1", port: 0 });
  return { app, url: `http://127.0.0.1:${app.server!.port}` };
}

const BunWebSocket = WebSocket as typeof WebSocket & { new (url: string, options: Bun.WebSocketOptions): WebSocket };

function observe<Message = Atlas>(url: string, id: string, view: "gm" | "player", cookie?: string) {
  const socket = new BunWebSocket(`${url.replace("http:", "ws:")}/api/zones/${id}/live?view=${view}`, {
    headers: cookie ? { cookie } : {},
  });
  const queue: Message[] = [];
  const waiting: ((value: Message) => void)[] = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)) as Message;
    const next = waiting.shift();
    if (next) next(message);
    else queue.push(message);
  });
  return {
    socket,
    next: () => {
      if (queue.length) return Promise.resolve(queue.shift()!);
      return new Promise<Message>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Timed out waiting for a ${view} message`)), 1500);
        waiting.push((value) => {
          clearTimeout(timeout);
          resolve(value);
        });
      });
    },
  };
}

test("player sector pings reach their live campaign without revealing fog or editing the map", async () => {
  const { app, url } = start(":memory:");
  const sockets: WebSocket[] = [];
  try {
    const api = treaty<typeof app>(url).api.zones;
    const created = await api.post();
    const id = created.data!.id;
    const other = (await api.post()).data!.id;
    const cookie = created.response.headers.get("set-cookie")!.split(";")[0];
    const gm = observe<LiveMessage>(url, id, "gm", cookie);
    const sender = observe<LiveMessage>(url, id, "player");
    const teammate = observe<LiveMessage>(url, id, "player");
    const otherRoom = observe<LiveMessage>(url, other, "player");
    sockets.push(gm.socket, sender.socket, teammate.socket, otherRoom.socket);
    const [, initial] = await Promise.all([gm.next(), sender.next(), teammate.next(), otherRoom.next()]);
    if (!("sectors" in initial)) throw new Error("Expected the initial player snapshot");

    gm.socket.send(JSON.stringify({ sector: "A1" }));
    sender.socket.send(JSON.stringify({ sector: "J2" }));
    sender.socket.send(JSON.stringify({ sector: "H2" }));
    sender.socket.send(JSON.stringify({ sector: "H3" }));
    const ping = await gm.next();
    expect(ping).toEqual({ type: "ping", sender: expect.any(String), sector: "H2" });
    expect(await sender.next()).toEqual(ping);
    expect(await teammate.next()).toEqual(ping);

    teammate.socket.send(JSON.stringify({ sector: "B3" }));
    expect(await gm.next()).toEqual({ type: "ping", sender: expect.any(String), sector: "B3" });

    otherRoom.socket.send(JSON.stringify({ sector: "I7" }));
    expect(await otherRoom.next()).toEqual({ type: "ping", sender: expect.any(String), sector: "I7" });

    const after = await api({ id }).get({ query: { view: "player" } });
    expect(after.data).toEqual(initial);
    expect(after.data?.sectors.some(({ id: sector }) => sector === "H2")).toBe(false);
    expect((await api({ id }).sectors({ sector: "H2" }).patch({ visibility: "revealed" })).status).toBe(403);
  } finally {
    for (const socket of sockets) socket.close();
    await app.stop(true);
  }
});

test("fog, notes and party changes sync by role and survive a restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zone-atlas-test-"));
  const dbPath = join(dir, "zone.sqlite");
  let server = start(dbPath);
  const sockets: WebSocket[] = [];
  try {
    const anonymous = treaty<typeof server.app>(server.url).api.zones;
    const created = await anonymous.post();
    expect(created.status).toBe(201);
    const original = created.data!;
    const cookie = created.response.headers.get("set-cookie")!;
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=strict");
    const gmHeaders = { cookie: cookie.split(";")[0] };
    const gm = treaty<typeof server.app>(server.url, { headers: gmHeaders }).api.zones({ id: original.id });
    const player = anonymous({ id: original.id });
    const sector = player.sectors({ sector: "H2" });

    expect(original.sectors).toHaveLength(63);
    expect(original.sectors.find(({ id }) => id === "H2")?.visibility).toBe("hidden");
    const visitor = await player.get({ query: { view: "player" } });
    expect(visitor.data?.sectors.find(({ id }) => id === "H2")).toBeUndefined();
    expect(visitor.data?.sectors.some((area) => "gmNotes" in area)).toBe(false);
    expect((await player.get({ query: { view: "gm" } })).status).toBe(403);
    expect((await sector.patch({ visibility: "revealed" })).status).toBe(403);
    expect((await gm.sectors({ sector: "H2" }).patch({})).status).toBe(422);
    expect((await gm.patch({ title: "Cross-origin write" }, { headers: { origin: "https://example.test" } })).status).toBe(403);

    const unauthorized = observe(server.url, original.id, "gm");
    sockets.push(unauthorized.socket);
    const refused = Promise.withResolvers<string>();
    unauthorized.socket.addEventListener("open", () => refused.resolve("opened"), { once: true });
    unauthorized.socket.addEventListener("error", () => refused.resolve("refused"), { once: true });
    expect(await refused.promise).toBe("refused");

    const livePlayer = observe(server.url, original.id, "player");
    const liveGm = observe(server.url, original.id, "gm", gmHeaders.cookie);
    sockets.push(livePlayer.socket, liveGm.socket);
    expect((await livePlayer.next()).sectors).toHaveLength(26);
    expect((await liveGm.next()).sectors).toHaveLength(63);

    const result = await gm.sectors({ sector: "H2" }).patch({
      name: "North crossing", description: "Low water", gmNotes: "A deep sluice",
    });
    expect(result.status).toBe(200);
    expect((await livePlayer.next()).sectors.find(({ id }) => id === "H2")).toBeUndefined();
    expect((await liveGm.next()).sectors.find(({ id }) => id === "H2")?.gmNotes).toBe("A deep sluice");

    expect((await gm.patch({ title: "North Survey", party: "H2" })).status).toBe(200);
    const revealed = await livePlayer.next();
    expect(revealed).toMatchObject({ title: "North Survey", party: "H2", revision: 2 });
    expect(revealed.sectors.find(({ id }) => id === "H2")).toMatchObject({
      name: "North crossing", description: "Low water", visibility: "revealed", terrain: "Marsh", rot: "High",
    });
    expect(revealed.sectors.find(({ id }) => id === "H2")).not.toHaveProperty("gmNotes");
    expect((await liveGm.next()).revision).toBe(2);

    const reconnected = observe(server.url, original.id, "player");
    sockets.push(reconnected.socket);
    expect(await reconnected.next()).toEqual(revealed);

    const edit = await gm.sectors({ sector: "H2" }).patch({ description: "Water is rising" });
    expect(edit.data?.party).toBe("H2");
    expect((await livePlayer.next()).sectors.find(({ id }) => id === "H2")).toMatchObject({
      visibility: "revealed", description: "Water is rising", terrain: "Marsh", rot: "High",
    });
    expect((await gm.patch({ title: "Northern Survey" })).data?.party).toBe("H2");
    expect(await livePlayer.next()).toMatchObject({ title: "Northern Survey", party: "H2" });

    const hide = await gm.sectors({ sector: "H2" }).patch({ visibility: "hidden" });
    expect(hide.data?.party).toBeNull();
    const hidden = await livePlayer.next();
    expect(hidden.party).toBeNull();
    expect(hidden.sectors.find(({ id }) => id === "H2")).toBeUndefined();

    for (const socket of sockets) socket.close();
    await server.app.stop(true);
    server = start(dbPath);
    const persisted = await treaty<typeof server.app>(server.url, { headers: gmHeaders })
      .api.zones({ id: original.id }).get({ query: { view: "gm" } });
    expect(persisted.data).toMatchObject({ title: "Northern Survey", party: null, revision: 5 });
    expect(persisted.data?.sectors.find(({ id }) => id === "H2")).toMatchObject({
      name: "North crossing", visibility: "hidden", gmNotes: "A deep sluice",
    });
  } finally {
    for (const socket of sockets) socket.close();
    if (server.app.server) await server.app.stop(true);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("creates independent Copenhagen, blank, and uploaded maps with fog-aware art", async () => {
  const { app, url } = start(":memory:");
  const sockets: WebSocket[] = [];
  try {
    const api = treaty<typeof app>(url).api.zones;
    const preset = await api.create.post({
      title: "Copenhagen Zone", source: "copenhagen", columns: 9, rows: 7, startingSector: "E4",
    });
    expect(preset.status).toBe(201);
    expect(preset.data).toMatchObject({ grid: { columns: 9, rows: 7 }, party: "E4", ark: "E4", source: "copenhagen" });
    expect(preset.data?.sectors.find((sector) => sector.id === "E4")?.name).toBe("Rådhuspladsen");
    expect(preset.data?.sectors.some(({ strokes }) => strokes.some(({ kind }) => kind === "water-area"))).toBe(true);
    const copenhagenPlayer = await api({ id: preset.data!.id }).get({ query: { view: "player" } });
    expect(copenhagenPlayer.data?.sectors.map(({ id }) => id)).toEqual(["E4"]);

    const blank = await api.create.post({
      title: "New Zone", source: "blank", columns: 12, rows: 14, startingSector: "L14",
    });
    expect(blank.status).toBe(201);
    expect(blank.data?.sectors).toHaveLength(168);
    expect(blank.data?.ark).toBe("L14");
    expect(blank.data?.id).not.toBe(preset.data!.id);
    const blankHeaders = { cookie: blank.response.headers.get("set-cookie")!.split(";")[0] };
    const blankGm = treaty<typeof app>(url, { headers: blankHeaders }).api.zones({ id: blank.data!.id });
    expect((await blankGm.patch({ party: "M14" })).status).toBe(422);
    expect((await blankGm.sectors({ sector: "M14" }).patch({ name: "Outside" })).status).toBe(404);
    expect((await blankGm.sectors({ sector: "B10" }).patch({ name: "New landmark" })).data?.sectors.find(
      ({ id }) => id === "B10",
    )?.name).toBe("New landmark");
    expect((await treaty<typeof app>(url, { headers: blankHeaders }).api.zones({ id: preset.data!.id })
      .get({ query: { view: "gm" } })).status).toBe(403);

    const jpeg = Buffer.from([255, 216, 255, 224, 0, 3, 0, 255, 217]);
    const imageMap = {
      title: "Hand-drawn map", source: "image", columns: 4, rows: 4, startingSector: "A1",
    } as const;
    expect((await api.create.post({ ...imageMap, tiles: ["invalid"] })).status).toBe(422);
    expect((await api.create.post({ ...imageMap, tiles: Array(16).fill("invalid") })).status).toBe(422);
    const image = await api.create.post({ ...imageMap, tiles: Array(16).fill(jpeg.toString("base64")) });
    expect(image.status).toBe(201);
    expect(image.data?.sectors[0]).toHaveProperty("hasArt", true);
    expect(image.data?.sectors[0]).not.toHaveProperty("image");
    const uploadedId = image.data!.id;
    const gmHeaders = { cookie: image.response.headers.get("set-cookie")!.split(";")[0] };
    const imageGm = treaty<typeof app>(url, { headers: gmHeaders }).api.zones({ id: uploadedId });
    const livePlayer = observe(url, uploadedId, "player");
    sockets.push(livePlayer.socket);
    expect((await livePlayer.next()).sectors.map(({ id }) => id)).toEqual(["A1"]);
    const tile = `${url}/api/zones/${uploadedId}/sectors/B1/art`;
    expect((await fetch(tile + "?view=player")).status).toBe(404);
    expect((await fetch(tile + "?view=gm")).status).toBe(403);
    expect((await fetch(tile + "?view=gm", { headers: gmHeaders })).status).toBe(200);
    expect((await imageGm.sectors({ sector: "B1" }).patch({ pinned: true })).status).toBe(200);
    expect((await livePlayer.next()).expeditionPins).toEqual(["B1"]);
    expect((await fetch(tile + "?view=player")).status).toBe(404);
    expect((await imageGm.sectors({ sector: "B1" }).patch({ visibility: "revealed" })).status).toBe(200);
    expect((await livePlayer.next()).sectors.find(({ id }) => id === "B1")).toMatchObject({ hasArt: true });
    const publicTile = await fetch(tile + "?view=player");
    expect(publicTile.headers.get("content-type")).toBe("image/jpeg");
    expect(publicTile.headers.get("cache-control")).toBe("no-store");
    expect(Buffer.from(await publicTile.arrayBuffer())).toEqual(jpeg);
    expect((await imageGm.sectors({ sector: "B1" }).patch({ visibility: "hidden" })).status).toBe(200);
    expect((await livePlayer.next()).sectors.map(({ id }) => id)).toEqual(["A1"]);
    expect((await fetch(tile + "?view=player")).status).toBe(404);
  } finally {
    for (const socket of sockets) socket.close();
    await app.stop(true);
  }
});

test("migrates an existing campaign without changing its map or discovery state", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zone-atlas-legacy-"));
  const dbPath = join(dir, "zone.sqlite");
  const database = new Database(dbPath);
  const id = "1".repeat(32);
  database.exec(`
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
    INSERT INTO campaigns VALUES ('${id}', 'owner', 'Existing campaign', 'D4', 7);
    INSERT INTO sectors VALUES ('${id}', 'D4', 'Old Ark', 'Ruins', 'None', 'explored', 'Old notes', 'Secret');
    PRAGMA user_version = 1;
  `);
  database.close();
  const { app, url } = start(dbPath);
  try {
    const atlas = await treaty<typeof app>(url).api.zones({ id }).get({ query: { view: "player" } });
    expect(atlas.data).toMatchObject({
      title: "Existing campaign", party: "D4", ark: "D4", expeditionPins: [], revision: 7, source: "northern-reach", grid: { columns: 9, rows: 7 },
    });
    expect(atlas.data?.sectors[0]).toMatchObject({ name: "Old Ark", visibility: "explored", description: "Old notes" });
    expect(atlas.data?.sectors[0].strokes.length).toBeGreaterThan(0);
    expect(atlas.data?.sectors[0]).not.toHaveProperty("gmNotes");
  } finally {
    await app.stop(true);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("relocates the Ark and syncs independent expedition pins through fog", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zone-atlas-markers-"));
  const dbPath = join(dir, "zone.sqlite");
  let server = start(dbPath);
  let socket: WebSocket | undefined;
  try {
    const api = treaty<typeof server.app>(server.url).api.zones;
    const created = await api.post();
    const id = created.data!.id;
    const headers = { cookie: created.response.headers.get("set-cookie")!.split(";")[0] };
    const gm = treaty<typeof server.app>(server.url, { headers }).api.zones({ id });
    const player = api({ id });
    const live = observe(server.url, id, "player");
    socket = live.socket;
    expect(await live.next()).toMatchObject({ ark: "D4", party: "D4", expeditionPins: [] });

    expect((await player.patch({ ark: "H2" })).status).toBe(403);
    expect((await player.sectors({ sector: "H2" }).patch({ pinned: true })).status).toBe(403);
    expect((await gm.patch({ ark: "J1" })).status).toBe(422);
    expect((await gm.patch({ ark: "H2" })).status).toBe(200);
    const relocated = await live.next();
    expect(relocated).toMatchObject({ ark: "H2", party: "D4" });
    expect(relocated.sectors.find((sector) => sector.id === "H2")).toBeUndefined();

    expect((await gm.sectors({ sector: "H2" }).patch({ pinned: true })).status).toBe(200);
    expect(await live.next()).toMatchObject({ ark: "H2", expeditionPins: ["H2"] });
    expect((await gm.sectors({ sector: "B2" }).patch({ pinned: true })).status).toBe(200);
    expect((await live.next()).expeditionPins.sort()).toEqual(["B2", "H2"]);
    expect((await gm.patch({ party: "H2" })).status).toBe(200);
    expect(await live.next()).toMatchObject({ ark: "H2", party: "H2" });

    expect((await gm.sectors({ sector: "H2" }).patch({ visibility: "hidden" })).status).toBe(200);
    const hidden = await live.next();
    expect(hidden).toMatchObject({ ark: "H2", party: null });
    expect(hidden.expeditionPins.sort()).toEqual(["B2", "H2"]);
    expect(hidden.sectors.find((sector) => sector.id === "H2")).toBeUndefined();

    expect((await gm.sectors({ sector: "H2" }).patch({ pinned: false })).status).toBe(200);
    expect(await live.next()).toMatchObject({ ark: "H2", expeditionPins: ["B2"] });

    socket.close();
    await server.app.stop(true);
    server = start(dbPath);
    const persisted = await treaty<typeof server.app>(server.url).api.zones({ id }).get({ query: { view: "player" } });
    expect(persisted.data).toMatchObject({ ark: "H2", party: null, expeditionPins: ["B2"] });
  } finally {
    socket?.close();
    if (server.app.server) await server.app.stop(true);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("uses every sector of a 40 × 40 uploaded Zone", async () => {
  const { app, url } = start(":memory:");
  try {
    const api = treaty<typeof app>(url).api.zones;
    const jpeg = Buffer.from([255, 216, 255, 224, 0, 3, 0, 255, 217]);
    const created = await api.create.post({
      title: "Greater Zone", source: "image", columns: 40, rows: 40, startingSector: "AN40",
      tiles: Array(1600).fill(jpeg.toString("base64")),
    });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({ ark: "AN40", party: "AN40", grid: { columns: 40, rows: 40 } });
    expect(created.data?.sectors).toHaveLength(1600);
    expect(new Set(created.data?.sectors.map(({ id }) => id)).size).toBe(1600);
    const id = created.data!.id;
    const headers = { cookie: created.response.headers.get("set-cookie")!.split(";")[0] };
    const gm = treaty<typeof app>(url, { headers }).api.zones({ id });

    expect((await gm.sectors({ sector: "AA19" }).patch({ name: "Outer harbour", pinned: true })).status).toBe(200);
    const player = await api({ id }).get({ query: { view: "player" } });
    expect(player.data?.expeditionPins).toEqual(["AA19"]);
    expect(player.data?.sectors.map(({ id }) => id)).toEqual(["AN40"]);
    const edgeArt = await fetch(`${url}/api/zones/${id}/sectors/AN40/art?view=player`);
    expect(edgeArt.status).toBe(200);
    expect(Buffer.from(await edgeArt.arrayBuffer())).toEqual(jpeg);
    expect((await fetch(`${url}/api/zones/${id}/sectors/AA19/art?view=player`)).status).toBe(404);

    expect((await api.create.post({
      title: "Outside supported limits", source: "blank", columns: 41, rows: 40, startingSector: null,
    })).status).toBe(422);
  } finally {
    await app.stop(true);
  }
});
