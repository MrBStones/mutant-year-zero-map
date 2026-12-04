import { DEFAULT_ARK, DEFAULT_GRID, sectorCoordinates, sectorIds, type MapStroke, type Sector, type Terrain } from "./model";

export const copenhagenGrid = DEFAULT_GRID;
export const copenhagenStart = DEFAULT_ARK.copenhagen;

type Point = [number, number];
type Shape = { kind: MapStroke["kind"]; points: Point[]; area?: boolean };

const geography: Shape[] = [
  // These original outlines simplify the coast, parks and harbour for sector play.
  { kind: "park-area", area: true, points: [[355,72],[425,75],[446,119],[419,166],[371,169],[341,137]] },
  { kind: "park-area", area: true, points: [[244,219],[275,203],[298,214],[286,246],[251,259],[230,243]] },
  { kind: "park-area", area: true, points: [[117,360],[167,344],[212,367],[207,425],[166,439],[119,412]] },
  { kind: "park-area", area: true, points: [[557,518],[634,526],[669,602],[648,676],[588,713],[483,710],[480,662],[507,601]] },
  { kind: "park-area", area: true, points: [[718,460],[748,473],[762,511],[749,566],[723,606],[706,581],[727,530]] },
  { kind: "water-area", area: true, points: [[574,-10],[908,-10],[908,710],[740,710],[748,669],[778,620],[783,571],[802,548],[807,511],[777,489],[781,460],[766,435],[739,422],[736,399],[749,369],[722,353],[715,330],[736,312],[720,272],[687,273],[659,291],[629,279],[601,282],[593,311],[573,347],[548,382],[529,416],[505,452],[495,490],[481,524],[457,552],[444,578],[459,624],[451,659],[433,697],[428,710],[377,710],[401,673],[419,641],[414,605],[398,582],[410,548],[437,520],[449,498],[459,464],[477,431],[486,414],[512,382],[533,344],[545,318],[559,276],[554,253],[560,224],[570,194],[580,182],[573,169],[587,151],[575,138],[586,119],[574,107],[582,87],[567,71],[574,51],[564,35]] },
  { kind: "water-area", area: true, points: [[280,382],[296,359],[306,332],[325,302],[343,273],[362,232],[371,187],[383,184],[390,198],[380,241],[355,290],[334,321],[321,350],[307,385],[292,399]] },
  { kind: "water-area", area: true, points: [[514,227],[525,218],[540,225],[549,241],[543,255],[527,259],[509,250],[502,238]] },
  { kind: "park-area", area: true, points: [[520,232],[529,227],[541,236],[539,250],[525,253],[514,245]] },
  { kind: "water-area", area: true, points: [[559,371],[605,351],[619,365],[603,385],[580,405],[559,427],[547,424],[561,401],[580,382]] },
  { kind: "water-area", area: true, points: [[626,327],[659,306],[681,311],[675,321],[649,329],[643,353],[629,351]] },
  { kind: "water-area", area: true, points: [[583,103],[655,93],[665,106],[595,116]] },
  { kind: "road", points: [[-14,324],[94,311],[177,299],[256,301],[339,312],[386,328],[426,341],[481,363],[509,368],[543,391],[580,412],[630,440],[666,480],[689,526],[733,594],[761,712]] },
  { kind: "road", points: [[23,551],[125,514],[205,478],[292,455],[350,443],[407,413],[442,376],[456,334],[473,290],[490,258],[516,229],[537,183],[557,142],[566,102],[563,42],[552,-12]] },
  { kind: "road", points: [[123,-15],[169,61],[224,143],[268,207],[303,249],[352,273],[408,288],[454,298],[485,307],[532,333],[553,353],[589,367],[630,354],[671,348],[699,321]] },
  { kind: "road", points: [[342,-15],[347,62],[332,132],[311,180],[287,230],[264,287],[256,348],[231,403],[200,462],[173,538],[157,619],[131,714]] },
  { kind: "road", points: [[118,710],[172,640],[253,574],[316,536],[373,510],[430,476],[479,440],[513,463],[563,505],[606,543],[630,596],[647,657],[671,716]] },
  { kind: "trail", points: [[29,152],[113,176],[195,201],[266,223],[317,223],[373,215],[435,211],[472,194],[536,178]] },
  { kind: "trail", points: [[24,445],[112,424],[185,408],[238,391],[298,382],[358,386],[419,382],[466,391],[508,405]] },
  { kind: "trail", points: [[428,703],[484,656],[530,633],[584,615],[636,601],[693,593],[733,576],[772,552]] },
  { kind: "trail", points: [[604,410],[632,382],[661,378],[691,386],[718,404],[730,446],[740,479],[742,524]] },
];

const places: Record<string, [string, Terrain]> = {
  A1: ["Utterslev Mose", "Marsh"], B1: ["Bispebjerg", "Ruins"], D1: ["Ryparken", "Open ground"],
  E1: ["Svanemøllen", "Ruins"], F1: ["Nordhavn", "Ruins"], H1: ["Øresund", "Water"],
  A2: ["Bellahøj", "Ruins"], B2: ["Nørrebro Station", "Ruins"], C2: ["Superkilen", "Ruins"],
  D2: ["Fælledparken", "Forest"], E2: ["Østerbro", "Ruins"], F2: ["Langelinie", "Ruins"],
  G2: ["Yderhavnen", "Water"], H2: ["Trekroner", "Water"],
  B3: ["Godthåbsvej", "Ruins"], C3: ["Assistens", "Forest"], D3: ["Søerne", "Ruins"],
  E3: ["Botanisk Have", "Forest"], F3: ["Kastellet", "Forest"], G3: ["Refshaleøen", "Ruins"],
  A4: ["Vanløse", "Ruins"], B4: ["Frederiksberg Have", "Forest"], C4: ["Frederiksberg", "Ruins"],
  D4: ["Vesterport", "Ruins"], E4: ["Rådhuspladsen", "Ruins"], F4: ["Nyhavn", "Ruins"],
  G4: ["Holmen", "Ruins"], H4: ["Prøvestenen", "Ruins"],
  B5: ["Søndermarken", "Forest"], C5: ["Carlsberg Byen", "Ruins"], D5: ["Vesterbro", "Ruins"],
  E5: ["Kalvebod Brygge", "Ruins"], F5: ["Christianshavn", "Ruins"], G5: ["Kløvermarken", "Open ground"],
  H5: ["Amager Strand", "Open ground"], A6: ["Valby", "Ruins"], C6: ["Sydhavn", "Ruins"],
  D6: ["Teglholmen", "Ruins"], E6: ["Havneløbet", "Water"], F6: ["Islands Brygge", "Ruins"],
  G6: ["Sundby", "Ruins"], B7: ["Valbyparken", "Forest"], E7: ["Sluseholmen", "Ruins"],
  F7: ["Amager Fælled", "Marsh"], G7: ["Ørestad", "Ruins"], H7: ["Kastrup", "Ruins"],
};

function clipPolygon(points: Point[], x: number, y: number) {
  const clip = (polygon: Point[], axis: 0 | 1, edge: number, sign: number) =>
    polygon.flatMap((point, index) => {
      const last = polygon[(index + polygon.length - 1) % polygon.length];
      const inside = (point[axis] - edge) * sign >= 0;
      const wasInside = (last[axis] - edge) * sign >= 0;
      if (inside === wasInside) return inside ? [point] : [];
      const ratio = (edge - last[axis]) / (point[axis] - last[axis]);
      const crossing: Point = [last[0] + ratio * (point[0] - last[0]), last[1] + ratio * (point[1] - last[1])];
      return inside ? [crossing, point] : [crossing];
    });
  // The overlap keeps outline strokes from creating seams at tile edges.
  return clip(clip(clip(clip(points, 0, x - 3, 1), 0, x + 103, -1), 1, y - 3, 1), 1, y + 103, -1);
}

function pathsFor(id: string): MapStroke[] {
  const { column, row } = sectorCoordinates(id)!;
  const x = column * 100;
  const y = row * 100;
  const local = (point: Point) => `${(point[0] - x).toFixed(1)} ${(point[1] - y).toFixed(1)}`;
  return geography.flatMap(({ kind, points, area }) => {
    if (area) {
      const polygon = clipPolygon(points, x, y);
      return polygon.length ? [{ kind, path: "M" + polygon.map(local).join("L") + "Z" }] : [];
    }
    const path = points.slice(1).flatMap((point, index) => {
      const previous = points[index];
      const clipped = clipPolygon([previous, point], x, y);
      const ends = [...new Map(clipped.map((p) => [local(p), p])).values()];
      return ends.length > 1 ? ["M" + ends.map(local).join("L")] : [];
    }).join("");
    return path ? [{ kind, path }] : [];
  });
}

export const copenhagenSectors: Sector[] = sectorIds(copenhagenGrid).map((id) => {
  const [name, terrain] = places[id] ?? ["", sectorCoordinates(id)!.column >= 7 ? "Water" : "Ruins"];
  return { id, name, terrain, rot: terrain === "Water" ? "High" : "Low", visibility: "hidden", description: "", strokes: pathsFor(id) };
});
