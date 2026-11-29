export const COLUMNS = "ABCDEFGHI".split("");
export const ROWS = 7;

export const TERRAINS = ["Ruins", "Forest", "Marsh", "Water", "Open ground", "Wasteland"] as const;
export const ROT_LEVELS = ["None", "Low", "Moderate", "High"] as const;
export const VISIBILITIES = ["hidden", "revealed", "explored"] as const;

export type Terrain = (typeof TERRAINS)[number];
export type Rot = (typeof ROT_LEVELS)[number];
export type Visibility = (typeof VISIBILITIES)[number];
export type View = "gm" | "player";
export type MapStroke = { kind: "river" | "stream" | "road" | "trail" | "ridge"; path: string };

export type Sector = {
  id: string;
  name: string;
  terrain: Terrain;
  rot: Rot;
  visibility: Visibility;
  description: string;
  strokes: MapStroke[];
  gmNotes?: string;
};

export type Atlas = {
  id: string;
  title: string;
  party: string | null;
  revision: number;
  sectors: Sector[];
};

export type SectorUpdate = Partial<
  Pick<Sector, "name" | "terrain" | "rot" | "visibility" | "description" | "gmNotes">
>;

export const SECTOR_IDS = Array.from({ length: ROWS }, (_, row) =>
  COLUMNS.map((column) => column + (row + 1)),
).flat();
