import solid from "@solidjs/vite-plugin";
import tailwind from "@tailwindcss/vite";
import { defineConfig } from "vite";

const apiPort = process.env.PORT ?? 3000;

export default defineConfig({
  plugins: [solid(), tailwind()],
  define: { __ATLAS_API_PORT__: JSON.stringify(String(apiPort)) },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: `http://127.0.0.1:${apiPort}` },
    },
  },
});
