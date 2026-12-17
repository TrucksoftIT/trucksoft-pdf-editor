import { useState, type DragEvent } from 'react';

interface Props {
  file: File | null;
  onFile: (file: File) => void;
}

export function OpenScreen({ file, onFile }: Props) {
  const [over, setOver] = useState(false);

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  }

  return (
    <main className="open">
      <h1>Open a PDF</h1>
      <div
        className={'drop' + (over ? ' over' : '')}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <p>Drop a PDF here</p>
        <label htmlFor="pdf-file">Choose a PDF file</label>
        <input
          id="pdf-file"
          type="file"
          accept="application/pdf"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
          }}
        />
        {file && <p className="picked">{file.name}</p>}
      </div>
      <p className="note">Your file stays on this device. Nothing is uploaded.</p>
    </main>
  );
}
