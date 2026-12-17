interface Props {
  widths: number[];
  value: number;
  onChange: (width: number) => void;
}

// Unit-free on purpose: the caller says what the numbers mean (pen points, marker points).
export function WidthPicker({ widths, value, onChange }: Props) {
  return (
    <div className="widths" role="group" aria-label="Thickness">
      {widths.map((w) => (
        <button key={w} type="button" className="width-btn" aria-label={`Thickness ${w}`} aria-pressed={w === value} onClick={() => onChange(w)}>
          <span style={{ height: Math.min(w, 12) }} />
        </button>
      ))}
    </div>
  );
}
