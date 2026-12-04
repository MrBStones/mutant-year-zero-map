import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { AppHeader } from "./AppHeader";
import { client, errorMessage } from "./api";
import { campaignHistory, rememberCampaign, storedCampaign } from "./CampaignHistory";
import { copenhagenGrid, copenhagenSectors, copenhagenStart } from "./copenhagen";
import { Icon, type IconName } from "./Icon";
import {
  containsSector, DEFAULT_ARK, DEFAULT_CUSTOM_GRID, MAX_GRID_SIZE, MAX_MAP_LENGTH, MAX_TILE_LENGTH,
  MIN_GRID_SIZE, sectorIds, type Atlas, type Grid, type MapSource,
} from "./model";
import { ZoneMap } from "./ZoneMap";

const choices: { id: MapSource; title: string; detail: string; icon: IconName }[] = [
  { id: "copenhagen", title: "Copenhagen", detail: "Harbour, lakes, and city landmarks", icon: "map" },
  { id: "image", title: "Upload an image", detail: "Use your own PNG, JPEG, or WebP", icon: "image" },
  { id: "blank", title: "Blank grid", detail: "Start with empty sectors", icon: "grid" },
];
const supportedImages = ["image/png", "image/jpeg", "image/webp"];
const maxImageBytes = 15 * 1024 * 1024;

function validSize(value: string) {
  const number = Number(value);
  return Number.isInteger(number) && number >= MIN_GRID_SIZE && number <= MAX_GRID_SIZE;
}

function imageTiles(image: HTMLImageElement, grid: Grid) {
  const { columns, rows } = grid;
  const tileSize = Math.min(420, Math.floor(1920 / Math.max(columns, rows)));
  const targetWidth = columns * tileSize;
  const targetHeight = rows * tileSize;
  const scale = Math.max(targetWidth / image.naturalWidth, targetHeight / image.naturalHeight);
  const drawnWidth = image.naturalWidth * scale;
  const drawnHeight = image.naturalHeight * scale;
  const left = (targetWidth - drawnWidth) / 2;
  const top = (targetHeight - drawnHeight) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = tileSize;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("This browser could not prepare the map image.");
  const tiles = Array.from({ length: columns * rows }, (_, index) => {
    context.fillStyle = "#252a22";
    context.fillRect(0, 0, tileSize, tileSize);
    context.drawImage(image, left - (index % columns) * tileSize, top - Math.floor(index / columns) * tileSize, drawnWidth, drawnHeight);
    return canvas.toDataURL("image/jpeg", .85).split(",")[1] ?? "";
  });
  if (tiles.some((tile) => !tile || tile.length > MAX_TILE_LENGTH) ||
      tiles.reduce((size, tile) => size + tile.length, 0) > MAX_MAP_LENGTH) {
    throw new Error("This image is too detailed to save at the current size. Try a smaller image.");
  }
  return tiles;
}

export function MapCreator() {
  const [source, setSource] = createSignal<MapSource>("copenhagen");
  const [title, setTitle] = createSignal("Copenhagen Zone");
  const [columns, setColumns] = createSignal(String(DEFAULT_CUSTOM_GRID.columns));
  const [rows, setRows] = createSignal(String(DEFAULT_CUSTOM_GRID.rows));
  const [start, setStart] = createSignal<string | null>(copenhagenStart);
  const [picked, setPicked] = createSignal<{ url: string; name: string; image: HTMLImageElement }>();
  const [loadingImage, setLoadingImage] = createSignal(false);
  const [fileError, setFileError] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const previous = storedCampaign();
  const recent = campaignHistory();
  let titleTouched = false;
  let imageUrl: string | undefined;

  const grid = createMemo<Grid>(() => source() === "copenhagen" ? copenhagenGrid : ({
    columns: validSize(columns()) ? Number(columns()) : DEFAULT_CUSTOM_GRID.columns,
    rows: validSize(rows()) ? Number(rows()) : DEFAULT_CUSTOM_GRID.rows,
  }));
  const ids = createMemo(() => sectorIds(grid()));
  const party = createMemo(() => {
    const id = start();
    return id && containsSector(grid(), id) ? id : null;
  });
  const previewSectors = createMemo<Atlas["sectors"]>(() => source() === "copenhagen"
    ? copenhagenSectors
    : ids().map((id) => ({
      id, name: "", terrain: "Open ground", rot: "None", visibility: "hidden", description: "", strokes: [],
    })));
  const preview = createMemo<Atlas>(() => ({
    id: "", title: title(), party: party(), ark: party() ?? DEFAULT_ARK[source()], expeditionPins: [],
    revision: 0, grid: grid(), source: source(), sectors: previewSectors(),
  }));
  const startOptions = createMemo(() => previewSectors().map(({ id, name }) => ({
    id, label: name ? `${id} · ${name}` : id,
  })));

  function choose(next: MapSource) {
    if (next === source()) return;
    setSource(next);
    setStart(next === "copenhagen" ? copenhagenStart : null);
    if (!titleTouched) setTitle(next === "copenhagen" ? "Copenhagen Zone" : "");
    setError("");
  }

  function clearImage() {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = undefined;
  }

  async function loadImage(file: File) {
    clearImage();
    setPicked(undefined);
    setFileError("");
    setLoadingImage(false);
    if (!supportedImages.includes(file.type) || file.size > maxImageBytes) {
      setFileError("Choose a PNG, JPEG, or WebP image up to 15 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    imageUrl = url;
    setLoadingImage(true);
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
      if (imageUrl !== url) return;
      if (!image.naturalWidth || !image.naturalHeight) throw new Error("Empty image");
      setPicked({ url, name: file.name, image });
    } catch {
      if (imageUrl !== url) return;
      clearImage();
      setLoadingImage(false);
      setFileError("The selected image could not be opened.");
    } finally {
      if (imageUrl === url) setLoadingImage(false);
    }
  }

  async function create(event: SubmitEvent) {
    event.preventDefault();
    if (busy() || loadingImage()) return;
    const name = title().trim();
    const mapSource = source();
    const dimensions = grid();
    const image = picked()?.image;
    if (!name) return void setError("Enter a campaign name.");
    if (mapSource !== "copenhagen" && (!validSize(columns()) || !validSize(rows()))) {
      return void setError(`Use ${MIN_GRID_SIZE} to ${MAX_GRID_SIZE} columns and rows.`);
    }
    if (mapSource === "image" && !image) return void setError("Choose an image for this map.");
    setError("");
    setBusy(true);
    try {
      const startingSector = party();
      const tiles = mapSource === "image" && image ? imageTiles(image, dimensions) : undefined;
      const result = await client.create.post({ title: name, source: mapSource, ...dimensions, startingSector, tiles });
      if (result.error || !result.data) {
        setError(errorMessage(result.error, "The campaign could not be created. Try again."));
        return;
      }
      rememberCampaign(result.data);
      location.assign(`/gm/${result.data.id}`);
    } catch (failure) {
      const message = failure instanceof Error && failure.message.startsWith("This ") ? failure.message : "";
      setError(message || "The campaign could not be created. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  onCleanup(clearImage);

  return (
    <>
      <AppHeader>
        <a class="button secondary-button" href={previous ? `/gm/${previous}` : "/"}><Icon name="compass" size={17} /> Back to atlas</a>
      </AppHeader>
      <main class="app-shell main-shell creator-shell">
        <div class="creator-head">
          <p class="eyebrow"><span /> GM workspace</p>
          <div class="campaign-title"><h1>Create a campaign map</h1></div>
          <p>Choose a map, set your sector grid, and place the party’s starting point.</p>
        </div>

        <div class="creator-layout">
          <form class="panel creator-form" onSubmit={create}>
            <div class="panel-head flex items-center">
              <div class="panel-heading flex items-center gap-2"><Icon name="layers" size={17} /><h2>Map setup</h2></div>
            </div>
            <div class="creator-fields">
              <fieldset class="creator-source" disabled={busy()}>
                <legend>Starting map</legend>
                <div class="source-options">
                  <For each={choices}>{(item) => (
                    <label class="source-option">
                      <input type="radio" name="source" value={item.id} checked={source() === item.id}
                        onChange={() => choose(item.id)} />
                      <span class="source-icon"><Icon name={item.icon} size={19} /></span>
                      <span class="source-copy"><strong>{item.title}</strong><span>{item.detail}</span></span>
                      <span class="source-radio" aria-hidden="true" />
                    </label>
                  )}</For>
                </div>
              </fieldset>

              <Show when={source() === "image"}>
                <div class="upload-field">
                  <label for="map-file">Map image</label>
                  <input id="map-file" class="file-input" type="file" accept={supportedImages.join(",")} disabled={busy()}
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      if (!file) return;
                      event.currentTarget.value = "";
                      setError("");
                      void loadImage(file);
                    }} />
                  <p>{loadingImage() ? "Opening image…" : picked()?.name || "PNG, JPEG, or WebP up to 15 MB."}</p>
                  <Show when={picked()}><p>The image is center-cropped to match the grid.</p></Show>
                  <Show when={fileError()}><p class="action-error" role="alert">{fileError()}</p></Show>
                </div>
              </Show>

              <label>Campaign name
                <input name="title" class="creator-input" type="text" maxlength="80" required value={title()}
                  placeholder="Name your Zone" disabled={busy()} onInput={(event) => {
                    titleTouched = true;
                    setTitle(event.currentTarget.value);
                    setError("");
                  }} />
              </label>
              <Show when={source() !== "copenhagen"} fallback={
                <div class="preset-grid"><Icon name="grid" size={17} /><span>Sector grid</span><strong>{copenhagenGrid.columns} × {copenhagenGrid.rows}</strong></div>
              }>
                <div class="creator-grid-fields">
                  <label>Columns<input class="creator-input" type="number" min={MIN_GRID_SIZE} max={MAX_GRID_SIZE} required
                    value={columns()} disabled={busy()} onInput={(event) => setColumns(event.currentTarget.value)} /></label>
                  <label>Rows<input class="creator-input" type="number" min={MIN_GRID_SIZE} max={MAX_GRID_SIZE} required
                    value={rows()} disabled={busy()} onInput={(event) => setRows(event.currentTarget.value)} /></label>
                </div>
                <p class="creator-hint">About {Math.round(grid().columns * 1.609)} × {Math.round(grid().rows * 1.609)} km at one mile per sector.</p>
              </Show>
              <label>Starting sector
                <select class="creator-input" disabled={busy()} onChange={(event) => setStart(event.currentTarget.value || null)}>
                  <option value="" selected={!party()}>No starting sector</option>
                  <For each={startOptions()} keyed={(option) => option.id}>{(option) => (
                    <option value={option().id} selected={option().id === party()}>{option().label}</option>
                  )}</For>
                </select>
              </label>
              <p class="creator-hint">Select a sector on the preview or in the list. Other sectors start under fog.</p>
              <Show when={error()}><p class="action-error" role="alert">{error()}</p></Show>
              <button class="button primary-button create-campaign" type="submit" disabled={busy() || loadingImage()}>
                <Icon name="plus" size={18} /> {busy() ? "Creating campaign…" : "Create campaign"}
              </button>
            </div>
          </form>

          <div class="creator-preview">
            <ZoneMap atlas={preview()} view="gm" selected={party() ?? ""} preview
              previewImage={source() === "image" ? picked()?.url : undefined} simple={source() !== "copenhagen"}
              onSelect={(id) => { if (!busy()) setStart(id); }} />
            <Show when={source() === "copenhagen"}>
              <p class="preview-source"><Icon name="map" size={17} /> Schematic map of Copenhagen. Landmark positions are approximate.</p>
            </Show>
          </div>
        </div>

        <Show when={recent.length > 0}>
          <section class="panel recent-campaigns" aria-label="Recent campaigns">
            <h2>Recent campaigns</h2>
            <ul><For each={recent}>{(campaign) => (
              <li><a href={`/gm/${campaign.id}`}><Icon name="map" size={16} />{campaign.title}</a></li>
            )}</For></ul>
          </section>
        </Show>
      </main>
    </>
  );
}
