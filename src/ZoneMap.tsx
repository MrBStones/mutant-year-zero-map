import { createMemo, createSignal, For, Show } from "solid-js";
import { Icon } from "./Icon";
import { COLUMNS, ROWS, SECTOR_IDS, type Atlas, type Sector, type Terrain, type View } from "./model";

const WIDTH = 952;
const HEIGHT = 746;
const LEFT = 28;
const TOP = 24;
const BASE_CAMERA = { x: 0, y: 0, z: 1 };
const colors: Record<Terrain, [string, string, string]> = {
  "Ruins": ["#867956", "#665f44", "#aaa077"],
  "Forest": ["#666b48", "#383f2e", "#96956b"],
  "Marsh": ["#727459", "#485949", "#a4a381"],
  "Water": ["#69705a", "#4b6157", "#a7aa87"],
  "Open ground": ["#8a805b", "#625c41", "#a49a6f"],
  "Wasteland": ["#7d7050", "#524b38", "#a1946a"],
};

function position(id: string) {
  return { x: COLUMNS.indexOf(id[0]) * 100, y: (Number(id[1]) - 1) * 100 };
}

function makeTexture(seed: number) {
  let value = seed;
  const random = () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
  return Array.from({ length: 100 }, () => ({
    x: random() * 100, y: random() * 100, w: 1 + random() * 7, h: 1 + random() * 5,
    angle: random() * 60 - 30, opacity: .12 + random() * .4,
  }));
}
const textures = new Map(SECTOR_IDS.map((id, index) => [id, makeTexture(index * 7919 + 140)]));
const contours = Array.from({ length: 10 }, (_, index) => index);
const waves = Array.from({ length: 16 }, (_, index) => index);

function SectorArt(props: { sector: Sector }) {
  const palette = () => colors[props.sector.terrain];
  const texture = () => textures.get(props.sector.id)!;
  const waveMarks = createMemo(() => waves.map((index) => texture()[index * 3]));
  const forest = () => props.sector.terrain === "Forest";
  const ruins = () => props.sector.terrain === "Ruins";
  const wet = () => props.sector.terrain === "Water" || props.sector.terrain === "Marsh";
  return (
    <g pointer-events="none">
      <rect width="100" height="100" fill={palette()[0]} />
      <rect width="100" height="100" fill="url(#terrain-light)" opacity=".5" />
      <For each={contours}>{(i) => (
        <path d={`M${-28 + 8 * i} 115 C${14 + i * 6} ${76 - i * 4}, ${16 + i * 8} ${31 - i}, ${114 + i * 7} ${24 - i * 6}`}
          fill="none" stroke={i % 3 ? palette()[1] : palette()[2]} opacity={i % 3 ? ".35" : ".42"} stroke-width={i % 3 ? ".6" : "1.1"} />
      )}</For>
      <For each={texture()}>{(mark, index) => (
        <Show when={forest()} fallback={
          <Show when={ruins() && index() < 43} fallback={
            <path d={`M${mark.x} ${mark.y}l${mark.w * .64} ${mark.h * -.26}`} fill="none"
              stroke={index() % 3 ? palette()[1] : palette()[2]} stroke-width={wet() ? ".9" : ".7"} opacity={mark.opacity} />
          }>
            <rect x={mark.x} y={mark.y} width={mark.w} height={mark.h} rx=".35"
              transform={`rotate(${mark.angle > 0 ? 17 : -16} ${mark.x} ${mark.y})`}
              fill={palette()[1]} stroke={palette()[2]} stroke-width=".42" opacity={mark.opacity + .12} />
          </Show>
        }>
          <path d={`M${mark.x} ${mark.y - mark.h}l${mark.w / 2} ${mark.h * 1.3}h${-mark.w}Z`}
            fill={palette()[1]} opacity={mark.opacity + .14} />
        </Show>
      )}</For>
      <Show when={wet()}>
        <For each={waveMarks()}>{(mark) => (
          <path d={`M${mark.x} ${mark.y}q4 -1.8 8 0t8 0`} stroke={palette()[2]}
            fill="none" opacity=".42" stroke-width=".7" />
        )}</For>
      </Show>
      <For each={props.sector.strokes} keyed={false}>{(stroke) => (
        <g fill="none" stroke-linecap="round" stroke-linejoin="round">
          <Show when={stroke().kind === "river" || stroke().kind === "stream"}>
            <path d={stroke().path} stroke="#344842" stroke-width={stroke().kind === "river" ? 31 : 13} opacity=".72" />
            <path d={stroke().path} stroke="#7f8d72" stroke-width={stroke().kind === "river" ? 27 : 10} />
            <path d={stroke().path} stroke="#526b63" stroke-width={stroke().kind === "river" ? 23 : 7} />
            <path d={stroke().path} stroke="#94a08a" stroke-width=".85" opacity=".46" stroke-dasharray="15 5 3 7" />
          </Show>
          <Show when={stroke().kind === "road"}>
            <path d={stroke().path} stroke="#514633" stroke-width="5.6" opacity=".92" />
            <path d={stroke().path} stroke="#c3a773" stroke-width="2.9" />
            <path d={stroke().path} stroke="#e0c68b" stroke-width=".68" opacity=".72" />
          </Show>
          <Show when={stroke().kind === "trail" || stroke().kind === "ridge"}>
            <path d={stroke().path} stroke={stroke().kind === "ridge" ? "#514e36" : "#c1ad79"} stroke-width="1.5" stroke-dasharray="3 3" opacity=".77" />
          </Show>
        </g>
      )}</For>
      <rect width="100" height="100" fill="url(#paper-speckle)" opacity=".43" />
    </g>
  );
}

type Point = { x: number; y: number };
type Camera = Point & { z: number };
const constrain = ({ x, y, z }: Camera): Camera => ({
  x: Math.min(WIDTH - WIDTH / z, Math.max(0, x)),
  y: Math.min(HEIGHT - HEIGHT / z, Math.max(0, y)),
  z,
});

export function ZoneMap(props: {
  atlas: Atlas; view: View; selected: string; onSelect: (id: string) => void;
}) {
  const [camera, setCamera] = createSignal(BASE_CAMERA);
  const [fog, setFog] = createSignal(true);
  const [dragging, setDragging] = createSignal(false);
  let svg!: SVGSVGElement;
  const fingers = new Map<number, Point>();
  let moved = false;
  let gesture: { center: Point; distance: number; camera: Camera } | undefined;
  const byId = createMemo(() => new Map(props.atlas.sectors.map((sector) => [sector.id, sector])));

  function pointer(event: PointerEvent) {
    const rect = svg.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }

  function touchGeometry() {
    const [one, two] = fingers.values();
    return two
      ? { center: { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 }, distance: Math.max(.01, Math.hypot(two.x - one.x, two.y - one.y)) }
      : { center: one, distance: 1 };
  }

  function zoomAt(original: Camera, start: Point, end: Point, scale: number) {
    const z = Math.min(3.5, Math.max(1, original.z * scale));
    setCamera(constrain({
      x: original.x + start.x * WIDTH / original.z - end.x * WIDTH / z,
      y: original.y + start.y * HEIGHT / original.z - end.y * HEIGHT / z,
      z,
    }));
  }

  function zoomBy(scale: number) {
    const center = { x: .5, y: .5 };
    zoomAt(camera(), center, center, scale);
  }

  function start(event: PointerEvent) {
    if (event.button !== 0 || fingers.size >= 2) return;
    if (fingers.size === 0) moved = false;
    fingers.set(event.pointerId, pointer(event));
    gesture = { ...touchGeometry(), camera: camera() };
  }

  function move(event: PointerEvent) {
    if (!gesture || !fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, pointer(event));
    const next = touchGeometry();
    if (!moved && fingers.size === 1 && Math.hypot(next.center.x - gesture.center.x, next.center.y - gesture.center.y) < .012) return;
    moved = true;
    if (!svg.hasPointerCapture(event.pointerId)) svg.setPointerCapture(event.pointerId);
    setDragging(true);
    zoomAt(gesture.camera, gesture.center, next.center, next.distance / gesture.distance);
  }

  function finish(event: PointerEvent) {
    if (!fingers.delete(event.pointerId)) return;
    gesture = fingers.size ? { ...touchGeometry(), camera: camera() } : undefined;
    if (!gesture) setDragging(false);
  }

  function focusSector(id: string) {
    const { x, y } = position(id);
    const view = camera();
    const centerX = LEFT + x + 50;
    const centerY = TOP + y + 50;
    if (centerX < view.x || centerX > view.x + WIDTH / view.z || centerY < view.y || centerY > view.y + HEIGHT / view.z) {
      setCamera(constrain({ x: centerX - WIDTH / view.z / 2, y: centerY - HEIGHT / view.z / 2, z: view.z }));
    }
  }

  function keyboard(event: KeyboardEvent, id: string) {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      props.onSelect(id);
      return;
    }
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const index = SECTOR_IDS.indexOf(id);
    const next = index + offsets[event.key];
    if ((event.key === "ArrowLeft" && index % 9 === 0) || (event.key === "ArrowRight" && index % 9 === 8)) return;
    if (SECTOR_IDS[next]) {
      const target = SECTOR_IDS[next];
      focusSector(target);
      props.onSelect(target);
      svg.querySelector<SVGGElement>(`[data-sector="${target}"]`)?.focus();
    }
  }

  return (
    <section class="map-card min-w-0" aria-label="Interactive zone map">
      <div class="map-toolbar flex items-center justify-between gap-3">
        <div class="map-toolbar-title flex items-center gap-2.5"><Icon name="map" size={17} /> <h2>Zone survey</h2></div>
        <div class="map-toolbar-actions">
          <Show when={props.view === "gm"}>
            <button class="quiet-button fog-button" type="button" aria-pressed={fog() ? "true" : "false"}
              aria-label={fog() ? "Fog overlay" : "Full GM view"}
              title={fog() ? "Show the full map to the GM" : "Dim hidden sectors for the GM"}
              onClick={() => setFog(!fog())}>
              <Icon name={fog() ? "layers" : "eye"} size={17} />
              <span>{fog() ? "Fog overlay" : "Full GM view"}</span>
            </button>
          </Show>
          <div class="zoom-controls" aria-label="Map zoom">
            <button type="button" aria-label="Zoom in" title="Zoom in" disabled={camera().z >= 3.5} onClick={() => zoomBy(1.35)}><Icon name="plus" size={17} /></button>
            <button type="button" aria-label="Zoom out" title="Zoom out" disabled={camera().z <= 1} onClick={() => zoomBy(1 / 1.35)}><Icon name="minus" size={17} /></button>
            <button type="button" aria-label="Fit map" title="Fit map" onClick={() => setCamera(BASE_CAMERA)}><Icon name="fit" size={16} /></button>
          </div>
        </div>
      </div>
      <div class="map-stage">
        <svg class={dragging() ? "zone-map dragging" : "zone-map"} ref={svg}
          viewBox={`${camera().x} ${camera().y} ${WIDTH / camera().z} ${HEIGHT / camera().z}`}
          aria-label="Zone sectors. Use arrow keys to move between sectors." role="group"
          onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onPointerLeave={(event) => {
            if (!svg.hasPointerCapture(event.pointerId)) finish(event);
          }}>
          <defs>
            <pattern id="paper-speckle" width="7" height="9" patternUnits="userSpaceOnUse">
              <path d="M2 1h.5m2 3h.6m-3 2h.7m5 1h.5" stroke="#25261b" stroke-width=".8" opacity=".52" />
              <path d="M1 3h.9m3 5h.7m1-6h.5" stroke="#ddd0a3" stroke-width=".7" opacity=".52" />
            </pattern>
            <pattern id="fog-hatch" width="7" height="7" patternUnits="userSpaceOnUse">
              <path d="M-1 1 1-1M0 7 7 0m-1 8 2-2" stroke="#a3a68b" opacity=".105" stroke-width=".7" />
            </pattern>
            <radialGradient id="terrain-light">
              <stop offset="0" stop-color="#d2c297" stop-opacity=".48" />
              <stop offset="1" stop-color="#272921" stop-opacity=".25" />
            </radialGradient>
            <radialGradient id="fog-light">
              <stop offset="0" stop-color="#31362c" />
              <stop offset="1" stop-color="#22271f" />
            </radialGradient>
            <clipPath id="sector-clip"><rect width="100" height="100" /></clipPath>
          </defs>
          <rect width={WIDTH} height={HEIGHT} fill="#252a22" />
          <g fill="#a2a38c" class="axis-labels" aria-hidden="true">
            <For each={COLUMNS}>{(column, index) => (
              <text x={LEFT + 50 + 100 * index()} y="17" text-anchor="middle">{column}</text>
            )}</For>
            <For each={Array.from({ length: ROWS }, (_, index) => index + 1)}>{(row) => (
              <text x="13" y={TOP + 55 + 100 * (row - 1)} text-anchor="middle">{row}</text>
            )}</For>
          </g>
          <g transform={`translate(${LEFT} ${TOP})`}>
            <For each={SECTOR_IDS}>{(id) => {
              const { x, y } = position(id);
              const sector = () => byId().get(id);
              const hidden = () => !sector() || (fog() && sector()?.visibility === "hidden");
              const selected = () => id === props.selected;
              const party = () => id === props.atlas.party;
              return (
                <g class="sector-hit" transform={`translate(${x} ${y})`} data-sector={id}
                  role="button" tabindex={selected() ? 0 : -1} aria-pressed={selected() ? "true" : "false"}
                  aria-label={`Sector ${id}: ${sector()?.name || (hidden() ? "Uncharted" : sector()?.terrain)}${party() ? ", party location" : ""}`}
                  onClick={(event) => { if (!moved || event.detail === 0) props.onSelect(id); }}
                  onKeyDown={(event) => keyboard(event, id)}>
                  <g clip-path="url(#sector-clip)">
                    <Show when={sector()}>{(area) => <SectorArt sector={area()} />}</Show>
                    <Show when={hidden()}>
                      <rect width="100" height="100" fill="url(#fog-light)" opacity={sector() ? .91 : 1} />
                      <rect width="100" height="100" fill="url(#fog-hatch)" />
                    </Show>
                    <Show when={sector()?.visibility === "explored"}>
                      <rect width="100" height="100" fill="#ceb983" opacity=".13" />
                      <path d="M0 96h100" stroke="#c7b177" stroke-opacity=".43" stroke-width="1.7" />
                    </Show>
                    <rect class="sector-hover" width="100" height="100" fill="#fff1c7" opacity="0" />
                    <text x="8" y="16" class="cell-label" fill={hidden() ? "#7c8270" : "#eee2b6"}>{id}</text>
                    <Show when={hidden()}>
                      <text x="50" y="58" text-anchor="middle" class="fog-mark" fill="#838875" opacity=".43">?</text>
                    </Show>
                    <Show when={!hidden() && sector()?.name && (selected() || party())}>
                      <text x="50" y="81" text-anchor="middle" class="poi-label">{(sector()?.name ?? "").length > 20 ? `${sector()?.name.slice(0, 18)}…` : sector()?.name}</text>
                    </Show>
                    <Show when={party()}>
                      <g transform="translate(50 48)" aria-hidden="true">
                        <circle r="18" fill="#26251a" opacity=".65" />
                        <path d="M0-14 14 0 0 14-14 0Z" fill="#e0b86d" stroke="#342c1b" stroke-width="1.5" />
                        <path d="M0-6 4 4 0 2-4 4Z" fill="#302818" />
                      </g>
                    </Show>
                    <Show when={selected() && !party() && !hidden()}>
                      <g transform="translate(50 48)" aria-hidden="true">
                        <circle r="12" fill="#30291b" stroke="#ebc67d" stroke-width="1.4"/>
                        <circle r="3.6" fill="#ebc67d"/>
                      </g>
                    </Show>
                  </g>
                  <rect width="100" height="100" class="sector-grid" pointer-events="none" />
                  <Show when={selected()}>
                    <rect x="1.5" y="1.5" width="97" height="97" class="sector-selected" pointer-events="none" />
                  </Show>
                </g>
              );
            }}</For>
            <g transform="translate(858 54)" fill="none" stroke="#d7c493" stroke-opacity=".74" pointer-events="none" aria-hidden="true">
              <circle r="23" stroke-width=".7" />
              <path d="M0-17 5 0 0 16-5 0Z M-15 0h30" stroke-width=".8" />
              <path d="M0-17 4 0H0Z" fill="#d7c493" />
              <text x="0" y="-30" text-anchor="middle" fill="#d7c493" stroke="none" class="axis-labels">N</text>
            </g>
          </g>
        </svg>
      </div>
      <div class="map-footer flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div class="legend" aria-label="Map legend">
          <span><i class="key hidden-key" /> Uncharted</span>
          <span><i class="key revealed-key" /> Revealed</span>
          <span><i class="key explored-key" /> Explored</span>
          <span><i class="key party-key" /> Party</span>
        </div>
        <span class="map-dimensions">{COLUMNS.length} × {ROWS} sectors</span>
      </div>
    </section>
  );
}
