import { createMemo, createSignal, For, onCleanup, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Icon } from "./Icon";
import { COLUMNS, sectorCoordinates, sectorIds, type Atlas, type Sector, type SectorPing, type Terrain, type View } from "./model";

const LEFT = 28;
const TOP = 24;
const DETAILED_TERRAIN_LIMIT = 256;
const terrainColors: Record<Terrain, string> = {
  "Ruins": "#807864",
  "Forest": "#555e46",
  "Marsh": "#626d58",
  "Water": "#4b6469",
  "Open ground": "#827c59",
  "Wasteland": "#756451",
};

function position(id: string) {
  const { column, row } = sectorCoordinates(id)!;
  return { x: column * 100, y: row * 100 };
}

function SectorArt(props: { sector: Sector }) {
  return (
    <g pointer-events="none">
      <rect width="100" height="100" fill={terrainColors[props.sector.terrain]} />
      <For each={props.sector.strokes} keyed={false}>{(stroke) => (
        <g fill="none" stroke-linecap="round" stroke-linejoin="round">
          <Show when={stroke().kind === "water-area"}>
            <path d={stroke().path} fill="#536d63" stroke="#8a9a7c" stroke-width="2.4" />
          </Show>
          <Show when={stroke().kind === "park-area"}>
            <path d={stroke().path} fill="#5b6347" stroke="#949879" stroke-width="1.45" />
          </Show>
          <Show when={stroke().kind === "river" || stroke().kind === "stream"}>
            <path d={stroke().path} stroke="#7f8d72" stroke-width={stroke().kind === "river" ? 27 : 10} />
            <path d={stroke().path} stroke="#526b63" stroke-width={stroke().kind === "river" ? 23 : 7} />
          </Show>
          <Show when={stroke().kind === "road"}>
            <path d={stroke().path} stroke="#514633" stroke-width="5.6" opacity=".92" />
            <path d={stroke().path} stroke="#c3a773" stroke-width="2.9" />
          </Show>
          <Show when={stroke().kind === "trail" || stroke().kind === "ridge"}>
            <path d={stroke().path} stroke={stroke().kind === "ridge" ? "#514e36" : "#c1ad79"} stroke-width="1.5" stroke-dasharray="3 3" opacity=".77" />
          </Show>
        </g>
      )}</For>
    </g>
  );
}

function SectorMarkers(props: { ark: boolean; party: boolean; expedition: boolean }) {
  const active = createMemo(() => [
    ...(props.ark ? ["ark"] : []),
    ...(props.party ? ["party"] : []),
    ...(props.expedition ? ["expedition"] : []),
  ]);
  return (
    <g aria-hidden="true" pointer-events="none">
      <For each={active()}>{(kind, index) => (
        <g data-marker={kind} transform={`translate(${50 + (index() - (active().length - 1) / 2) * 30} 48) scale(${active().length > 1 ? .84 : 1})`}>
          <Show when={kind === "ark"}>
            <circle r="16" fill="#233930" stroke="#b1d2bb" stroke-width="1.5" />
            <g fill="none" stroke="#d2e7ca" stroke-width="1.5" stroke-linejoin="round">
              <path d="M-9 0 0-8l9 8v8H-9Z M-3 8V2h6v6" />
            </g>
          </Show>
          <Show when={kind === "party"}>
            <circle r="17" fill="#26251a" opacity=".65" />
            <path d="M0-14 14 0 0 14-14 0Z" fill="#e0b86d" stroke="#342c1b" stroke-width="1.5" />
            <path d="M0-6 4 4 0 2-4 4Z" fill="#302818" />
          </Show>
          <Show when={kind === "expedition"}>
            <circle r="16" fill="#492c23" stroke="#e7a183" stroke-width="1.5" />
            <path d="M-6 9V-9m0 1c5-4 8 4 14 0v9c-6 4-9-4-14 0" fill="none"
              stroke="#f5bd9f" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" />
          </Show>
        </g>
      )}</For>
    </g>
  );
}

type Point = { x: number; y: number };
type Camera = Point & { z: number };
type ClientPoint = Pick<MouseEvent, "clientX" | "clientY">;
type SafariGestureEvent = Event & ClientPoint & { scale: number };

function sectorCenter(id: string) {
  const { x, y } = position(id);
  return { x: LEFT + x + 50, y: TOP + y + 50 };
}

function constrainCenter(center: number, mapSize: number, viewSize: number) {
  if (viewSize >= mapSize) return mapSize / 2;
  const half = viewSize / 2;
  return Math.min(mapSize - half, Math.max(half, center));
}

export function ZoneMap(props: {
  atlas: Atlas; view: View; selected: string; onSelect: (id: string) => void;
  preview?: boolean; previewImage?: string; simple?: boolean; titleControl?: JSX.Element;
  pings?: SectorPing[]; onPing?: () => void; pingDisabled?: boolean;
}) {
  const [rawCamera, setCamera] = createSignal<Camera>();
  const [viewportAspect, setViewportAspect] = createSignal<number>();
  const initialSector = untrack(() => props.selected || props.atlas.ark);
  const columns = createMemo(() => COLUMNS.slice(0, props.atlas.grid.columns));
  const rows = createMemo(() => Array.from({ length: props.atlas.grid.rows }, (_, index) => index + 1));
  const ids = createMemo(() => sectorIds(props.atlas.grid));
  const largeMap = () => ids().length > DETAILED_TERRAIN_LIMIT;
  const maxZoom = () => Math.max(3.5, Math.max(columns().length, rows().length) / 4);
  const dimensions = createMemo(() => ({ width: 100 * columns().length + 52, height: 100 * rows().length + 46 }));
  const mapAspect = () => dimensions().width / dimensions().height;
  const frame = createMemo(() => {
    const { width, height } = dimensions();
    const aspect = viewportAspect() ?? mapAspect();
    // At 1× the whole map fits in the measured SVG viewport.
    return { width: Math.max(width, height * aspect), height: Math.max(height, width / aspect) };
  });
  function constrainCamera({ x, y, z }: Camera): Camera {
    const { width, height } = dimensions();
    const fit = frame();
    z = Math.min(maxZoom(), Math.max(1, z));
    return { x: constrainCenter(x, width, fit.width / z), y: constrainCenter(y, height, fit.height / z), z };
  }
  const camera = createMemo(() => {
    const { width, height } = dimensions();
    const fit = frame();
    const coverZoom = Math.max(fit.width / width, fit.height / height);
    return constrainCamera(rawCamera() ?? {
      ...sectorCenter(initialSector),
      z: coverZoom < 1.02 ? 1 : Math.min(2.25, coverZoom),
    });
  });
  const viewBox = createMemo(() => {
    const { x, y, z } = camera();
    const width = frame().width / z;
    const height = frame().height / z;
    return { x: x - width / 2, y: y - height / 2, width, height };
  });
  const [fog, setFog] = createSignal(true);
  const [dragging, setDragging] = createSignal(false);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let svg!: SVGSVGElement;
  let resizeObserver: ResizeObserver | undefined;
  const viewportListeners = new AbortController();
  const fingers = new Map<number, Point>();
  let moved = false;
  let gesture: { center: Point; distance: number; camera: Camera } | undefined;
  let trackpadPinch: { anchor: Point; camera: Camera } | undefined;
  let cameraAnimation: { target: Camera; frameId: number } | undefined;
  const byId = createMemo(() => new Map(props.atlas.sectors.map((sector) => [sector.id, sector])));
  const expeditionPins = createMemo(() => new Set(props.atlas.expeditionPins));
  const pingsBySector = createMemo(() => new Map(props.pings?.map((ping) => [ping.sector, ping])));
  const latestPingSector = () => props.pings?.at(-1)?.sector;

  function observeViewport(element: SVGSVGElement) {
    svg = element;
    resizeObserver = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setViewportAspect(width / height);
    });
    resizeObserver.observe(element);
    const options = { passive: false, signal: viewportListeners.signal };
    element.addEventListener("wheel", wheelZoom, options);
    element.addEventListener("gesturestart", startTrackpadPinch, options);
    element.addEventListener("gesturechange", updateTrackpadPinch, options);
    element.addEventListener("gestureend", endTrackpadPinch, options);
  }
  onCleanup(() => {
    resizeObserver?.disconnect();
    viewportListeners.abort();
    stopCameraAnimation();
  });

  function pointer(event: ClientPoint) {
    const rect = svg.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }

  function touchGeometry() {
    const [one, two] = fingers.values();
    return two
      ? {
          center: { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 },
          distance: Math.max(.01, Math.hypot((two.x - one.x) * (viewportAspect() ?? mapAspect()), two.y - one.y)),
        }
      : { center: one, distance: 1 };
  }

  function zoomAt(original: Camera, start: Point, end: Point, scale: number): Camera {
    const z = Math.min(maxZoom(), Math.max(1, original.z * scale));
    const { width, height } = frame();
    return {
      x: original.x + (start.x - .5) * width / original.z - (end.x - .5) * width / z,
      y: original.y + (start.y - .5) * height / original.z - (end.y - .5) * height / z,
      z,
    };
  }

  function stopCameraAnimation() {
    if (cameraAnimation) cancelAnimationFrame(cameraAnimation.frameId);
    cameraAnimation = undefined;
  }

  function animateCamera(destination: Camera) {
    stopCameraAnimation();
    const target = constrainCamera(destination);
    const from = camera();
    if (target.x === from.x && target.y === from.y && target.z === from.z) return;
    if (reducedMotion.matches) {
      setCamera(target);
      return;
    }

    const startTime = performance.now();
    function advance(now: number) {
      const progress = Math.max(0, Math.min(1, (now - startTime) / 160));
      if (progress === 1 || reducedMotion.matches) {
        cameraAnimation = undefined;
        setCamera(target);
        return;
      }
      const ease = 1 - (1 - progress) ** 3;
      // Interpolate the view size so the point under the cursor stays fixed during zoom.
      setCamera({
        x: from.x + (target.x - from.x) * ease,
        y: from.y + (target.y - from.y) * ease,
        z: 1 / ((1 - ease) / from.z + ease / target.z),
      });
      cameraAnimation = { target, frameId: requestAnimationFrame(advance) };
    }
    cameraAnimation = { target, frameId: requestAnimationFrame(advance) };
  }

  function wheelZoom(event: WheelEvent) {
    // Chromium and Firefox send trackpad pinch updates as Ctrl+wheel events.
    const mode = event.deltaMode;
    const unit = mode === WheelEvent.DOM_DELTA_LINE ? 16 : mode === WheelEvent.DOM_DELTA_PAGE ? svg.clientHeight : 1;
    const pixels = event.deltaY * unit;
    const original = cameraAnimation?.target ?? camera();
    if (!event.ctrlKey && (!pixels || (pixels > 0 && original.z === 1))) return;
    event.preventDefault();
    if (!pixels || trackpadPinch || fingers.size) return;

    const anchor = pointer(event);
    if (event.ctrlKey) {
      stopCameraAnimation();
      setCamera(zoomAt(camera(), anchor, anchor, Math.exp(-pixels / 100)));
    } else {
      const step = Math.max(-120, Math.min(120, pixels));
      animateCamera(zoomAt(original, anchor, anchor, Math.exp(-step / 450)));
    }
  }

  function startTrackpadPinch(event: Event) {
    event.preventDefault();
    if (fingers.size) return;
    stopCameraAnimation();
    trackpadPinch = { anchor: pointer(event as SafariGestureEvent), camera: camera() };
  }

  function updateTrackpadPinch(event: Event) {
    if (!trackpadPinch) return;
    event.preventDefault();
    const { scale } = event as SafariGestureEvent;
    if (!Number.isFinite(scale) || scale <= 0) return;
    const { anchor, camera: original } = trackpadPinch;
    setCamera(zoomAt(original, anchor, anchor, scale));
  }

  function endTrackpadPinch() {
    trackpadPinch = undefined;
  }

  function zoomBy(scale: number) {
    const center = { x: .5, y: .5 };
    animateCamera(zoomAt(cameraAnimation?.target ?? camera(), center, center, scale));
  }

  function fitMap() {
    const { width, height } = dimensions();
    animateCamera({ x: width / 2, y: height / 2, z: 1 });
  }

  function start(event: PointerEvent) {
    if (event.button !== 0 || fingers.size >= 2) return;
    stopCameraAnimation();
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
    setCamera(zoomAt(gesture.camera, gesture.center, next.center, next.distance / gesture.distance));
  }

  function finish(event: PointerEvent) {
    if (!fingers.delete(event.pointerId)) return;
    gesture = fingers.size ? { ...touchGeometry(), camera: camera() } : undefined;
    if (!gesture) setDragging(false);
  }

  function focusSector(id: string, center = false) {
    stopCameraAnimation();
    const { x, y } = sectorCenter(id);
    const view = viewBox();
    if (center) {
      animateCamera({ x, y, z: camera().z });
    } else if (x < view.x || x > view.x + view.width || y < view.y || y > view.y + view.height) {
      setCamera({ x, y, z: camera().z });
    }
  }

  function showSector(id: string) {
    focusSector(id, true);
    props.onSelect(id);
  }

  function keyboard(event: KeyboardEvent, id: string) {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      props.onSelect(id);
      return;
    }
    const width = columns().length;
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -width, ArrowDown: width };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const index = ids().indexOf(id);
    const next = index + offsets[event.key];
    if ((event.key === "ArrowLeft" && index % width === 0) || (event.key === "ArrowRight" && index % width === width - 1)) return;
    if (ids()[next]) {
      const target = ids()[next];
      focusSector(target);
      props.onSelect(target);
      svg.querySelector<SVGGElement>(`[data-sector="${target}"]`)?.focus();
    }
  }

  return (
    <section class={props.preview ? "map-card map-preview min-w-0" : "map-card min-w-0"} aria-label={props.preview ? "Map preview" : "Interactive zone map"}>
      <div class="map-toolbar flex items-center justify-between gap-3">
        <div class="map-toolbar-title flex items-center gap-2.5">
          {props.titleControl}
          <h2>{props.preview ? "Map preview" : "Map"}</h2>
        </div>
        <div class="map-toolbar-actions">
          <Show when={!props.preview}>
            <button class="quiet-button ark-shortcut" type="button" title="Find the Ark on the map"
              aria-label={`Find the Ark in sector ${props.atlas.ark}`} onClick={() => showSector(props.atlas.ark)}>
              <Icon name="ark" size={17} /> Ark <span>{props.atlas.ark}</span>
            </button>
          </Show>
          <Show when={props.onPing}>
            <button class="quiet-button ping-button" type="button" title={`Ping sector ${props.selected}`}
              aria-label={`Ping sector ${props.selected}`} disabled={props.pingDisabled} onClick={() => props.onPing?.()}>
              <Icon name="ping" size={17} /> <span>Ping</span>
            </button>
          </Show>
          <Show when={props.view === "gm" && !props.preview}>
            <button class="quiet-button fog-button" type="button" aria-pressed={fog() ? "true" : "false"}
              aria-label={fog() ? "Fog overlay" : "Full GM view"}
              title={fog() ? "Show the full map to the GM" : "Dim hidden sectors for the GM"}
              onClick={() => setFog(!fog())}>
              <Icon name={fog() ? "layers" : "eye"} size={17} />
              <span>{fog() ? "Fog overlay" : "Full GM view"}</span>
            </button>
          </Show>
          <div class="zoom-controls" aria-label="Map zoom">
            <button type="button" aria-label="Zoom in" title="Zoom in" disabled={camera().z >= maxZoom()} onClick={() => zoomBy(1.35)}><Icon name="plus" size={17} /></button>
            <button type="button" aria-label="Zoom out" title="Zoom out" disabled={camera().z <= 1} onClick={() => zoomBy(1 / 1.35)}><Icon name="minus" size={17} /></button>
            <button type="button" aria-label="Fit map" title="Fit map" onClick={fitMap}><Icon name="fit" size={16} /></button>
          </div>
        </div>
      </div>
      <div class="map-stage">
        <svg class={`zone-map${dragging() ? " dragging" : ""}${rows().length > columns().length * 1.3 ? " tall-grid" : ""}`} ref={observeViewport}
          viewBox={`${viewBox().x} ${viewBox().y} ${viewBox().width} ${viewBox().height}`}
          style={{
            "aspect-ratio": `${dimensions().width} / ${dimensions().height}`,
            "--map-aspect": mapAspect(),
          }}
          aria-label="Zone sectors. Scroll or pinch to zoom. Use arrow keys to move between sectors." role="group"
          onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onPointerLeave={(event) => {
            if (!svg.hasPointerCapture(event.pointerId)) finish(event);
          }}>
          <defs>
            <clipPath id="sector-clip"><rect width="100" height="100" /></clipPath>
          </defs>
          <rect width={dimensions().width} height={dimensions().height} class="map-frame" />
          <Show when={props.previewImage}>{(image) => (
            <image href={image()} x={LEFT} y={TOP} width={columns().length * 100} height={rows().length * 100}
              preserveAspectRatio="xMidYMid slice" pointer-events="none" />
          )}</Show>
          <g fill="#a2a38c" class="axis-labels" aria-hidden="true">
            <For each={columns()}>{(column, index) => (
              <text x={LEFT + 50 + 100 * index()} y="17" text-anchor="middle">{column}</text>
            )}</For>
            <For each={rows()}>{(row) => (
              <text x="13" y={TOP + 55 + 100 * (row - 1)} text-anchor="middle">{row}</text>
            )}</For>
          </g>
          <g transform={`translate(${LEFT} ${TOP})`}>
            <Show when={props.simple && !props.previewImage}>
              <rect width={columns().length * 100} height={rows().length * 100} fill="#42493a" />
            </Show>
            <For each={ids()}>{(id) => {
              const { x, y } = position(id);
              const sector = () => byId().get(id);
              const hidden = () => !props.preview && (!sector() || (fog() && sector()?.visibility === "hidden"));
              const selected = () => id === props.selected;
              const party = () => id === props.atlas.party;
              const ark = () => id === props.atlas.ark;
              const expedition = () => expeditionPins().has(id);
              const ping = () => pingsBySector().get(id);
              const hasMarker = () => party() || ark() || expedition();
              const label = () => {
                const name = hidden() ? "" : sector()?.name;
                if (name && (hasMarker() || selected() || props.preview || props.atlas.source === "copenhagen")) {
                  return name.length > 20 ? `${name.slice(0, 18)}…` : name;
                }
                return ark() ? "The Ark" : expedition() ? "Expedition" : "";
              };
              return (
                <g class="sector-hit" transform={`translate(${x} ${y})`} data-sector={id}
                  role="button" tabindex={id === (props.selected || ids()[0]) ? 0 : -1} aria-pressed={selected() ? "true" : "false"}
                  aria-label={`Sector ${id}: ${sector()?.name || (hidden() ? "Uncharted" : sector()?.terrain)}${ark() ? ", the Ark" : ""}${party() ? ", party location" : ""}${expedition() ? ", expedition pin" : ""}${ping() ? ", player ping" : ""}`}
                  onClick={(event) => { if (!moved || event.detail === 0) props.onSelect(id); }}
                  onKeyDown={(event) => keyboard(event, id)}>
                  <g clip-path="url(#sector-clip)">
                    <Show when={sector() && !props.simple && !props.previewImage ? sector() : undefined}>{(area) => (
                      <Show when={area().hasArt} fallback={
                        <Show when={!largeMap()} fallback={
                          <rect width="100" height="100" fill={terrainColors[area().terrain]} pointer-events="none" />
                        }>
                          <SectorArt sector={area()} />
                        </Show>
                      }>
                        <Show when={!largeMap() || !hidden()}>
                          <image href={`/api/zones/${props.atlas.id}/sectors/${id}/art?view=${props.view}`}
                            width="100" height="100" aria-hidden="true" pointer-events="none" />
                        </Show>
                      </Show>
                    )}</Show>
                    <Show when={hidden()}>
                      <rect width="100" height="100" class="sector-fog" opacity={sector() ? .92 : 1} />
                    </Show>
                    <Show when={sector()?.visibility === "explored"}>
                      <rect width="100" height="100" fill="#ceb983" opacity=".13" />
                      <path d="M0 96h100" stroke="#c7b177" stroke-opacity=".43" stroke-width="1.7" />
                    </Show>
                    <rect class="sector-hover" width="100" height="100" fill="#fff1c7" opacity="0" />
                    <text x="8" y="16" class="cell-label" fill={hidden() ? "#a3a99f" : "#f4ebce"}>{id}</text>
                    <Show when={label()}>
                      <text x="50" y="81" text-anchor="middle" class="poi-label">{label()}</text>
                    </Show>
                    <Show when={hasMarker()}>
                      <SectorMarkers ark={ark()} party={party()} expedition={expedition()} />
                    </Show>
                  </g>
                  <rect width="100" height="100" class="sector-grid" pointer-events="none" />
                  <Show when={selected()}>
                    <rect x="1.5" y="1.5" width="97" height="97" class="sector-selected" pointer-events="none" />
                  </Show>
                  <Show when={ping()} keyed>{(activePing) => (
                    <g class="sector-ping" data-ping={activePing.sector} aria-hidden="true" pointer-events="none">
                      <rect x="5" y="5" width="90" height="90" rx="3" />
                      <circle class="sector-ping-ring" cx="50" cy="50" r="29" />
                      <circle class="sector-ping-dot" cx="82" cy="18" r="5" />
                    </g>
                  )}</Show>
                </g>
              );
            }}</For>
          </g>
        </svg>
        <Show when={latestPingSector()}>{(sector) => (
          <button class="quiet-button ping-shortcut" type="button" aria-label={`Go to player ping in sector ${sector()}`}
            onClick={() => showSector(sector())}>
            <Icon name="ping" size={16} /> Player ping · {sector()}
          </button>
        )}</Show>
        <div class="sr-only" role="status">{latestPingSector() && `Player ping in sector ${latestPingSector()}`}</div>
      </div>
      <div class="map-footer flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Show when={props.preview} fallback={
          <div class="legend" aria-label="Map legend">
            <span><i class="key hidden-key" /> Uncharted</span>
            <span><i class="key revealed-key" /> Revealed</span>
            <span><i class="key explored-key" /> Explored</span>
            <span><i class="key ark-key" /> Ark</span>
            <span><i class="key party-key" /> Party</span>
            <span><i class="key expedition-key" /> Expedition pin</span>
          </div>
        }>
          <div class="legend">
            <span><i class="key ark-key" /> Ark in {props.atlas.ark}</span>
            <span><i class="key party-key" /> {props.atlas.party ? `Party starts in ${props.atlas.party}` : "No starting sector selected"}</span>
          </div>
        </Show>
        <span class="map-dimensions">{columns().length} × {rows().length} sectors</span>
      </div>
    </section>
  );
}
