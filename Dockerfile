FROM oven/bun:1.3.10 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run check && bun run build

FROM oven/bun:1.3.10 AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATABASE_PATH=/app/data/zone.sqlite
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production \
    && mkdir -p /app/data \
    && chown bun:bun /app/data
COPY --from=build /app/dist ./dist
COPY server ./server
COPY src/model.ts src/copenhagen.ts ./src/
USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD ["bun", "-e", "if (!(await fetch('http://127.0.0.1:3000/api/health')).ok) process.exit(1)"]
CMD ["bun", "run", "start"]
