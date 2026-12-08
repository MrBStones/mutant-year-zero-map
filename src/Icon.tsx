const paths = {
  ark: "M3 11 12 4l9 7v9H3Z M9 20v-6h6v6 M7 10h10",
  flag: "M5 21V4 M5 5c2.5-2 5-2 7.5 0s5 2 7.5 0v9c-2.5 2-5 2-7.5 0s-5-2-7.5 0",
  ping: "M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  link: "M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-1.7 1.7 M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  eye: "M2 12s3.7-6 10-6 10 6 10 6-3.7 6-10 6S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  eyeOff: "m3 3 18 18 M10.1 6.2A11 11 0 0 1 12 6c6.3 0 10 6 10 6a14 14 0 0 1-3.3 3.5 M6.4 7.7A15 15 0 0 0 2 12s3.7 6 10 6c1.5 0 2.9-.3 4.1-.8",
  layers: "m12 3 9 5-9 5-9-5 9-5Z M3 12l9 5 9-5 M3 16l9 5 9-5",
  plus: "M12 5v14 M5 12h14",
  minus: "M5 12h14",
  fit: "M8 3H5a2 2 0 0 0-2 2v3 M16 3h3a2 2 0 0 1 2 2v3 M21 16v3a2 2 0 0 1-2 2h-3 M3 16v3a2 2 0 0 0 2 2h3",
  lock: "M6 10V7a6 6 0 1 1 12 0v3 M4 10h16v11H4Z M12 14v3",
  edit: "m14 6 4 4 M4 20l4-1 12-12-4-4L4 15Z",
  check: "m5 12 4 4L19 6",
  close: "m6 6 12 12 M18 6 6 18",
  copy: "M8 8h12v13H8Z M16 8V3H4v13h4",
  chevron: "m9 18 6-6-6-6",
} as const;

type IconName = keyof typeof paths;

export function Icon(props: { name: IconName; size?: number }) {
  return (
    <svg width={props.size ?? 18} height={props.size ?? 18} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true">
      <path d={paths[props.name]} />
    </svg>
  );
}
