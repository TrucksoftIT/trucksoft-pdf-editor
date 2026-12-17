import { cssRgb, type Rgb } from '../lib/color';

interface Props<K extends string> {
  palette: Record<K, Rgb>;
  value: K;
  onChange: (key: K) => void;
}

// "darkBlue" -> "Dark blue", used as the accessible name.
export const colorLabel = (key: string) => key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

export function ColorPicker<K extends string>({ palette, value, onChange }: Props<K>) {
  return (
    <div className="swatches" role="group" aria-label="Colour">
      {(Object.keys(palette) as K[]).map((key) => (
        <button
          key={key}
          type="button"
          className="swatch"
          aria-label={colorLabel(key)}
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          // Keeps focus where it is, so picking a colour never blurs (and so commits) a text draft.
          onMouseDown={(e) => e.preventDefault()}
        >
          <span style={{ background: cssRgb(palette[key]) }} />
        </button>
      ))}
    </div>
  );
}
