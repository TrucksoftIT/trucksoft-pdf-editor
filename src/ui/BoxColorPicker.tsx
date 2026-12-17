import { useId } from 'react';
import { BOX_RGB, type BoxColor } from '../model/types';
import { cssRgb } from '../lib/color';
import { colorLabel } from './ColorPicker';

interface Props {
  // "Outline" or "Fill": names the group and each swatch ("Outline: White", "No fill").
  part: 'Outline' | 'Fill';
  value: BoxColor | null;
  onChange: (c: BoxColor | null) => void;
  // Shown after the group; used for a box's outline, which leads the options.
  className?: string;
}

const CHOICES: (BoxColor | null)[] = [null, 'white', ...(Object.keys(BOX_RGB) as BoxColor[]).filter((k) => k !== 'white')];

// One of a box's two colours: "No outline"/"No fill", White, or a pen colour. Boxes are the only
// place white is offered.
export function BoxColorPicker({ part, value, onChange, className }: Props) {
  const id = useId();
  const none = part === 'Outline' ? 'No outline' : 'No fill';
  return (
    <div className={'swatches ' + (className ?? '')} role="group" aria-labelledby={id}>
      <span className="fill-label" id={id}>{part}</span>
      {CHOICES.map((key) => {
        const name = key ? `${part}: ${colorLabel(key)}` : none;
        return (
          <span className="tipwrap" key={key ?? 'none'}>
            <button
              type="button"
              className={'swatch' + (key === null ? ' no-fill' : key === 'white' ? ' white' : '')}
              aria-label={name}
              aria-pressed={key === value}
              onClick={() => onChange(key)}
              // Keeps focus where it is, as the colour picker does.
              onMouseDown={(e) => e.preventDefault()}
            >
              <span style={key ? { background: cssRgb(BOX_RGB[key]) } : undefined} />
            </button>
            <span className="tip" role="tooltip">{name}</span>
          </span>
        );
      })}
    </div>
  );
}
