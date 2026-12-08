# Zone Atlas

A live, unofficial campaign map for Mutant: Year Zero. Zone Atlas ships with an original 9 × 7 starting map, The Northern Reach.

## Run locally

Install Bun 1.3.10 or newer, then run:

```sh
bun install --frozen-lockfile
bun run dev
```

Open [the development app](http://localhost:5173). Vite serves the UI on port 5173 and the Bun server handles WebSockets on port 3000 by default. The first visit creates a campaign and opens its GM workspace. The same browser profile returns to it on later visits. The GM bookmark locates the campaign, and a browser cookie grants editing access. Keep that browser profile for the campaign.

Select a sector to edit its name, terrain, Rot level, field notes, or private GM notes. Reveal, hide, or mark sectors explored, and move the party marker as needed. Moving the party to an uncharted sector reveals it. Hiding the occupied sector removes the marker. Use **Fog overlay** to inspect the full map in the GM workspace. Use **Share map** to copy the player link. Changes arrive without refreshing the page.

Players can select any sector and use **Ping** in the map toolbar to highlight it for the GM and other players who are connected. Pings show through fog and clear after 12 seconds. Click the **Player ping** notice to jump to that sector.

The Ark is a permanent marker independent of the party. Select a sector and use **Set Ark here** to relocate it, or select **Ark** on the map toolbar to find it. Use **Pin sector** and **Unpin sector** to mark expedition destinations. Both markers appear for players through fog, while the sector’s terrain, artwork, and notes stay hidden until revealed.

Scroll or pinch over the map to zoom toward the pointer. Touchscreens zoom around the pinch. Drag to explore or select **Fit map** to see the full grid.

The campaign name appears in the top bar. The GM can rename it using the pencil beside it. In portrait phone layouts the map opens closer to the selected sector.

## Create a campaign map

Open **New map** in the GM workspace. Choose the Copenhagen preset, draw on a blank grid by editing sectors after creation, or upload a PNG, JPEG, or WebP up to 15 MB. Copenhagen uses an original 9 × 7 city schematic with selected landmarks. Blank and uploaded maps default to 30 × 19 sectors and support 4 to 40 rows and columns. Columns continue from Z to AA. Uploaded images are center-cropped to fit the selected grid.

The rules use sectors roughly one mile across and suggest a Zone at least 20 miles wide. The 30 × 19 default matches the labelled grids of the published examples and covers about 48 × 31 km at that scale. [The Big Smoke map](https://freeleaguepublishing.com/wp-content/uploads/2023/08/The_Big_Smoke.pdf) · [The Dead Apple map](https://freeleaguepublishing.com/wp-content/uploads/2023/08/The_Dead_Apple.pdf)

Click the preview or use **Starting sector** to place the party. That sector begins revealed and is the initial Ark location. Without a starting sector, the Ark defaults to Rådhuspladsen (E4) on Copenhagen maps or A1 on blank and uploaded maps. Other sectors start under fog. Each map creates a separate campaign with its own player link. Open recent campaigns from the creation screen in the browser profile that created them.

```sh
bun run check
bun test
bun run build
bun run start
```

The production build and API run together on [port 3000](http://localhost:3000). SQLite defaults to `data/zone.sqlite`. You can set `DATABASE_PATH`, `HOST`, and `PORT`. When serving behind an HTTPS reverse proxy, set `APP_ORIGIN` to the public origin, such as `https://atlas.example.org`.

## Deploy on a VPS

Install Docker with Compose on the VPS. Point your domain to the VPS and allow inbound TCP traffic on ports 80 and 443. Copy the project to the VPS, then run from the project directory:

```sh
printf 'DOMAIN=atlas.example.org\n' > .env
docker compose up -d --build
docker compose logs --tail=50 caddy
```

Replace `atlas.example.org` with your domain. Caddy provisions HTTPS and proxies WebSocket upgrades. Open the HTTPS domain to create the GM campaign, then send players the link from **Share map**. The `atlas-data` volume keeps the SQLite database across restarts and image upgrades. Back it up before removing volumes or migrating hosts. Run a single app container because live subscriptions are kept in its process.

## Implementation

Solid 2.0, Vite, Tailwind CSS, and SVG run the interface. Elysia on Bun serves the app and WebSockets. Eden Treaty connects the client to the API. Drizzle stores campaign state in SQLite. The server returns separate GM and player snapshots and excludes hidden sectors and private notes from player responses.
