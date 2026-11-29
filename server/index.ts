import { resolve } from "node:path";
import { createApp } from "./app";

const origin = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).origin : undefined;
const app = createApp({
  dbPath: process.env.DATABASE_PATH ?? "data/zone.sqlite",
  assets: resolve("dist"),
  origin,
  dev: process.argv.includes("--dev"),
});

app.listen({ hostname: process.env.HOST ?? "0.0.0.0", port: Number(process.env.PORT ?? 3000) });
console.log(`Zone Atlas API listening at http://${app.server?.hostname}:${app.server?.port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await app.stop(true);
    process.exit(0);
  });
}
