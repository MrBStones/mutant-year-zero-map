import { DEFAULT_GRID, sectorCoordinates, sectorIds, type MapStroke, type Rot, type Terrain, type Visibility } from "../src/model";

const ground: Record<string, Terrain> = {
  R: "Ruins", F: "Forest", M: "Marsh", W: "Water", O: "Open ground", X: "Wasteland",
};
const terrainRows = [
  "FFFXOMWWM",
  "FFFROOWMM",
  "FFORRWMMF",
  "FORRRWROF",
  "XORWRRROF",
  "XOOWRROFX",
  "XXWWOFFFF",
];

const locations: Record<string, [string, Rot, string, string?]> = {
  B2: ["The Listening Pines", "Low", "Tall pines crowd an old service track. The wind carries sound a long way here."],
  D2: ["Watchman's Rise", "None", "From the ridge you can see the old road north, where it disappears into the trees."],
  C3: ["Rustwood", "Low", "Saplings and evergreen scrub have taken root in an abandoned rail yard."],
  D3: ["Relay Station", "Moderate", "A fallen aerial points east across the low ground. Its concrete base still stands."],
  E3: ["Broken Overpass", "Low", "The old highway ends at a broken span above the river. The eastern ramp is still intact."],
  F3: ["The Floodworks", "High", "Rusting floodgates divide the channel. The upstream walkway has collapsed."],
  G3: ["Reed Flats", "Moderate", "A broad reed bed hides shallow pools and the remains of a raised footpath."],
  C4: ["Ash Market", "Moderate", "Wind moves through rows of stripped stalls. The southern entrance has caved in."],
  D4: ["The Ark", "None", "The people's stronghold overlooks the old avenue. Its watch fires are visible after dark."],
  E4: ["The Sunken Depot", "Moderate", "Freight containers and rusted machinery crowd a flooded rail depot. The east track still rises above the water.", "A maintenance hatch leads beneath the loading platform. The scavengers return after dusk."],
  F4: ["The Blackwater", "High", "A slow, dark channel runs between broken embankments. Its depth is hard to judge."],
  G4: ["Old Pump House", "Moderate", "A brick pump house stands above the mud on a low rise. Its western wall has split."],
  H4: ["The Dry Causeway", "Low", "A raised service road makes for dry footing between the lowlands and the tree line."],
  C5: ["The Scrapyard", "Moderate", "Heaps of scrap frame a narrow path marked by strips of cloth on rebar."],
  D5: ["Silt Crossing", "High", "Concrete pilings jut from the water. When the channel runs low, the western bank is easy to reach."],
  E5: ["Glass District", "Moderate", "Empty tower shells rise above streets covered in old window glass."],
  F5: ["Southbank", "Low", "A row of warehouse loading docks offers cover along the old waterfront."],
  G5: ["Signal Hill", "None", "A lattice tower crowns the hill. The ground around it is clear enough to pitch camp."],
  D6: ["The Spillway", "High", "Water sheets over a cracked concrete lip and drains into flooded pasture."],
  E6: ["Cinder Row", "Moderate", "Low brick buildings line an old road out of town. Most of their roofs are gone."],
  F6: ["Old Quarry", "Low", "A sunken access road curves into the quarry. The ledges above it are exposed."],
  G6: ["Briarwood", "Low", "Dense brush has swallowed the footpaths. Scratched trail markers survive on a few trees."],
  H2: ["Silt Gardens", "High", "Pools of stagnant water divide the raised beds of a long-abandoned nursery."],
  B5: ["The Burn Scar", "High", "Black trunks follow a hillside toward the remains of a firebreak."],
  H5: ["The Orchard", "Low", "Gnarled trees flower around a stone farmhouse. An old well sits near the road."],
};
const explored = new Set(["C3", "D3", "C4", "D4", "C5", "E5"]);
const revealed = new Set(["C2", "D2", "E2", "B3", "E3", "F3", "G3", "B4", "E4", "F4", "G4", "H4", "D5", "F5", "G5", "H5", "D6", "E6", "F6", "G6"]);

type Point = [number, number];
const lines: { kind: MapStroke["kind"]; points: Point[] }[] = [
  { kind: "river", points: [[721,-35],[704,18],[690,62],[659,94],[640,124],[616,159],[611,190],[575,223],[555,259],[566,290],[555,318],[521,343],[502,371],[475,389],[456,416],[428,449],[410,470],[380,487],[360,513],[352,552],[365,585],[350,621],[316,647],[280,682],[268,731]] },
  { kind: "stream", points: [[926,109],[858,134],[806,170],[784,210],[740,233],[697,226],[655,241],[606,248],[562,270]] },
  { kind: "stream", points: [[186,735],[213,675],[247,651],[276,626],[310,615],[351,587]] },
  { kind: "road", points: [[-18,540],[66,505],[117,476],[182,417],[223,386],[275,367],[333,351],[390,330],[432,307],[485,282],[552,258],[622,248],[673,227],[736,196],[814,169],[920,158]] },
  { kind: "road", points: [[346,-15],[343,55],[365,114],[376,176],[388,221],[398,275],[390,330],[373,399],[386,445],[418,489],[452,535],[470,593],[490,650],[524,719]] },
  { kind: "road", points: [[280,364],[314,406],[349,444],[397,466],[447,474],[497,468],[543,445],[590,417],[636,394],[681,399],[741,432],[788,464],[841,501],[916,516]] },
  { kind: "trail", points: [[68,4],[104,71],[134,137],[152,200],[181,231],[237,246],[281,267],[319,301],[333,351]] },
  { kind: "trail", points: [[403,144],[447,159],[491,180],[537,201],[575,223],[594,270],[601,317],[622,356],[636,394],[629,455],[603,510],[586,568],[570,617],[558,700]] },
  { kind: "trail", points: [[267,144],[268,207],[280,258],[263,316],[275,367],[265,420],[263,486],[237,537],[202,586],[185,649],[180,721]] },
  { kind: "trail", points: [[448,474],[492,512],[528,545],[586,568],[644,580],[715,613],[758,648],[782,722]] },
  { kind: "ridge", points: [[-30,191],[58,163],[116,152],[196,118],[237,83],[267,68],[308,57],[359,31],[434,24]] },
  { kind: "ridge", points: [[632,720],[674,660],[701,612],[728,570],[783,548],[844,531],[926,539]] },
];

function clipSegment(a: Point, b: Point, x: number, y: number, bleed: number) {
  let from = 0;
  let to = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const [p, q] of [
    [-dx, a[0] - x + bleed], [dx, x + 100 + bleed - a[0]],
    [-dy, a[1] - y + bleed], [dy, y + 100 + bleed - a[1]],
  ]) {
    if (p === 0 && q < 0) return null;
    if (p < 0) from = Math.max(from, q / p);
    if (p > 0) to = Math.min(to, q / p);
    if (from >= to) return null;
  }
  return [a[0] + from * dx - x, a[1] + from * dy - y, a[0] + to * dx - x, a[1] + to * dy - y];
}

export function strokesFor(id: string): MapStroke[] {
  const { column, row } = sectorCoordinates(id)!;
  const x = column * 100;
  const y = row * 100;
  return lines.flatMap(({ kind, points }) => {
    // Only retain the small overlap required to draw a continuous stroke at the sector edge.
    const bleed = kind === "river" ? 17 : kind === "stream" ? 9 : 4;
    const path = points.slice(1).flatMap((point, index) => {
      const segment = clipSegment(points[index], point, x, y, bleed);
      if (!segment) return [];
      const [ax, ay, bx, by] = segment.map((coordinate) => coordinate.toFixed(1));
      return [`M${ax} ${ay}L${bx} ${by}`];
    }).join("");
    return path ? [{ kind, path }] : [];
  });
}

export const startingSectors = sectorIds(DEFAULT_GRID).map((id) => {
  const { column, row } = sectorCoordinates(id)!;
  const terrain = ground[terrainRows[row][column]];
  const [name, rot, description, gmNotes = ""] = locations[id] ?? ["", terrain === "Water" ? "High" : "Low", ""];
  const visibility: Visibility = explored.has(id) ? "explored" : revealed.has(id) ? "revealed" : "hidden";
  return { id, name, terrain, rot, description, gmNotes, visibility };
});
