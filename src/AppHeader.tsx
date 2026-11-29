import type { JSX } from "@solidjs/web";

export function AppHeader(props: { children?: JSX.Element }) {
  return (
    <header class="app-header">
      <div class="app-shell header-inner flex items-center justify-between gap-4">
        <div class="brand flex min-w-0 items-center gap-3">
          <img src="/mark.svg" alt="" width="36" height="36" />
          <span class="brand-name">ZONE ATLAS</span>
          <span class="brand-game">Mutant: Year Zero</span>
        </div>
        {props.children}
      </div>
    </header>
  );
}
