// The File Handling API: when the installed app is chosen to open a PDF, the browser starts it and
// hands the file over through window.launchQueue. Chrome and Edge on computers support it; elsewhere
// launchQueue is missing and this does nothing.
type LaunchParams = { files: ReadonlyArray<{ kind?: string; getFile(): Promise<File> }> };
type LaunchQueue = { setConsumer(consumer: (params: LaunchParams) => void): void };

export function onLaunchedFile(open: (file: File) => void): void {
  const queue = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue;
  queue?.setConsumer((params) => {
    // Several PDFs chosen at once each get their own window; this one opens the first it was given.
    const handle = params.files.find((f) => f.kind !== 'directory');
    if (!handle) return; // an ordinary start from the app icon
    handle
      .getFile()
      .then(open)
      .catch((e) => console.error('Reading the launched file failed', e));
  });
}
