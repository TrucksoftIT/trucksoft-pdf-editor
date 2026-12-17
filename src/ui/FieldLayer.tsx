import { useState } from 'react';
import type { Dispatch } from 'react';
import type { Action } from '../model/history';
import type { FieldValue } from '../model/types';
import type { FormField } from '../pdf/forms';
import { FONT_FAMILY } from './ItemView';

interface Props {
  fields: FormField[]; // this page's widgets
  values: Record<string, FieldValue>; // edits; a name absent here still shows the PDF's own value
  zoom: number;
  dispatch: Dispatch<Action>;
  onSignField: (field: FormField) => void;
}

// The exporter flattens a filled field with this font at exactly f.fontSize and no kerning, so the
// input previews the saved result.
const fieldFont = (f: FormField, zoom: number) => ({ fontFamily: FONT_FAMILY, fontSize: f.fontSize * zoom, fontKerning: 'none' as const });

function TextInput({ field, value, zoom, dispatch }: { field: FormField; value: string; zoom: number; dispatch: Dispatch<Action> }) {
  // Typing stays local and is committed on blur/Enter, so one edit is one undo step, not one per key.
  const [local, setLocal] = useState<string | null>(null);
  const commit = () => {
    if (local !== null) dispatch({ type: 'setField', name: field.name, value: local });
    setLocal(null);
  };
  return (
    <input
      type="text"
      aria-label={field.name}
      data-field={field.name}
      value={local ?? value}
      maxLength={field.maxLen}
      // The font has no tab glyph, so a pasted tab would be dropped from the PDF; it becomes a space.
      onChange={(e) => setLocal(e.target.value.replace(/\t/g, ' '))}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      style={fieldFont(field, zoom)}
    />
  );
}

export function FieldLayer({ fields, values, zoom, dispatch, onSignField }: Props) {
  return (
    <div className="field-layer">
      {fields.map((f, i) => {
        const value = f.name in values ? values[f.name] : f.value;
        const style = { left: f.rect.x * zoom, top: f.rect.y * zoom, width: f.rect.w * zoom, height: f.rect.h * zoom };
        // The same name can appear on several widgets; they share one value in state.
        const key = `${f.name}:${i}`;
        switch (f.type) {
          case 'text':
            return (
              <div key={key} className="field" style={style}>
                <TextInput field={f} value={String(value)} zoom={zoom} dispatch={dispatch} />
              </div>
            );
          case 'checkbox':
            return (
              <div key={key} className="field field-check" style={style}>
                <input
                  type="checkbox"
                  aria-label={f.name}
                  data-field={f.name}
                  checked={value === true}
                  onChange={(e) => dispatch({ type: 'setField', name: f.name, value: e.target.checked })}
                />
              </div>
            );
          case 'dropdown':
            return (
              <div key={key} className="field" style={style}>
                <select
                  aria-label={f.name}
                  data-field={f.name}
                  value={String(value)}
                  onChange={(e) => dispatch({ type: 'setField', name: f.name, value: e.target.value })}
                  style={fieldFont(f, zoom)}
                >
                  <option value="" />
                  {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            );
          case 'signature':
            return (
              <div key={key} className="field" style={style}>
                <button type="button" className="sign-here" onClick={() => onSignField(f)}>Sign here</button>
              </div>
            );
          default:
            return null; // radios, push buttons: not editable here
        }
      })}
    </div>
  );
}
