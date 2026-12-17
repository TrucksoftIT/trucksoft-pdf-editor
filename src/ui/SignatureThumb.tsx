import { useEffect, useState } from 'react';
import type { InkData } from '../model/types';
import type { SavedSignature } from '../signatures/store';

function useObjectUrl(png: Uint8Array): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [png]);
  return url;
}

function ImagePreview({ png, label }: { png: Uint8Array; label: string }) {
  const url = useObjectUrl(png);
  // The checkerboard shows that the background really is transparent.
  return <span className="checker sig-thumb">{url && <img src={url} alt={label} />}</span>;
}

function InkPreview({ ink, label }: { ink: InkData; label: string }) {
  return (
    <span className="sig-thumb">
      <svg viewBox={`0 0 ${ink.box.w} ${ink.box.h}`} role="img" aria-label={label}>
        <g fill="#111">{ink.paths.map((d, i) => <path key={i} d={d} />)}</g>
      </svg>
    </span>
  );
}

// A saved signature's thumbnail, as shown in My signatures and on the home page.
export function SignatureThumb({ sig }: { sig: SavedSignature }) {
  return sig.kind === 'ink' ? <InkPreview ink={sig.ink} label={sig.name} /> : <ImagePreview png={sig.png} label={sig.name} />;
}
