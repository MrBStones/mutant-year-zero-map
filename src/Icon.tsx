const paths = {
  ark: "M3 11 12 4l9 7v9H3Z M9 20v-6h6v6 M7 10h10",
  flag: "M5 21V4 M5 5c2.5-2 5-2 7.5 0s5 2 7.5 0v9c-2.5 2-5 2-7.5 0s-5-2-7.5 0",
  image: "M3 4h18v16H3Z M3 16l5-5 4 4 3-3 6 6 M16 9h.01",
  grid: "M4 4h16v16H4Z M4 12h16 M12 4v16",
  compass: "M12 2 22 12 12 22 2 12Z M12 5l3 7-3 7-3-7Z M5.5 12h13",
  map: "m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z M9 3v15 M15 6v15",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M22 21v-2a4 4 0 0 0-3-3.9 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M17 3.2a4 4 0 0 1 0 7.6",
  link: "M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-1.7 1.7 M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  eye: "M2 12s3.7-6 10-6 10 6 10 6-3.7 6-10 6S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  eyeOff: "m3 3 18 18 M10.1 6.2A11 11 0 0 1 12 6c6.3 0 10 6 10 6a14 14 0 0 1-3.3 3.5 M6.4 7.7A15 15 0 0 0 2 12s3.7 6 10 6c1.5 0 2.9-.3 4.1-.8",
  layers: "m12 3 9 5-9 5-9-5 9-5Z M3 12l9 5 9-5 M3 16l9 5 9-5",
  plus: "M12 5v14 M5 12h14",
  minus: "M5 12h14",
  fit: "M8 3H5a2 2 0 0 0-2 2v3 M16 3h3a2 2 0 0 1 2 2v3 M21 16v3a2 2 0 0 1-2 2h-3 M3 16v3a2 2 0 0 0 2 2h3",
  pin: "M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 0 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  ruins: "M3 21h18 M4 21V9h5v12 M9 13h5V4h6v17 M6 12h1 M6 16h1 M16 8h2 M16 12h2 M16 16h2",
  trees: "m16 3-5 7h3l-5 6h14l-5-6h3l-5-7Z M16 16v5 M6 6l-4 6h2l-3 5h6 M5 17v4",
  water: "M2 6c2.5 0 2.5 2 5 2s2.5-2 5-2 2.5 2 5 2 2.5-2 5-2 M2 11c2.5 0 2.5 2 5 2s2.5-2 5-2 2.5 2 5 2 2.5-2 5-2 M2 16c2.5 0 2.5 2 5 2s2.5-2 5-2 2.5 2 5 2 2.5-2 5-2",
  hills: "m2 18 6-9 4 6 4-9 6 12Z",
  hazard: "M12 2v5 M12 17v5 M3.3 7l4.4 2.5 M16.3 14.5l4.4 2.5 M3.3 17l4.4-2.5 M16.3 9.5l4.4-2.5 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  note: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z M14 3v6h6 M8 13h8 M8 17h6",
  lock: "M6 10V7a6 6 0 1 1 12 0v3 M4 10h16v11H4Z M12 14v3",
  edit: "m14 6 4 4 M4 20l4-1 12-12-4-4L4 15Z",
  check: "m5 12 4 4L19 6",
  close: "m6 6 12 12 M18 6 6 18",
  copy: "M8 8h12v13H8Z M16 8V3H4v13h4",
  radio: "M8.5 8.5a5 5 0 0 0 0 7 M15.5 8.5a5 5 0 0 1 0 7 M5 5a10 10 0 0 0 0 14 M19 5a10 10 0 0 1 0 14",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M9 9a3 3 0 0 1 6 0c0 2-3 2.5-3 4 M12 17h.01",
  chevron: "m9 18 6-6-6-6",
} as const;

export type IconName = keyof typeof paths;

export function Icon(props: { name: IconName; size?: number; class?: string }) {
  return (
    <svg class={props.class} width={props.size ?? 18} height={props.size ?? 18} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true">
      <path d={paths[props.name]} />
      {props.name === "radio" && <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />}
    </svg>
  );
}
