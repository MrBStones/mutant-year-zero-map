import { render } from "@solidjs/web";
import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { AppHeader } from "./AppHeader";
import { client, errorMessage, liveClient } from "./api";
import { rememberCampaign, storedCampaign } from "./CampaignHistory";
import { MapCreator } from "./MapCreator";
import { Icon } from "./Icon";
import {
  containsSector, PING_COOLDOWN_MS, PING_DURATION_MS, ROT_LEVELS, TERRAINS,
  type Atlas, type Sector, type SectorPing, type SectorUpdate, type View, type Visibility,
} from "./model";
import { ProgressPanel, SectorPanel } from "./SectorPanel";
import { ZoneMap } from "./ZoneMap";
import "./styles.css";

const roomPath = /^\/(gm|play)\/([a-f0-9]{32})\/?$/;
const route = location.pathname.match(roomPath);
const view: View = route?.[1] === "play" ? "player" : "gm";
const titlePreferenceKey = `zone-atlas.title-collapsed.${view}`;
type Connection = "connecting" | "live" | "reconnecting";
type EditState = { mode: "share" } | { mode: "title" } | { mode: "sector"; sector: Sector };

function initialTitleCollapsed() {
  try {
    const preference = localStorage.getItem(titlePreferenceKey);
    if (preference === "true" || preference === "false") return preference === "true";
  } catch {
    // The title can still be toggled when browser storage is unavailable.
  }
  return matchMedia("(max-width: 600px) and (orientation: portrait)").matches;
}

function AtlasApp() {
  const [atlas, setAtlas] = createSignal<Atlas>();
  const [selected, setSelected] = createSignal(view === "gm" ? "E4" : "D4");
  const [titleCollapsed, setTitleCollapsed] = createSignal(initialTitleCollapsed());
  const [connection, setConnection] = createSignal<Connection>("connecting");
  const [loadError, setLoadError] = createSignal("");
  const [pings, setPings] = createSignal<SectorPing[]>([]);
  const [pingCoolingDown, setPingCoolingDown] = createSignal(false);
  const [actionError, setActionError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [edit, setEdit] = createSignal<EditState>({ mode: "share" });
  const [copied, setCopied] = createSignal(false);
  const [notice, setNotice] = createSignal("");
  const [dialogError, setDialogError] = createSignal("");
  let dialog!: HTMLDialogElement;
  let socket: ReturnType<ReturnType<typeof liveClient>["live"]["subscribe"]> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let pingCooldownTimer: ReturnType<typeof setTimeout> | undefined;
  const pingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let stopped = false;
  let attempts = 0;

  const editingSector = createMemo(() => {
    const state = edit();
    return state.mode === "sector" ? state.sector : undefined;
  });
  const selectedSector = createMemo(() => atlas()?.sectors.find((sector) => sector.id === selected()));
  const playerUrl = () => `${location.origin}/play/${atlas()?.id ?? ""}`;
  const connectionText = () => ({ connecting: "Connecting", live: "Live", reconnecting: "Reconnecting" })[connection()];
  const titleToggleLabel = () => titleCollapsed() ? "Expand title" : "Collapse title";

  function toggleTitle() {
    const collapsed = !titleCollapsed();
    setTitleCollapsed(collapsed);
    try { localStorage.setItem(titlePreferenceKey, String(collapsed)); } catch {}
  }

  function applySnapshot(snapshot: Atlas) {
    setAtlas((current) => {
      if (current && current.revision >= snapshot.revision) return current;
      if (view === "gm" && current?.title !== snapshot.title) rememberCampaign(snapshot);
      return snapshot;
    });
  }

  function receivePing(ping: SectorPing) {
    setPings((current) => [...current.filter(({ sender }) => sender !== ping.sender), ping]);
    clearTimeout(pingTimers.get(ping.sender));
    pingTimers.set(ping.sender, setTimeout(() => {
      pingTimers.delete(ping.sender);
      setPings((current) => current.filter(({ sender }) => sender !== ping.sender));
    }, PING_DURATION_MS));
  }

  function pingSector() {
    if (view !== "player" || socket?.ws.readyState !== WebSocket.OPEN || pingCoolingDown()) return;
    socket.send({ sector: selected() });
    setPingCoolingDown(true);
    // Let the server's cooldown elapse even if the previous message took longer to arrive.
    pingCooldownTimer = setTimeout(() => setPingCoolingDown(false), PING_COOLDOWN_MS + 250);
  }

  function connect(id: string) {
    if (stopped) return;
    const next = liveClient({ id }).live.subscribe({ query: { view } });
    socket = next;
    next.subscribe(({ data }) => {
      if (socket !== next || stopped || !data || typeof data !== "object") return;
      if ("type" in data && data.type === "ping") {
        receivePing(data as SectorPing);
        return;
      }
      if (!("sectors" in data)) return;
      applySnapshot(data as Atlas);
      attempts = 0;
      setConnection("live");
    });
    next.on("close", () => {
      if (socket !== next || stopped) return;
      setConnection("reconnecting");
      retry = setTimeout(() => connect(id), Math.min(12_000, 750 * 2 ** attempts++));
    });
  }

  async function load(create = false) {
    setLoadError("");
    if (location.pathname !== "/" && !route) {
      setLoadError("This campaign link is invalid.");
      return;
    }
    const id = create ? undefined : route?.[2] ?? storedCampaign();
    try {
      const result = id
        ? await client({ id }).get({ query: { view } })
        : await client.post();
      if (stopped) return;
      if (result.error || !result.data) {
        setLoadError(errorMessage(result.error, "The campaign could not load. Try again in a moment."));
        return;
      }
      const current = result.data;
      if (view === "gm") {
        history.replaceState(null, "", `/gm/${current.id}`);
      }
      const initial = view === "gm" && current.source === "northern-reach" && containsSector(current.grid, "E4")
        ? "E4"
        : current.party ?? current.ark;
      setSelected(initial);
      applySnapshot(current);
      connect(current.id);
    } catch {
      if (!stopped) setLoadError("The atlas server is unreachable. Check your connection and try again.");
    }
  }

  function notify(message: string) {
    clearTimeout(noticeTimer);
    setNotice(message);
    noticeTimer = setTimeout(() => setNotice(""), 3600);
  }

  async function mutate(
    operation: () => Promise<{ data: Atlas | null; error: unknown }>,
    message: string,
    inDialog = false,
  ) {
    if (busy()) return;
    setBusy(true);
    setActionError("");
    setDialogError("");
    const failure = inDialog ? setDialogError : setActionError;
    try {
      const result = await operation();
      if (!result.data || result.error) {
        failure(errorMessage(result.error, "The change could not be saved. Try again."));
        return;
      }
      applySnapshot(result.data);
      if (inDialog) dialog.close();
      notify(message);
    } catch {
      failure("The change could not be saved. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function sectorChange(id: string, update: SectorUpdate, message: string, inDialog = false) {
    const current = atlas();
    if (current) void mutate(() => client({ id: current.id }).sectors({ sector: id }).patch(update), message, inDialog);
  }

  function campaignChange(update: { title?: string; party?: string | null; ark?: string }, message: string, inDialog = false) {
    const current = atlas();
    if (current) void mutate(() => client({ id: current.id }).patch(update), message, inDialog);
  }

  function changeVisibility(visibility: Visibility) {
    const messages = { hidden: "Sector hidden.", revealed: "Sector revealed.", explored: "Sector marked explored." };
    sectorChange(selected(), { visibility }, messages[visibility]);
  }

  function moveParty() {
    const here = atlas()?.party === selected();
    campaignChange({ party: here ? null : selected() }, here ? "Party marker removed." : `Party moved to ${selected()}.`);
  }

  function moveArk() {
    const id = selected();
    campaignChange({ ark: id }, `Ark moved to ${id}.`);
  }

  function toggleExpeditionPin() {
    const id = selected();
    const pinned = !atlas()?.expeditionPins.includes(id);
    sectorChange(id, { pinned }, pinned ? `Sector ${id} pinned for the expedition.` : `Pin removed from ${id}.`);
  }

  function openDialog(state: EditState) {
    setEdit(state);
    setCopied(false);
    setDialogError("");
    dialog.showModal();
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(playerUrl());
      setCopied(true);
      setDialogError("");
    } catch {
      dialog.querySelector("input")?.select();
      setDialogError("The link is selected. Use your device’s copy command.");
    }
  }

  function saveEdit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault();
    const current = edit();
    const data = new FormData(event.currentTarget);
    if (current.mode === "title") {
      const title = String(data.get("title") ?? "").trim();
      if (!title) return void setDialogError("Enter a campaign name.");
      campaignChange({ title }, "Campaign renamed.", true);
    }
    if (current.mode === "sector") {
      const fields = {
        name: String(data.get("name") ?? "").trim(),
        terrain: data.get("terrain") as Sector["terrain"],
        rot: data.get("rot") as Sector["rot"],
        description: String(data.get("description") ?? "").trim(),
        gmNotes: String(data.get("gmNotes") ?? "").trim(),
      };
      const changes = Object.fromEntries(
        Object.entries(fields).filter(([field, value]) => (current.sector[field as keyof typeof fields] ?? "") !== value),
      ) as SectorUpdate;
      if (!Object.keys(changes).length) return dialog.close();
      sectorChange(current.sector.id, changes, "Sector details saved.", true);
    }
  }

  onCleanup(() => {
    stopped = true;
    clearTimeout(retry);
    clearTimeout(noticeTimer);
    clearTimeout(pingCooldownTimer);
    for (const timer of pingTimers.values()) clearTimeout(timer);
    socket?.close();
  });
  queueMicrotask(() => { if (!stopped) void load(); });

  return (
    <>
      <AppHeader>
        <Show when={atlas()}>
          <div class="header-actions flex items-center gap-2">
            <span class={`live-indicator ${connection()}`} role="status">
              <i aria-hidden="true" /><span class="connection-label">{connectionText()}</span>
            </span>
            <Show when={view === "gm"} fallback={<span class="view-label">Player view</span>}>
              <a class="button secondary-button new-map-link" href="/create" aria-label="New map">
                <Icon name="plus" size={17} /><span>New map</span>
              </a>
              <a class="button secondary-button player-link" href={playerUrl()} target="_blank" rel="noopener noreferrer" aria-label="Open player view in a new tab">
                <Icon name="eye" size={17} /><span>Player view</span>
              </a>
              <button class="button primary-button share-button" type="button" aria-label="Share map" onClick={() => openDialog({ mode: "share" })}>
                <Icon name="link" size={17} /><span>Share map</span>
              </button>
            </Show>
          </div>
        </Show>
      </AppHeader>

      <main class={`app-shell main-shell atlas-shell${atlas() && titleCollapsed() ? " title-collapsed" : ""}`}>
        <Show when={atlas()} fallback={
          <div class="load-panel" aria-live="polite">
            <Show when={loadError()} fallback={<p>Opening the atlas…</p>}>
              <h1>Atlas unavailable</h1><p>{loadError()}</p>
              <Show when={!route}>
                <button class="button primary-button" type="button" onClick={() => void load(true)}>Create a campaign</button>
              </Show>
              <Show when={route}>
                <button class="button secondary-button" type="button" onClick={() => void load()}>Try again</button>
              </Show>
            </Show>
          </div>
        }>{(current) => (
          <>
            <div id="campaign-heading" class="campaign-head" hidden={titleCollapsed()}>
              <div class="campaign-title flex min-w-0 items-center gap-2 sm:gap-3">
                <h1>{current().title}</h1>
                <Show when={view === "gm"}>
                  <button class="icon-button title-edit" type="button" aria-label="Rename campaign" title="Rename campaign"
                    onClick={() => openDialog({ mode: "title" })}><Icon name="edit" size={17} /></button>
                </Show>
              </div>
            </div>

            <div class="atlas-layout">
              <ZoneMap atlas={current()} view={view} selected={selected()} onSelect={(id) => { setSelected(id); setActionError(""); }}
                pings={pings()} onPing={view === "player" ? pingSector : undefined}
                pingDisabled={connection() !== "live" || pingCoolingDown()}
                titleControl={
                  <button class="icon-button title-toggle" type="button" aria-controls="campaign-heading"
                    aria-expanded={titleCollapsed() ? "false" : "true"} aria-label={titleToggleLabel()}
                    title={titleToggleLabel()} onClick={toggleTitle}>
                    <Icon name="chevron" size={18} />
                  </button>
                } />
              <aside class="atlas-sidebar flex min-w-0 flex-col gap-4">
                <SectorPanel id={selected()} sector={selectedSector()} view={view} busy={busy()}
                  party={current().party === selected()} ark={current().ark === selected()} expedition={current().expeditionPins.includes(selected())}
                  onVisibility={changeVisibility} onEdit={(sector) => openDialog({ mode: "sector", sector })}
                  onParty={moveParty} onArk={moveArk} onPin={toggleExpeditionPin} />
                <Show when={actionError()}><p class="action-error" role="alert">{actionError()}</p></Show>
                <ProgressPanel atlas={current()} />
              </aside>
            </div>
            <footer class="app-footer">Unofficial map tool for Mutant: Year Zero</footer>

            <dialog ref={dialog} class="atlas-dialog" aria-labelledby="atlas-dialog-title" onCancel={(event) => { if (busy()) event.preventDefault(); }}>
              <div class="dialog-head flex items-center justify-between gap-4">
                <h2 id="atlas-dialog-title">{edit().mode === "share" ? "Share map" : edit().mode === "title" ? "Rename campaign" : "Edit sector"}</h2>
                <button class="icon-button" type="button" aria-label="Close dialog" disabled={busy()} onClick={() => dialog.close()}><Icon name="close" /></button>
              </div>
              <Show when={edit().mode === "share"} fallback={
                <form onSubmit={saveEdit}>
                  <Show when={edit().mode === "title"} fallback={
                    <Show when={editingSector()} keyed>{(sector) => (
                      <div class="editor-fields">
                        <label>Sector name <input name="name" value={sector.name} maxlength="70" placeholder={`Sector ${sector.id}`} /></label>
                        <div class="editor-row">
                          <label>Terrain <select name="terrain"><For each={TERRAINS}>{(value) => <option value={value} selected={value === sector.terrain}>{value}</option>}</For></select></label>
                          <label>Rot level <select name="rot"><For each={ROT_LEVELS}>{(value) => <option value={value} selected={value === sector.rot}>{value}</option>}</For></select></label>
                        </div>
                        <label>Field notes <textarea name="description" rows="3" maxlength="1800" value={sector.description} /></label>
                        <label>GM notes <textarea name="gmNotes" rows="3" maxlength="2400" value={sector.gmNotes ?? ""} /></label>
                      </div>
                    )}</Show>
                  }>
                    <label class="editor-fields">Campaign name <input name="title" required maxlength="80" value={current().title} /></label>
                  </Show>
                  <Show when={dialogError()}><p class="action-error" role="alert">{dialogError()}</p></Show>
                  <div class="dialog-actions">
                    <button class="button secondary-button" type="button" disabled={busy()} onClick={() => dialog.close()}>Cancel</button>
                    <button class="button primary-button" type="submit" disabled={busy()}>{busy() ? "Saving…" : "Save changes"}</button>
                  </div>
                </form>
              }>
                <p class="share-description">Anyone with this link can follow the revealed map and send pings.</p>
                <label class="editor-fields">Player link <input type="url" value={playerUrl()} readonly onFocus={(event) => event.currentTarget.select()} /></label>
                <Show when={dialogError()}><p class="action-error" role="alert">{dialogError()}</p></Show>
                <div class="dialog-actions">
                  <button class="button primary-button" type="button" onClick={copyInvite}>
                    <Icon name={copied() ? "check" : "copy"} size={17} /> {copied() ? "Copied" : "Copy link"}
                  </button>
                </div>
              </Show>
            </dialog>
          </>
        )}</Show>
      </main>
      <div class="toast-container" aria-live="polite">
        <Show when={notice()}><div class="toast"><Icon name="check" size={17} />{notice()}</div></Show>
      </div>
    </>
  );
}

render(() => /^\/create\/?$/.test(location.pathname) ? <MapCreator /> : <AtlasApp />, document.getElementById("app")!);
