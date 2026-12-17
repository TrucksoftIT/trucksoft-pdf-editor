import { useEffect, useRef } from 'react';
import { PEN_RGB, TEXT_SIZES, type PenColor } from '../model/types';
import { cssRgb } from '../lib/color';
import { ColorPicker } from './ColorPicker';
import { FONT_FAMILY } from './ItemView';

export type Draft = {
  page: number;
  x: number;
  baselineY: number;
  fontSize: number;
  color: PenColor;
  text: string;
  // Set when editing an existing item instead of creating one.
  editId?: string;
  // Once the user picks a size themselves, a late snap result must not overwrite it.
  sizeTouched?: boolean;
};

interface Props {
  draft: Draft;
  zoom: number;
  pageWidth: number; // view points, to keep the option panel on the page
  onChange: (patch: Partial<Draft>) => void;
  onCommit: () => void;
  onCancel: () => void;
}

// Noto Sans vertical metrics (hhea ascender 1069/1000): with line-height equal to the content area the
// text baseline sits this far below the input's top edge, so the draft lines up with the final text.
const ASCENT = 1.069;
const CONTENT_HEIGHT = 1.362;
const PANEL_WIDTH = 280;

export function TextDraft({ draft, zoom, pageWidth, onChange, onCommit, onCancel }: Props) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const px = draft.fontSize * zoom;
  const left = draft.x * zoom;
  const sizes = TEXT_SIZES.includes(draft.fontSize) ? TEXT_SIZES : [...TEXT_SIZES, draft.fontSize].sort((a, b) => a - b);
  // The panel is ~280 px wide; slide it left rather than let it run off the page edge.
  const shift = Math.min(0, pageWidth * zoom - left - PANEL_WIDTH);

  return (
    <div
      className="draft"
      style={{ left, top: (draft.baselineY - ASCENT * draft.fontSize) * zoom }}
      onBlur={(e) => {
        // Focus moving to the size menu is not "done"; only leaving the whole draft is.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onCommit();
      }}
    >
      <input
        ref={input}
        type="text"
        aria-label="Text"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={draft.text}
        // Single line only: pasted line breaks would otherwise produce multi-line items. The font has
        // no tab glyph, so a pasted tab would be dropped from the PDF; both become spaces.
        onChange={(e) => onChange({ text: e.target.value.replace(/[\r\n]+/g, ' ').replace(/\t/g, ' ') })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onCommit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
        style={{
          fontFamily: FONT_FAMILY,
          fontKerning: 'none', // as the placed text and the PDF: pdf-lib does not kern
          fontSize: px,
          lineHeight: `${CONTENT_HEIGHT * px}px`,
          height: CONTENT_HEIGHT * px,
          width: `${Math.max(draft.text.length, 6) + 1}ch`,
          color: cssRgb(PEN_RGB[draft.color]),
        }}
      />
      <div className="draft-panel" style={{ width: PANEL_WIDTH, transform: `translateX(${shift}px)` }}>
        <select aria-label="Size" value={draft.fontSize} onChange={(e) => onChange({ fontSize: Number(e.target.value), sizeTouched: true })}>
          {sizes.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <ColorPicker palette={PEN_RGB} value={draft.color} onChange={(color) => onChange({ color })} />
      </div>
    </div>
  );
}
