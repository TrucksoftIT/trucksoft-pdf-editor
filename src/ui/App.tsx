import { useState } from 'react';
import { OpenScreen } from './OpenScreen';

export function App() {
  // Opening and rendering the document arrives in a later task.
  const [file, setFile] = useState<File | null>(null);
  return <OpenScreen file={file} onFile={setFile} />;
}
