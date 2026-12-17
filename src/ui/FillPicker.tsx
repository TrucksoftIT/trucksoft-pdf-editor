import { useId } from 'react';
import { PEN_RGB, type PenColor } from '../model/types';
import { cssRgb } from '../lib/color';
import { colorLabel } from './ColorPicker';

interface Props {
  value: PenColor | null;
  onChange: (fill: PenColor | null) => void;
}

const CHOICES: (PenColor | null)[] = [null, ...(Object.keys(PEN_RGB) as PenColor[])];

// A box's fill: "No fill" or one of the pen colours, painted solid under the outline.
export function FillPicker({ value, onChange }: Props) {
  const id = useId();
  return (
    <div className="swatches fills" role="group" aria-labelledby={id}>
      <span className="fill-label" id={id}>Fill</span>
      {CHOICES.map((key) => {
        const name = key ? `Fill: ${colorLabel(key)}` : 'No fill';
        return (
          <span className="tipwrap" key={key ?? 'none'}>
            <button
              type="button"
              className={'swatch' + (key ? '' : ' no-fill')}
              aria-label={name}
              aria-pressed={key === value}
              onClick={() => onChange(key)}
              // Keeps focus where it is, as the colour picker does.
              onMouseDown={(e) => e.preventDefault()}
            >
              <span style={key ? { background: cssRgb(PEN_RGB[key]) } : undefined} />
            </button>
            <span className="tip" role="tooltip">{name}</span>
          </span>
        );
      })}
    </div>
  );
}
