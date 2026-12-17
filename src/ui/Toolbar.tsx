import { PEN_RGB, type PenColor } from '../model/types';
import { ColorPicker } from './ColorPicker';

export type Tool = 'select' | 'text' | 'date' | 'tick' | 'cross' | 'line' | 'rect';

const TOOLS: { tool: Tool; label: string }[] = [
  { tool: 'select', label: 'Select' },
  { tool: 'text', label: 'Text' },
  { tool: 'date', label: 'Date' },
  { tool: 'tick', label: 'Tick' },
  { tool: 'cross', label: 'Cross' },
  { tool: 'line', label: 'Line' },
  { tool: 'rect', label: 'Box' },
];

interface Props {
  tool: Tool;
  onTool: (t: Tool) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canDelete: boolean;
  onDelete: () => void;
  // Colour shown only when it means something: a mark tool is active or a coloured item is selected.
  color: PenColor | null;
  onColor: (c: PenColor) => void;
  // Actions rather than tools: each opens something and the tool goes back to Select once placed.
  onSign: () => void;
  onImage: () => void;
}

export function Toolbar(p: Props) {
  return (
    <div className="toolbar" role="toolbar" aria-label="Tools">
      <div className="tool-row">
        {TOOLS.map(({ tool, label }) => (
          <button key={tool} type="button" aria-pressed={p.tool === tool} onClick={() => p.onTool(tool)}>
            {label}
          </button>
        ))}
        <button type="button" onClick={p.onSign}>Sign</button>
        <button type="button" onClick={p.onImage}>Image</button>
      </div>
      <div className="tool-row">
        <button type="button" onClick={p.onUndo} disabled={!p.canUndo}>Undo</button>
        <button type="button" onClick={p.onRedo} disabled={!p.canRedo}>Redo</button>
        {p.canDelete && <button type="button" className="danger" onClick={p.onDelete}>Delete</button>}
        {p.color && <ColorPicker palette={PEN_RGB} value={p.color} onChange={p.onColor} />}
      </div>
    </div>
  );
}
