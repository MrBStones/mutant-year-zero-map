import type { JSX } from "@solidjs/web";

export function AppHeader(props: { children?: JSX.Element }) {
  return (
    <header class="app-header">
      <div class="app-shell header-inner flex items-center justify-between gap-2">
        <span class="brand-name">Zone Atlas</span>
        {props.children}
      </div>
    </header>
  );
}
