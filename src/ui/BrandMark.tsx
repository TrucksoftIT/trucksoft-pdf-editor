// The dot cluster from the TruckSoft logo's orb, drawn here rather than copied from the wordmark.
// public/favicon.svg carries the same dots; keep the two in step.
export const BRAND_DOTS: { cx: number; cy: number; r: number; fill: string }[] = [
  { cx: 15, cy: 9, r: 5, fill: '#E53935' },
  { cx: 19, cy: 15, r: 4.5, fill: '#F57C00' },
  { cx: 12, cy: 17, r: 4, fill: '#FDD835' },
  { cx: 7, cy: 11, r: 2.6, fill: '#29A3DD' },
  { cx: 9, cy: 5, r: 1.8, fill: '#1170B8' },
  { cx: 21, cy: 5, r: 1.4, fill: '#E53935' },
  { cx: 6, cy: 20, r: 1.6, fill: '#FDD835' },
];

export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 26 26" aria-hidden="true" focusable="false">
      {BRAND_DOTS.map((d, i) => (
        <circle key={i} cx={d.cx} cy={d.cy} r={d.r} fill={d.fill} />
      ))}
    </svg>
  );
}

// The mark and the product name, as on the top bar and the open screen.
export function Brand({ size }: { size?: number }) {
  return (
    <span className="brand">
      <BrandMark size={size} />
      <span className="brand-name">PDF Editor</span>
    </span>
  );
}
