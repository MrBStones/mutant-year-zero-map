import { treaty } from "@elysia/eden";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app";
import type { Atlas } from "../src/model";

function start(dbPath: string) {
  const app = createApp({ dbPath }).listen({ hostname: "127.0.0.1", port: 0 });
  return { app, url: `http://127.0.0.1:${app.server!.port}` };
}

const BunWebSocket = WebSocket as typeof WebSocket & { new (url: string, options: Bun.WebSocketOptions): WebSocket };

function observe(url: string, id: string, view: "gm" | "player", cookie?: string) {
  const socket = new BunWebSocket(`${url.replace("http:", "ws:")}/api/zones/${id}/live?view=${view}`, {
    headers: cookie ? { cookie } : {},
  });
  const queue: Atlas[] = [];
  const waiting: ((value: Atlas) => void)[] = [];
  socket.addEventListener("message", (event) => {
    const atlas = JSON.parse(String(event.data)) as Atlas;
    const next = waiting.shift();
    if (next) next(atlas);
    else queue.push(atlas);
  });
  return {
    socket,
    next: () => {
      if (queue.length) return Promise.resolve(queue.shift()!);
      return new Promise<Atlas>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${view} snapshot`)), 1500);
        waiting.push((value) => {
          clearTimeout(timeout);
          resolve(value);
        });
      });
    },
  };
}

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
