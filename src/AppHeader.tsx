import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";

export function AppHeader(props: { campaignTitle?: string; titleAction?: JSX.Element; children?: JSX.Element }) {
  return (
    <header class="app-header">
      <div class="app-shell header-inner flex items-center justify-between gap-2">
        <Show when={props.campaignTitle} fallback={<span class="header-title">Zone Atlas</span>}>{(title) => (
          <div class="flex min-w-0 items-center gap-1">
            <h1 class="header-title">{title()}</h1>
            {props.titleAction}
          </div>
        )}</Show>
        {props.children}
      </div>
    </header>
  );
}
