import { Show } from "solid-js";
import { Icon } from "./Icon";
import { type Atlas, type Sector, type View, type Visibility } from "./model";

const statusText: Record<Visibility, string> = {
  hidden: "Uncharted", revealed: "Revealed", explored: "Explored",
};

function SectorBadges(props: { ark: boolean; expedition: boolean; party: boolean }) {
  return (
    <Show when={props.ark || props.expedition || props.party}>
      <div class="sector-markers">
        <Show when={props.ark}><span class="ark-label"><Icon name="ark" size={15} /> Ark</span></Show>
        <Show when={props.expedition}><span class="expedition-label"><Icon name="flag" size={15} /> Expedition pin</span></Show>
        <Show when={props.party}><span class="party-label"><i /> Party is here</span></Show>
      </div>
    </Show>
  );
}

export function SectorPanel(props: {
  id: string; sector?: Sector; view: View; party: boolean; ark: boolean; expedition: boolean; busy: boolean;
  onVisibility: (visibility: Visibility) => void; onEdit: (sector: Sector) => void;
  onParty: () => void; onArk: () => void; onPin: () => void;
}) {
  return (
    <section class="panel sector-panel" aria-label="Sector details">
      <div class="panel-head flex items-center justify-between gap-2">
        <h2>Sector {props.id}</h2>
        <Show when={props.view === "gm" && props.sector}>{(sector) => (
          <button class="icon-button" type="button" aria-label="Edit sector details" title="Edit sector details"
            onClick={() => props.onEdit(sector())}><Icon name="edit" size={16} /></button>
        )}</Show>
      </div>
      <Show when={props.sector} fallback={
        <div class="panel-body">
          <p class="sector-status status-hidden">Uncharted</p>
          <SectorBadges ark={props.ark} expedition={props.expedition} party={props.party} />
        </div>
      }>{(area) => (
        <div class="panel-body">
          <p class={`sector-status status-${area().visibility}`}>{statusText[area().visibility]}</p>
          <Show when={area().name}><h3>{area().name}</h3></Show>
          <SectorBadges ark={props.ark} expedition={props.expedition} party={props.party} />
          <dl class="sector-facts">
            <div><dt>Terrain</dt><dd>{area().terrain}</dd></div>
            <div><dt>Rot level</dt><dd class={`rot-${area().rot.toLowerCase()}`}>{area().rot}</dd></div>
          </dl>
          <Show when={area().description}>
            <div class="sector-description">
              <h4>Field notes</h4>
              <p>{area().description}</p>
            </div>
          </Show>
          <Show when={props.view === "gm"}>
            <Show when={area().gmNotes}>
              <div class="gm-notes"><h4><Icon name="lock" size={13} /> GM notes</h4><p>{area().gmNotes}</p></div>
            </Show>
            <div class="sector-actions">
              <Show when={area().visibility === "hidden"} fallback={
                <div class="visibility-actions">
                  <button class="button primary-button" type="button" disabled={props.busy}
                    onClick={() => props.onVisibility(area().visibility === "explored" ? "revealed" : "explored")}>
                    {area().visibility === "explored" ? "Mark revealed" : "Mark explored"}
                  </button>
                  <button class="icon-button secondary-button" type="button" disabled={props.busy}
                    aria-label="Hide sector" title="Hide sector" onClick={() => props.onVisibility("hidden")}>
                    <Icon name="eyeOff" size={18} />
                  </button>
                </div>
              }>
                <button class="button primary-button w-full" type="button" disabled={props.busy}
                  onClick={() => props.onVisibility("revealed")}>Reveal sector</button>
              </Show>
              <button class="button secondary-button w-full" type="button" disabled={props.busy}
                title={area().visibility === "hidden" ? "Moving here also reveals this sector" : undefined}
                onClick={props.onParty}>
                {props.party ? "Remove party marker" : "Move party here"}
              </button>
              <div class="marker-actions">
                <button class="button secondary-button ark-label" type="button" disabled={props.busy || props.ark}
                  onClick={props.onArk}><Icon name="ark" size={16} /> Set Ark here</button>
                <button class="button secondary-button expedition-label" type="button" disabled={props.busy}
                  aria-pressed={props.expedition ? "true" : "false"} onClick={props.onPin}>
                  <Icon name="flag" size={16} /> {props.expedition ? "Unpin sector" : "Pin sector"}
                </button>
              </div>
            </div>
          </Show>
        </div>
      )}</Show>
    </section>
  );
}

export function ProgressPanel(props: { atlas: Atlas }) {
  const explored = () => props.atlas.sectors.filter((sector) => sector.visibility === "explored").length;
  const revealed = () => props.atlas.sectors.filter((sector) => sector.visibility === "revealed").length;
  const discovered = () => explored() + revealed();
  const total = () => props.atlas.grid.columns * props.atlas.grid.rows;
  return (
    <section class="panel progress-panel" aria-label="Zone progress">
      <div class="progress-title flex items-center justify-between gap-2"><h2>Zone progress</h2><span>{Math.round(discovered() / total() * 100)}%</span></div>
      <div class="progress-track" role="progressbar" aria-label="Discovered sectors" aria-valuenow={discovered()} aria-valuemax={total()}>
        <div class="progress-explored" style={{ width: `${explored() / total() * 100}%` }} />
        <div class="progress-revealed" style={{ width: `${revealed() / total() * 100}%` }} />
      </div>
      <div class="progress-count flex justify-between gap-2"><span>{discovered()} of {total()} discovered</span><span>{explored()} explored</span></div>
    </section>
  );
}
