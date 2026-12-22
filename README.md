# TruckSoft PDF Editor

A static, in-browser PDF editor for office staff, on a computer or a phone. Open a PDF, add text
(snapped next to labels such as "Full name:"), fill form fields, place signatures from a library saved
on the device (drawn or from a photo), add images, ticks, crosses, lines and boxes, draw with a pen or
marker and erase those lines, then download or share the finished PDF.

## Privacy promise

Nothing is ever uploaded. Every PDF is read, edited and saved inside the browser. The app makes no
requests to any host but its own: no CDNs, analytics, error reporting or web fonts. The pdf.js worker,
the Noto Sans font and the qpdf WASM (used to open restricted PDFs) are bundled files. Saved signatures
live only in the browser's IndexedDB on that device, and so do Recent PDFs, which are off unless the
person switches them on (see [Recent PDFs](#recent-pdfs)). This is enforced two ways:

- `tests/e2e/privacy.spec.ts` records every request in a full editing session and fails on any
  request to another origin, or any request body containing PDF bytes.
- The Content-Security-Policy (`deploy/csp.ts`, deployed via `deploy/Caddyfile.snippet`) lets the
  browser itself block anything else. The e2e suite runs under the same policy.

## Develop

Requires Node 22 or newer.

```sh
npm install
npm run dev        # Vite dev server
npm test           # unit tests (Vitest)
npm run e2e        # Playwright: desktop Chrome and an emulated Pixel 7; builds and previews dist/ first
npm run build      # type-check, then build to dist/
npm run fixtures   # regenerate tests/fixtures (only needed when the generator changes)
```

First e2e run on a machine: `npx playwright install chromium`.

Stop any running `npm run preview` before `npm run e2e`: the suite reuses a server already on port
4173, and a stale one would serve an old build or an old Content-Security-Policy.

Before a release also run the checks in [`docs/manual-device-check.md`](docs/manual-device-check.md) on a
real iPhone and Android phone.

## Saving and sharing

The saved file is named after the original: `<name>-signed.pdf` when a signature was placed, otherwise
`<name>-edited.pdf`. It is made in the browser and never uploaded; sharing hands it straight to the
device's own share panel.

- Computers: **Save** downloads the PDF. The **▾** beside it opens a menu with **Download PDF** and,
  where the browser can share files (Chrome or Edge on Windows, Safari on a Mac), **Share…**, which opens
  the system share panel (email, Teams, nearby devices and so on). **Ctrl+S** (**⌘S** on a Mac) downloads
  too; the browser's own "Save page as" never opens.
- Phones: **Save** opens a **Save or share** sheet: **Share…** (WhatsApp, email and more) or **Download to
  this phone**. Where the browser cannot share files, Save downloads straight away.
- If an unsupported character (an emoji, say) is in the text, a warning names it first: **Go back** saves
  nothing, **Save anyway** saves or shares without it.
- On an iPhone, a large PDF can take long enough that Safari no longer counts the tap on Share. The app
  then shows **Your PDF is ready** with its own **Share** and **Download** buttons; one more tap shares it.
- A share you cancel is not an error and does not count as saved, so Close still asks before discarding.

## Recent PDFs

The home page has a **Recent** section with a switch, **Remember recent PDFs on this device**. It is off by
default, because office computers can be shared: while it is off, nothing about the PDFs you open is
kept anywhere.

- Switched on, the last 5 PDFs you opened are kept in this browser's own storage (IndexedDB) on this
  device only, together with your edits, including edits you never downloaded or shared. Nothing is
  uploaded. Anyone using the same browser on the same device can see and open them.
- Each tile shows page 1, the file name, when it was last edited, and **Not saved yet** when the latest
  edits have not been downloaded or shared. Tap a tile to carry on where you left off (the usual
  password, not-a-PDF and digital-signature checks still apply; Undo starts fresh). On a phone, edits
  are kept within a second of the last change and at once when you switch away, so a phone that closes
  the app in the background loses at most a moment of work.
- Only 5 are kept: a sixth pushes out the one edited longest ago. A PDF not edited for 30 days is deleted
  the next time the app starts. Opening the same file again uses its existing tile. PDFs over 50 MB are
  not kept (they still open and edit as normal).
- **X** on a tile removes that PDF; **Clear all** removes them all. Turning the switch off asks first,
  then deletes every kept PDF.
- Close, then **Discard**, also throws the edits away from the kept copy.

## Install as an app

The editor can be installed so it opens from its own icon and keeps working with no signal. The
easiest way is the **Install app** button at the top right of the home page. In Chrome and Edge
(computers and Android) it opens the browser's own install prompt; it appears once the browser says the
app can be installed, which may take a few seconds after the first visit. On iPhone and iPad, and in
Safari on a Mac, it shows the steps instead. It is not shown inside the installed app, or in browsers
that cannot install web apps (such as Firefox). The browser's own menus work too:

- Chrome or Edge on a computer: open the site, then click the Install icon at the right end of the
  address bar (or menu, then "Install TruckSoft PDF Editor").
- Android (Chrome): menu, then "Add to Home screen" (or "Install app").
- iPhone (Safari): tap Share, then "Add to Home Screen".

Once installed on a computer, the app also appears under **Open with** for PDFs: right-click a PDF,
choose Open with, then PDF Editor. The first time, Chrome or Edge asks whether to allow it. To open every
PDF with it, Windows: right-click a PDF, Open with, Choose another app, pick PDF Editor and tick "Always";
Mac: Get Info on a PDF, Open with, pick PDF Editor, then Change All. Each PDF opens in its own window.
On Android, once the app is installed, **PDF Editor** appears in the Share list: in WhatsApp, Gmail or
Files, tap Share on a PDF and choose PDF Editor. The PDF opens in the editor with the same checks as
"Choose a PDF", with or without a connection. The shared file stays on the phone, held only until the
editor opens it and then deleted. On Android, use Share, then PDF Editor (or open the app and choose
the PDF); **Open with** is for computers only, because Chrome on Android does not offer installed web
apps there. iPhone and iPad web apps cannot receive files, so there you open PDFs with "Choose a PDF".
The Share list entry needs the installed app; a browser tab does not get one.
Copies installed before these features pick them up after the next update (tap Reload when asked); if
PDF Editor is not in the list, uninstall the app and install it again.

After the first visit a short "Ready to work offline." message appears; from then on the app opens, edits
and saves with no connection. When a new version has been deployed, a bar says "A new version is ready."
Tap Reload when you have saved your work; it never reloads by itself. Only the app itself is stored by
the service worker: PDFs and signatures are never kept in its cache (Recent PDFs, when switched on, live in
IndexedDB, never in the cache, and are never sent anywhere). The one exception is a PDF shared
from another Android app, which is held only until the editor opens it, then deleted.

IT: the service worker (`/sw.js`, which has the workbox runtime built in) and `/manifest.webmanifest`
must be served with `Cache-Control: no-cache`, and the manifest as `application/manifest+json`.
`deploy/Caddyfile.snippet` does both; a copy that caches `sw.js` leaves phones on an old version. The
Content-Security-Policy needs no change. `npm run icons` regenerates the PNG icons in `public/icons/`
from the brand mark (only needed if the mark changes).

## Browser support

Current Safari on iPhone, Chrome on Android, and desktop Chrome and Edge. The
production build needs WebAssembly and IndexedDB; in a private tab where IndexedDB is unavailable
the app still edits and saves, but cannot keep a signature library.

## Deploy

IT deploys; no agent or developer script touches the server. Run `npm run build`, copy `dist/` to the
site folder, and add `deploy/Caddyfile.snippet` to the Caddy configuration (it sets the CSP, SPA
fallback, cache headers, and the `.mjs` and `.wasm` content types). Change the `root` path in the snippet
to match the server.

When updating, copy the new files in first, `index.html` last, and only then remove old files from
`assets/`. Someone with the editor already open is still running the old build, which loads some of
its old `assets/` files later; deleting them first would break that session, and a new `index.html`
that arrives before its `assets/` would load files that are not there yet. A missing `assets/` file
is a plain 404 (never `index.html`), so a mistake shows up as an error rather than as a broken page.

After deploying, check the two content types the app needs (replace the host with the real one):

```sh
curl -sI https://pdf.trucksoft.com.ng/assets/<file>.mjs  | grep -i content-type   # text/javascript
curl -sI https://pdf.trucksoft.com.ng/assets/<file>.wasm | grep -i content-type   # application/wasm
```

(The file names carry a hash; take them from the page's network tab or from `dist/assets/`.) Then run the
post-deploy smoke test in [`docs/manual-device-check.md`](docs/manual-device-check.md).

## Third-party code

Bundled at runtime (exact versions in `package.json`):

| Package | Licence |
| --- | --- |
| pdfjs-dist 4.10.38 | Apache-2.0 |
| pdf-lib 1.17.1 | MIT |
| @pdf-lib/fontkit 1.1.1 | MIT |
| perfect-freehand 1.2.2 | MIT |
| idb 8.0.0 | ISC |
| @neslinesli93/qpdf-wasm 0.3.1 (qpdf compiled to WASM) | ISC (wrapper); qpdf itself is Apache-2.0 |
| react, react-dom 18.3.1 | MIT |

Font: Noto Sans Regular, SIL Open Font License 1.1 (`public/fonts/OFL.txt`).
