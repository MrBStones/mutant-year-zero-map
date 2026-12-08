export const MIN_GRID_SIZE = 4;
export const MAX_GRID_SIZE = 40;
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
export const COLUMNS = [...alphabet, ...alphabet.map((letter) => `A${letter}`)].slice(0, MAX_GRID_SIZE);
export const SECTOR_ID_PATTERN = `^(${COLUMNS.join("|")})(${Array.from({ length: MAX_GRID_SIZE }, (_, index) => index + 1).join("|")})$`;
const sectorIdPattern = new RegExp(SECTOR_ID_PATTERN);
export const DEFAULT_GRID = { columns: 9, rows: 7 } as const;
export const DEFAULT_CUSTOM_GRID = { columns: 30, rows: 19 } as const;

export type Grid = { columns: number; rows: number };

export function sectorIds(grid: Grid) {
  return Array.from({ length: grid.rows }, (_, row) =>
    COLUMNS.slice(0, grid.columns).map((column) => column + (row + 1)),
  ).flat();
}

export function sectorCoordinates(id: string) {
  const match = sectorIdPattern.exec(id);
  if (match?.[0] === id) return { column: COLUMNS.indexOf(match[1]), row: Number(match[2]) - 1 };
}

export function containsSector(grid: Grid, id: string) {
  const sector = sectorCoordinates(id);
  return !!sector && sector.column < grid.columns && sector.row < grid.rows;
}

export const TERRAINS = ["Ruins", "Forest", "Marsh", "Water", "Open ground", "Wasteland"] as const;
export const ROT_LEVELS = ["None", "Low", "Moderate", "High"] as const;
export const VISIBILITIES = ["hidden", "revealed", "explored"] as const;
export const MAP_SOURCES = ["copenhagen", "image", "blank"] as const;
export const MAX_TILE_LENGTH = 90_000;
export const MAX_MAP_LENGTH = 6_000_000;

export type Terrain = (typeof TERRAINS)[number];
export type Rot = (typeof ROT_LEVELS)[number];
export type Visibility = (typeof VISIBILITIES)[number];
export type MapSource = (typeof MAP_SOURCES)[number];
export type CampaignSource = MapSource | "northern-reach";
export const DEFAULT_ARK = { "northern-reach": "D4", copenhagen: "E4", image: "A1", blank: "A1" } satisfies Record<CampaignSource, string>;
export type View = "gm" | "player";
export const PING_DURATION_MS = 12_000;
export const PING_COOLDOWN_MS = 750;
export type SectorPing = { type: "ping"; sender: string; sector: string };
export type MapStroke = { kind: "river" | "stream" | "road" | "trail" | "ridge" | "water-area" | "park-area"; path: string };

export type Sector = {
  id: string;
  name: string;
  terrain: Terrain;
  rot: Rot;
  visibility: Visibility;
  description: string;
  strokes: MapStroke[];
  gmNotes?: string;
  hasArt?: boolean;
};

export type Atlas = {
  id: string;
  title: string;
  party: string | null;
  ark: string;
  expeditionPins: string[];
  revision: number;
  grid: Grid;
  source: CampaignSource;
  sectors: Sector[];
};

export type LiveMessage = Atlas | SectorPing;

export type SectorUpdate = Partial<
  Pick<Sector, "name" | "terrain" | "rot" | "visibility" | "description" | "gmNotes"> & { pinned: boolean }
>;
