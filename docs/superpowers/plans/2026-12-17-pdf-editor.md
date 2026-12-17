# TruckSoft PDF Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static, in-browser PDF editor. Office staff open a PDF on a computer or a phone, add text (snapped next to labels like "Full name:"), fill form fields, place signatures from a saved on-device library (drawn or uploaded), images and simple marks, draw with an Edge-style pen and marker and erase those lines, then download or share the finished PDF. Nothing is ever uploaded.

**Architecture:** React + Vite + TypeScript single-page app, built to plain static files.
- pdf.js renders pages and reads text and form-field positions.
- pdf-lib (with fontkit) writes the output by drawing every added item into the page content and filling and flattening form fields.
- Added items live in "view space": PDF points, top-left origin, page rotation already applied. A pure `coords` module converts them to PDF user space only at export, so zoom and rotation never move anything.
- Signatures are kept in IndexedDB on the device.

**Tech Stack:** React 18.3.1, Vite 5, TypeScript 5, pdfjs-dist 4.10.x, pdf-lib 1.17.1, @pdf-lib/fontkit 1.1.1, perfect-freehand 1.2.x, idb 8, a qpdf WASM build (restricted-PDF decryption), Vitest + fake-indexeddb (unit), Playwright (end-to-end), Noto Sans Regular TTF (OFL).

**Spec:** `docs/superpowers/specs/2026-12-17-pdf-editor-design.md`. Read it before starting any task.

## Global Constraints

- All PDF processing happens in the browser. There are no runtime requests to any host but the app's own origin: no CDNs, no analytics, no error reporting, no web fonts from Google. The pdf.js worker, the Noto Sans font and the qpdf WASM are bundled assets.
- Library licences must be MIT, Apache-2.0, BSD or ISC (font: OFL). No AGPL engines and no paid SDKs. Check every new dependency's licence before adding it.
- Pin exact dependency versions in `package.json` (no `^`).
- Never modify the user's original bytes. pdf.js transfers (detaches) the buffer it's given, so it always gets a copy.
- What you see is what you get. The editor draws text with the same Noto Sans file the exporter embeds (CSS `@font-face` from `/fonts/NotoSans-Regular.ttf`), at the same point size and baseline.
- Pen palette (used by pen, text, ticks, crosses, lines, boxes, drawn signatures): `black` #000000, `darkBlue` #1B2A6B, `blue` #1F5FD1, `red` #D32F2F, `green` #2E7D32, `orange` #EF6C00, `purple` #6A1B9A, `grey` #616161. Pen thicknesses (pt): 1, 2, 3, 5, 8. Default: `blue`, 2.
- Marker palette: `yellow` #FFEB3B, `green` #76FF03, `pink` #FF4FA3, `lightBlue` #4FC3F7, `orange` #FFA726, drawn at opacity 0.35 with blend mode Multiply. Marker thicknesses (pt): 8, 14, 20. Default: `yellow`, 14.
- Date stamp format: `DD/MM/YYYY`.
- Saved filename: original base name + `-signed.pdf` if any signature was placed, otherwise + `-edited.pdf`.
- Message for PDFs that need a password to open (exact copy): "This file is password-protected. Remove the password first, then open it again."
- Message for PDFs that already carry a digital signature (exact copy): "This PDF has a digital signature. Saving changes will make that signature invalid." with buttons "Continue" and "Cancel".
- Phone-first parity: every feature must work at 375 px wide with touch, on Android Chrome and iPhone Safari.
- Comments explain *why* (privacy, coordinates, browser quirks), not what.

## Review Focus

1. **Saving twice, or saving after more edits.** The second export must work and match. (A detached buffer from pdf.js makes the second save produce an empty file or throw.) Test in Task 3.
2. **A text box tapped open and left empty.** It must leave nothing behind: no empty item in the PDF, no undo step. Test in Task 7.
3. **Characters the font can't draw** (emoji, rare symbols) in typed text. The user gets a warning naming the characters before saving. No crash and no silent boxes. Test in Task 5.
4. **A 12-megapixel phone photo of a signature, taken sideways.** It comes out upright, no wider than 1200 px, without freezing the phone. Test in Task 10.
5. **A PDF whose pages differ in size and orientation** (A4 portrait, Letter, landscape, `/Rotate 90`). Every item lands on its own page exactly where it was shown. Test in Task 5.

---

## File Structure

```
trucksoft-pdf-editor/
  package.json, tsconfig.json, vite.config.ts, playwright.config.ts, index.html, README.md
  public/fonts/NotoSans-Regular.ttf, public/fonts/OFL.txt
  scripts/make-fixtures.ts          generates tests/fixtures/*.pdf (committed)
  src/main.tsx
  src/model/types.ts                shared types: geometry, items, editor state
  src/model/history.ts              undo/redo reducer
  src/lib/date.ts                   formatDate
  src/pdf/coords.ts                 view space <-> PDF user space
  src/pdf/open.ts                   openPdf: validate, decrypt restricted, detect signatures
  src/pdf/decrypt.ts                qpdf WASM, lazy-loaded
  src/pdf/textLines.ts              text lines + snap-to-label
  src/pdf/forms.ts                  read fields (pdf.js), fill + selective flatten (pdf-lib)
  src/pdf/glyphs.ts                 unsupported character check
  src/pdf/export.ts                 exportPdf
  src/draw/strokes.ts               pen/marker outlines, eraser hit-testing
  src/signatures/ink.ts             strokes -> SVG paths
  src/signatures/cleanup.ts         photo -> transparent cropped PNG
  src/signatures/store.ts           IndexedDB library
  src/save/deliver.ts               filename, share, download
  src/ui/*.tsx, src/ui/styles.css   app shell, viewer, overlays, sheets
  tests/unit/*.test.ts              Vitest
  tests/e2e/*.spec.ts               Playwright
  tests/fixtures/*.pdf
```

---

### Task 1: Scaffold, test harness, fixtures

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `playwright.config.ts`, `index.html`, `src/main.tsx`, `src/ui/App.tsx`, `src/ui/OpenScreen.tsx`, `src/ui/styles.css`, `public/fonts/NotoSans-Regular.ttf`, `public/fonts/OFL.txt`, `scripts/make-fixtures.ts`, `tests/fixtures/*.pdf`, `tests/e2e/smoke.spec.ts`, `.gitignore`

**Interfaces:**
- Produces: `npm test` (Vitest, `environment: 'node'`, `tests/unit/**`), `npm run e2e` (Playwright, projects `desktop-chrome` and `mobile-chrome` = Pixel 7 with `hasTouch`, against `vite preview`), `npm run fixtures`.
- Fixtures (all made with pdf-lib in `scripts/make-fixtures.ts`, run with `npx tsx`):
  - `label.pdf`: A4, Helvetica 12 pt "Full name:" at PDF (72, 700) and "Date:" at (72, 670).
  - `mixed.pdf`: page 1 A4 portrait, page 2 Letter, page 3 A4 landscape (842×595), page 4 A4 with `/Rotate 90`, page 5 A4 with CropBox [50, 50, 545, 792].
  - `form.pdf`: text field `fullName`, checkbox `agree`, dropdown `depot` (Lagos, Port Harcourt, Kano), an empty signature field `managerSig`, and text field `witness`, all on page 1.
  - The encrypted and signed fixtures are added in Task 3.

- [ ] **Step 1:** Create the Vite React-TS project by hand (no template junk). Add the exact-pinned dependencies listed under Tech Stack, plus dev dependencies `vitest`, `fake-indexeddb`, `@playwright/test`, `tsx`. Download Noto Sans Regular TTF and its OFL text into `public/fonts/`.
- [ ] **Step 2:** Write `tests/e2e/smoke.spec.ts`. It loads `/`, expects the heading "Open a PDF", and expects a file input that accepts `application/pdf`.
- [ ] **Step 3:** Run `npm run build && npm run e2e -- smoke`. Expected: FAIL (no OpenScreen yet).
- [ ] **Step 4:** Implement `App` (it shows `OpenScreen` until a document is open) and `OpenScreen` (heading, file picker, drag-and-drop area). Set the pdf.js worker from the bundled `pdfjs-dist/build/pdf.worker.min.mjs?url`.
- [ ] **Step 5:** Run `npm run e2e -- smoke`. Expected: PASS on both projects.
- [ ] **Step 6:** Write `scripts/make-fixtures.ts`, run `npm run fixtures`, and confirm the three PDFs open in Chrome's viewer.
- [ ] **Step 7:** `git init` is already done. Commit everything: "Scaffold app, test harness and fixtures".

### Task 2: Shared types and coordinate conversion

**Files:**
- Create: `src/model/types.ts`, `src/pdf/coords.ts`, `src/lib/date.ts`
- Test: `tests/unit/coords.test.ts`, `tests/unit/date.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export type Rotation = 0 | 90 | 180 | 270;
  export type Point = { x: number; y: number };
  export type ViewRect = { x: number; y: number; w: number; h: number }; // view points, top-left origin
  export type PageGeom = { rotation: Rotation; box: { x: number; y: number; width: number; height: number } }; // box = CropBox, PDF user space
  export type PenColor = 'black' | 'darkBlue' | 'blue' | 'red' | 'green' | 'orange' | 'purple' | 'grey';
  export type MarkerColor = 'yellow' | 'green' | 'pink' | 'lightBlue' | 'orange';
  export type StrokePoint = { x: number; y: number; pressure: number }; // view points
  export type InkData = { paths: string[]; box: { w: number; h: number } };
  export type Item =
    | { id: string; page: number; kind: 'text'; x: number; baselineY: number; fontSize: number; color: PenColor; text: string }
    | { id: string; page: number; kind: 'ink'; rect: ViewRect; ink: InkData; color: PenColor; isSignature: true }
    | { id: string; page: number; kind: 'image'; rect: ViewRect; mime: 'image/png' | 'image/jpeg'; bytes: Uint8Array; isSignature: boolean }
    | { id: string; page: number; kind: 'tick' | 'cross' | 'rect'; rect: ViewRect; color: PenColor }
    | { id: string; page: number; kind: 'line'; from: Point; to: Point; color: PenColor }
    | { id: string; page: number; kind: 'stroke'; tool: 'pen'; points: StrokePoint[]; width: number; color: PenColor }
    | { id: string; page: number; kind: 'stroke'; tool: 'marker'; points: StrokePoint[]; width: number; color: MarkerColor };
  export type FieldValue = string | boolean;
  export type EditorState = { items: Item[]; fields: Record<string, FieldValue> };
  export const PEN_RGB: Record<PenColor, [number, number, number]>;       // 0..1 per channel, from the Global Constraints hex values
  export const MARKER_RGB: Record<MarkerColor, [number, number, number]>;
  export const PEN_WIDTHS = [1, 2, 3, 5, 8]; export const MARKER_WIDTHS = [8, 14, 20];
  export const MARKER_OPACITY = 0.35;
  export const TEXT_SIZES = [8, 10, 11, 12, 14, 16, 18, 24];
  ```
- Produces (`coords.ts`): `viewSize(g: PageGeom): { w: number; h: number }`, `viewToPdf(p: Point, g: PageGeom): Point`, `pdfToView(p: Point, g: PageGeom): Point`.
- Produces (`date.ts`): `formatDate(d: Date): string`.

- [ ] **Step 1: Write the failing tests.** Box A4 `{x:0,y:0,width:595,height:842}`:
  ```ts
  // rotation 0
  expect(viewToPdf({x:72,y:142}, g0)).toEqual({x:72,y:700});
  // rotation 90: view is 842 wide x 595 tall
  expect(viewSize(g90)).toEqual({w:842,h:595});
  expect(viewToPdf({x:10,y:20}, g90)).toEqual({x:20,y:10});
  // rotation 180
  expect(viewToPdf({x:10,y:20}, g180)).toEqual({x:585,y:20});
  // rotation 270
  expect(viewToPdf({x:10,y:20}, g270)).toEqual({x:575,y:832});
  // CropBox offset [50,50,545,792] (width 495, height 742), rotation 0
  expect(viewToPdf({x:0,y:0}, gCrop)).toEqual({x:50,y:792});
  // round trip for every rotation
  expect(pdfToView(viewToPdf(p,g),g)).toEqual(p);
  expect(formatDate(new Date(2026,0,5))).toBe('05/01/2026');
  ```
- [ ] **Step 2:** Run `npm test -- coords date`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement. Rotation is clockwise as displayed. For 90°, the view's top-left is the box's bottom-left, view +x is PDF +y, and view +y is PDF +x. The other rotations follow from the test values.
- [ ] **Step 4:** Run `npm test -- coords date`. Expected: PASS.
- [ ] **Step 5:** Commit "Add shared types and view/PDF coordinate conversion".

### Task 3: Opening PDFs (restricted, password, signed)

**Files:**
- Create: `src/pdf/open.ts`, `src/pdf/decrypt.ts`, `src/pdf/pdfjs.ts` (one re-export of pdf.js that Vitest aliases to the Node legacy build)
- Modify: `scripts/make-fixtures.ts` (add `restricted.pdf` = `label.pdf` encrypted with an empty user password and owner password `owner`, AES-256, `--modify=none`; `locked.pdf` with user password `user`; `signed.pdf` = `form.pdf` with a `/Sig` field whose `/V` is a signature dictionary built with pdf-lib low-level objects). Create the encrypted ones with the qpdf WASM in Node, or a local `qpdf` CLI if the WASM won't run in Node. Commit the outputs.
- Test: `tests/unit/open.test.ts`

**Interfaces:**
- Consumes: `PageGeom`, `Rotation` (Task 2).
- Produces:
  ```ts
  export type OpenResult =
    | { ok: true; bytes: Uint8Array; doc: PDFDocumentProxy; pages: PageGeom[]; hasDigitalSignature: boolean; wasRestricted: boolean }
    | { ok: false; reason: 'needs-password' | 'not-a-pdf' };
  export function openPdf(input: Uint8Array): Promise<OpenResult>;
  // decrypt.ts
  export function removeRestrictions(bytes: Uint8Array): Promise<Uint8Array>; // dynamic import of the WASM
  ```
  `bytes` is what every later export starts from (decrypted if it was restricted). `pages[i]` comes from pdf-lib (`getCropBox()`, `getRotation().angle` normalised to 0/90/180/270).

- [ ] **Step 1: Write the failing tests.**
  ```ts
  test('opens a normal PDF', async () => { const r = await openPdf(read('label.pdf')); expect(r.ok && r.pages.length).toBe(1); expect(r.ok && r.wasRestricted).toBe(false); });
  test('opens a restricted PDF and returns decrypted bytes', async () => { const r = await openPdf(read('restricted.pdf')); expect(r.ok && r.wasRestricted).toBe(true); await expect(PDFDocument.load(r.ok ? r.bytes : new Uint8Array())).resolves.toBeTruthy(); });
  test('refuses a password-to-open PDF', async () => { expect(await openPdf(read('locked.pdf'))).toEqual({ ok: false, reason: 'needs-password' }); });
  test('refuses junk', async () => { expect(await openPdf(new TextEncoder().encode('hello'))).toEqual({ ok: false, reason: 'not-a-pdf' }); });
  test('flags an existing digital signature', async () => { const r = await openPdf(read('signed.pdf')); expect(r.ok && r.hasDigitalSignature).toBe(true); });
  test('does not detach or change the input', async () => { const input = read('label.pdf'); const copy = input.slice(); await openPdf(input); expect(input).toEqual(copy); });
  test('reads mixed page geometry', async () => { const r = await openPdf(read('mixed.pdf')); expect(r.ok && r.pages[3].rotation).toBe(90); expect(r.ok && r.pages[4].box).toEqual({x:50,y:50,width:495,height:742}); });
  ```
  In tests, load pdf.js from `pdfjs-dist/legacy/build/pdf.mjs` (Node). Let `open.ts` take an injectable pdf.js module or use a small `pdfjs.ts` re-export that the test aliases.
- [ ] **Step 2:** Run `npm test -- open`. Expected: FAIL.
- [ ] **Step 3:** Implement `openPdf` in this order:
  1. Give pdf.js `input.slice()`. On `PasswordException` return `needs-password`. On `InvalidPDFException` return `not-a-pdf`.
  2. Try `PDFDocument.load(bytes)`. On `EncryptedPDFError`, run `removeRestrictions` (qpdf `--decrypt`), then reopen pdf.js on the decrypted copy.
  3. `hasDigitalSignature`: any AcroForm field with `/FT /Sig` and a `/V`.

  Before adding the qpdf WASM package, verify its licence is Apache-2.0. If no permissive build loads, stop and report. Don't substitute an AGPL tool.
- [ ] **Step 4:** Run `npm test -- open`. Expected: PASS.
- [ ] **Step 5:** Commit "Open PDFs: restricted decrypt, password refusal, signature detection".

### Task 4: Text lines and snap-to-label

**Files:**
- Create: `src/pdf/textLines.ts`
- Test: `tests/unit/textLines.test.ts`

**Interfaces:**
- Consumes: `Point`, `PageGeom` (Task 2), `openPdf` (Task 3).
- Produces:
  ```ts
  export type TextLine = { x0: number; x1: number; baselineY: number; fontSize: number }; // view points
  export function getTextLines(page: PDFPageProxy): Promise<TextLine[]>;
  export function findSnapTarget(lines: TextLine[], click: Point): { baselineY: number; fontSize: number } | null;
  export const SNAP = { above: 1.0, below: 0.5, maxGap: 250, minFont: 8, maxFont: 24 };
  ```
  Snap rule: a line qualifies when `click.y` is between `baselineY - above*fontSize` and `baselineY + below*fontSize`, and `click.x` is between `x1 - 2` and `x1 + maxGap`. Pick the line with the smallest `click.x - x1`. The returned `fontSize` is the label's size, clamped to `[minFont, maxFont]`.

- [ ] **Step 1: Write the failing tests.** Use `label.pdf`: "Full name:" baseline at view y = 842 − 700 = 142, size 12.
  ```ts
  const lines = await getTextLines(page1);
  const full = lines.find(l => Math.abs(l.baselineY - 142) < 0.5)!;
  expect(full.x0).toBeCloseTo(72, 0); expect(full.fontSize).toBeCloseTo(12, 0);
  expect(findSnapTarget(lines, { x: full.x1 + 20, y: 138 })).toEqual({ baselineY: full.baselineY, fontSize: full.fontSize });
  expect(findSnapTarget(lines, { x: full.x1 + 20, y: 400 })).toBeNull();          // far below
  expect(findSnapTarget(lines, { x: full.x1 + 300, y: 140 })).toBeNull();         // too far right
  expect(findSnapTarget([{ x0: 0, x1: 50, baselineY: 100, fontSize: 40 }], { x: 60, y: 90 })!.fontSize).toBe(24); // clamped
  ```
  Also test on `mixed.pdf` page 4 (`/Rotate 90`): a line drawn there comes back horizontal in view space. Assert its `x1 > x0` and that its baseline matches the `pdfToView` of its origin.
- [ ] **Step 2:** Run `npm test -- textLines`. Expected: FAIL.
- [ ] **Step 3:** Implement. Map each text item's transform through the page's scale-1 viewport transform (`pdfjsLib.Util.transform(viewport.transform, item.transform)`). Font size = `Math.hypot(t[2], t[3])`. Merge items into lines when baselines are within 0.3 × fontSize and they are horizontally adjacent (gap < 1 × fontSize).
- [ ] **Step 4:** Run `npm test -- textLines`. Expected: PASS.
- [ ] **Step 5:** Commit "Extract text lines and snap new text to labels".

### Task 5: Export engine (items, font, unsupported characters)

**Files:**
- Create: `src/pdf/export.ts`, `src/pdf/glyphs.ts`, `src/draw/strokes.ts`
- Test: `tests/unit/export.test.ts`, `tests/unit/glyphs.test.ts`, `tests/unit/strokes.test.ts`

**Interfaces:**
- Consumes: `Item`, `PageGeom`, `PEN_RGB`, `viewToPdf`, `viewSize` (Task 2); `openPdf` (Task 3) in tests.
- Produces:
  ```ts
  export type ExportInput = { bytes: Uint8Array; pages: PageGeom[]; items: Item[]; fields: Record<string, FieldValue>; fontBytes: Uint8Array };
  export function exportPdf(input: ExportInput): Promise<Uint8Array>;
  export function findUnsupportedChars(text: string, fontBytes: Uint8Array): string[]; // unique, in order of appearance
  ```
  Field handling is added to `exportPdf` in Task 6. Here it ignores `fields`.
- Drawing rules (every item is drawn into page content with `rotate: degrees(page.rotation)`, anchored at the converted view point):
  - **text:** anchor = `(x, baselineY)`. Noto Sans embedded once per export with `subset: true`. If subset output fails the glyph test below, use `subset: false`.
  - **image** and **ink:** anchor = the rect's bottom-left in view space. Images use `drawImage` with width and height from the rect. Ink uses `drawSvgPath` per path, anchored at the rect's top-left, with `scale = rect.w / ink.box.w` and fill = pen colour.
  - **tick** and **cross:** vector paths (no font glyphs), stroke width = 0.12 × rect.h.
  - **line:** `drawLine`, width 1.5. **rect:** outline, width 1.5.
  - **stroke:** a filled outline path from `strokeOutlinePath`, drawn with `drawSvgPath` anchored at the converted view origin `(0, 0)` with scale 1, so path coordinates are view points. Pen colour is `PEN_RGB`. Marker colour is `MARKER_RGB` at `MARKER_OPACITY` with blend mode Multiply.
- Also produces (`src/draw/strokes.ts`, shared by the editor in Task 12 so screen and PDF draw the identical shape):
  ```ts
  export function strokeOutlinePath(points: StrokePoint[], width: number, tool: 'pen' | 'marker'): string;
  ```
  It uses perfect-freehand `getStroke`. Pen: `{ size: width, thinning: 0.5, smoothing: 0.5, streamline: 0.5 }`. Marker: `{ size: width, thinning: 0, smoothing: 0.5, streamline: 0.5, simulatePressure: false }`, so a marker line has constant thickness. A single point gives a dot, not an empty path.

- [ ] **Step 1: Write the failing tests.** For each, export, then read the output back with pdf.js.
  ```ts
  test('text lands next to the label', async () => {
    // item: page 0, x = full.x1 + 6, baselineY = 142, fontSize 12, text 'Adébáyọ Ọlá' (precomposed letters only; stacked tone marks are a known v1 limit)
    // read back with getTextContent: the string 'Adébáyọ' is found, its transform e ≈ x and f ≈ 700 (±0.5)
  });
  test('items land correctly on every page of mixed.pdf', async () => {
    // one text item 'P{n}' at view (100, 100) on each of the 5 pages;
    // read back: page n's item origin equals viewToPdf({x:100,y:100}, pages[n]) (±0.5), and page count is still 5
  });
  test('exporting twice from the same input gives identical page content', async () => { /* Review Focus 1 */ });
  test('shapes, ink, a pen stroke, a marker stroke and a PNG image export without error', async () => { /* the content stream grows; the image XObject is present; an ExtGState with CA/ca 0.35 and BM /Multiply exists for the marker */ });
  // strokes.test.ts
  expect(strokeOutlinePath([{x:10,y:10,pressure:.5}], 4, 'pen')).not.toBe('');                 // a tap makes a dot
  // marker outline of a straight horizontal 100-pt line, width 14: its bounding box height is 14 (±1)
  test('original bytes are unchanged after export', async () => { /* compare with a copy */ });
  // glyphs.test.ts
  expect(findUnsupportedChars('Ọlá ₦500 😀 😀', font)).toEqual(['😀']);
  ```
- [ ] **Step 2:** Run `npm test -- export glyphs strokes`. Expected: FAIL.
- [ ] **Step 3:** Implement `strokeOutlinePath`, `exportPdf` and `findUnsupportedChars` (use `fontkit.create(fontBytes).hasGlyphForCodePoint`, iterating by code point). `exportPdf` strips unsupported characters from text before drawing. The UI warns first (Task 13), so this is only a safety net.
- [ ] **Step 4:** Run `npm test -- export glyphs strokes`. Expected: PASS.
- [ ] **Step 5:** Commit "Export added items into page content with an embedded Unicode font".

### Task 6: Form fields (read, fill, flatten only filled)

**Files:**
- Create: `src/pdf/forms.ts`
- Modify: `src/pdf/export.ts` (call `applyFields` before drawing items)
- Test: `tests/unit/forms.test.ts`

**Interfaces:**
- Consumes: `pdfToView`, `ViewRect`, `FieldValue` (Task 2); `exportPdf` (Task 5).
- Produces:
  ```ts
  export type FormField = { name: string; type: 'text' | 'checkbox' | 'dropdown' | 'signature' | 'other'; page: number; rect: ViewRect; options?: string[]; value: FieldValue };
  export function getFormFields(doc: PDFDocumentProxy, pages: PageGeom[]): Promise<FormField[]>; // from page.getAnnotations() widgets
  export function applyFields(pdf: PDFDocument, values: Record<string, FieldValue>, font: PDFFont): void;
  ```
  A value counts as filled when it's a non-blank string or `true`. Filled fields are set, given appearances with Noto Sans (`updateAppearances(font)`), then flattened one field at a time. Unfilled fields, including `/Sig` fields, stay live.

- [ ] **Step 1: Write the failing tests** (`form.pdf`):
  ```ts
  const fields = await getFormFields(doc, pages);
  expect(fields.map(f => f.name).sort()).toEqual(['agree', 'depot', 'fullName', 'managerSig', 'witness']);
  expect(fields.find(f => f.name === 'depot')!.options).toEqual(['Lagos', 'Port Harcourt', 'Kano']);
  // export with { fullName: 'Ọlá Ade', agree: true, depot: 'Kano', witness: '' }
  const out = await PDFDocument.load(exported);
  expect(out.getForm().getFields().map(f => f.getName()).sort()).toEqual(['managerSig', 'witness']); // filled ones flattened
  // pdf.js text content of the output contains 'Ọlá Ade' and 'Kano'
  ```
- [ ] **Step 2:** Run `npm test -- forms`. Expected: FAIL.
- [ ] **Step 3:** Implement. pdf-lib only flattens a whole form, so write `flattenField(form, field)` that mirrors pdf-lib 1.17.1's `PDFForm.flatten` loop for a single field. It uses the private `findWidgetPage` and `findWidgetAppearanceRef` through a typed cast. Comment why, and pin pdf-lib exactly because of it.
- [ ] **Step 4:** Run `npm test -- forms export`. Expected: PASS (export tests still green).
- [ ] **Step 5:** Commit "Fill form fields and flatten only the filled ones".

### Task 7: Undo/redo history

**Files:**
- Create: `src/model/history.ts`
- Test: `tests/unit/history.test.ts`

**Interfaces:**
- Consumes: `Item`, `EditorState`, `FieldValue` (Task 2).
- Produces:
  ```ts
  export type Action =
    | { type: 'add'; item: Item } | { type: 'update'; id: string; patch: Partial<Item> } | { type: 'remove'; id: string }
    | { type: 'removeMany'; ids: string[] }   // one undo step; an empty list is a no-op (no history entry)
    | { type: 'setField'; name: string; value: FieldValue } | { type: 'undo' } | { type: 'redo' } | { type: 'reset' };
  export type History = { past: EditorState[]; present: EditorState; future: EditorState[] };
  export function initialHistory(): History;
  export function historyReducer(h: History, a: Action): History;
  export const HISTORY_LIMIT = 100;
  ```
  The UI dispatches `update` once per gesture (on pointer-up), not on every move. A text item is only `add`ed once it has non-blank text. The live text box is UI state until then.

- [ ] **Step 1: Write the failing tests:** add → undo → redo round trip; `update` after undo clears `future`; `add` of a text item with `text: '   '` returns the same history object (Review Focus 2); `update` that makes a text item blank removes it instead; history is capped at 100 past entries; `reset` empties everything; `removeMany` of three ids is undone by a single `undo`, and `removeMany` with `[]` returns the same history object.
- [ ] **Step 2:** Run `npm test -- history`. Expected: FAIL.
- [ ] **Step 3:** Implement `historyReducer`.
- [ ] **Step 4:** Run `npm test -- history`. Expected: PASS.
- [ ] **Step 5:** Commit "Add undo/redo history".

### Task 8: Viewer (pages, zoom, pinch, lazy rendering)

**Files:**
- Create: `src/ui/Editor.tsx`, `src/ui/PageView.tsx`, `src/ui/usePinchZoom.ts`
- Modify: `src/ui/App.tsx` (on open, call `openPdf`; show the password message or the digital-signature confirm; then `Editor`)
- Test: `tests/e2e/viewer.spec.ts`

**Interfaces:**
- Consumes: `openPdf`, `OpenResult` (Task 3); `viewSize` (Task 2).
- Produces: `<Editor open={OpenResult & {ok:true}} fileName={string} />`. `<PageView index zoom geom doc>` renders a canvas plus an absolutely positioned overlay `div` sized `viewSize × zoom`, with `data-page={index}`. Children receive `zoom` and place things in view points × zoom. Zoom is clamped to 0.5–4. "Fit width" is the default on open.

- [ ] **Step 1:** Write `viewer.spec.ts`:
  - Opening `mixed.pdf` shows 5 `[data-page]` elements, and page 4 is wider than it is tall.
  - Opening `locked.pdf` shows the exact password message.
  - Opening `signed.pdf` shows the digital-signature confirm. Cancel returns to Open, and Continue opens the editor.
  - On `mobile-chrome`, page 1's width equals the viewport width minus the gutters, and there's no horizontal page scroll.
  - Zoom + and − buttons change the page width.
- [ ] **Step 2:** Run `npm run e2e -- viewer`. Expected: FAIL.
- [ ] **Step 3:** Implement:
  - Render pages lazily with an IntersectionObserver (render when within one screen, release the canvas when far away).
  - Canvas pixel size = view size × zoom × devicePixelRatio, capped so neither side exceeds 4096 px (an iOS canvas limit).
  - Pinch: the scroll container has `touch-action: pan-x pan-y`. Two-pointer distance changes the zoom, keeping the pinch midpoint in place.
- [ ] **Step 4:** Run `npm run e2e -- viewer`. Expected: PASS.
- [ ] **Step 5:** Commit "Add page viewer with zoom, pinch and lazy rendering".

### Task 9: Items on the page (tools, select, move, resize, fields)

**Files:**
- Create: `src/ui/Toolbar.tsx`, `src/ui/ItemLayer.tsx`, `src/ui/ItemView.tsx`, `src/ui/TextDraft.tsx`, `src/ui/FieldLayer.tsx`, `src/ui/ColorPicker.tsx`, `src/ui/WidthPicker.tsx`
- Modify: `src/ui/Editor.tsx` (hold `useReducer(historyReducer)`, the active tool, the selection)
- Test: `tests/e2e/items.spec.ts`

**Interfaces:**
- Consumes: `historyReducer`, `Action` (Task 7); `getTextLines`, `findSnapTarget` (Task 4); `getFormFields`, `FormField` (Task 6); `formatDate`, `TEXT_SIZES`, `PEN_RGB` (Task 2).
- Produces: tools `select | text | date | tick | cross | line | rect`. Sign and image tools are added in Task 11, and pen, marker and eraser in Task 12. `<ColorPicker palette value onChange>` and `<WidthPicker widths value onChange>` are reused by Task 12. Items have `data-item-id` and `data-kind`, and the selected item has `data-selected`.
- Behaviour:
  - **Text** and **Date:** a tap on the page opens a `TextDraft` at the tap point. The baseline and size come from `findSnapTarget` when it matches, otherwise baseline = tap y and size 12. Date pre-fills `formatDate(new Date())`. Enter or blur with text dispatches `add`, and blank text dispatches nothing. Then the tool returns to `select`. The text is single-line, with a size dropdown (`TEXT_SIZES`) and the pen-palette `ColorPicker`.
  - **Tick/cross:** tap places a 16×16 rect centred on the tap. **Line/rect:** drag draws. All use the pen palette.
  - **Selected items:** drag to move. Corner handles resize (images and ink keep their aspect ratio). There's a Delete button, and the Delete/Backspace key works when focus isn't in text. Double-click or double-tap on text edits it.
  - **Undo/redo:** buttons plus Ctrl+Z and Ctrl+Y / Ctrl+Shift+Z.
  - **Items and handles:** `touch-action: none`, so a drag on them moves the item and doesn't scroll. Touch handles are at least 44 px.
  - **FieldLayer:** real inputs over each field rect (text input, checkbox, select). Signature fields show a "Sign here" button that opens the signature library (wired in Task 11). Changes dispatch `setField`.
- [ ] **Step 1:** Write `items.spec.ts` (both projects):
  - With `label.pdf` and the Text tool, tap 20 pt right of "Full name:" and type "Ada Obi" + Enter. The text item's baseline matches the label's within 1 px at the current zoom.
  - A tap that's typed into then abandoned leaves zero items (Review Focus 2, UI side).
  - Drag-moving an item changes its position, and Undo restores it.
  - Place a red tick, then a rectangle by drag. The tick's colour is red. Delete removes the selected one.
  - On `form.pdf`, typing into `fullName` and choosing `Kano` updates the inputs, and Undo reverts the last field change.
- [ ] **Step 2:** Run `npm run e2e -- items`. Expected: FAIL.
- [ ] **Step 3:** Implement the components.
- [ ] **Step 4:** Run `npm run e2e -- items`. Expected: PASS.
- [ ] **Step 5:** Commit "Add text, date and mark tools with select, move, resize and form inputs".

### Task 10: Signature drawing and photo clean-up

**Files:**
- Create: `src/signatures/ink.ts`, `src/signatures/cleanup.ts`, `src/ui/DrawPad.tsx`
- Test: `tests/unit/ink.test.ts`, `tests/unit/cleanup.test.ts`

**Interfaces:**
- Consumes: `InkData`, `StrokePoint` (Task 2).
- Produces:
  ```ts
  export function strokesToInk(strokes: StrokePoint[][], margin?: number /* default 4 */): InkData; // paths translated so the bounding box starts at (margin, margin)
  export function cleanupSignature(src: ImageData, strength: number /* 0..1 */): ImageData;      // transparent background, cropped to ink + 8 px
  export function imageFileToSignature(file: Blob, strength: number): Promise<{ png: Uint8Array; w: number; h: number }>; // browser only
  export const MAX_SIG_WIDTH = 1200; export const MAX_INPUT_SIDE = 2000;
  ```
  - **`cleanupSignature`:** if more than 1% of pixels already have alpha < 255, only crop. Otherwise:
    1. paper = the 90th-percentile luminance, and threshold = `paper × (0.92 − 0.25 × strength)`.
    2. Pixels at or above the threshold become alpha 0.
    3. Below the threshold, keep the colour, with alpha = `min(255, 255 × (threshold − lum) / (0.25 × threshold))`.
  - **`imageFileToSignature`:** decode with `createImageBitmap(file, { imageOrientation: 'from-image' })` so sideways phone photos come upright. Downscale so the longest side is at most `MAX_INPUT_SIDE` before reading pixels. Clean up, then downscale to at most `MAX_SIG_WIDTH` wide and encode as PNG.
  - **`DrawPad`:**
    - Uses Pointer Events with `setPointerCapture`, and `getCoalescedEvents()` where available.
    - Pressure is `e.pressure` for a pen and 0.5 otherwise.
    - The canvas has `touch-action: none` and `overscroll-behavior: contain`, so the page never scrolls or zooms while drawing.
    - Buttons: Clear, Save. It calls `onSave(ink: InkData)`.
    - Ink is drawn with perfect-freehand `getStroke` (size 3, thinning 0.6, smoothing 0.5).
- [ ] **Step 1: Write the failing tests.**
  ```ts
  const ink = strokesToInk([[{x:100,y:100,pressure:.5},{x:160,y:120,pressure:.5}], [{x:110,y:140,pressure:.5},{x:150,y:140,pressure:.5}]]);
  expect(ink.paths).toHaveLength(2);
  // every number in every path is within [0, box.w] / [0, box.h]; box.w ≈ 60 + stroke width + 2×4
  // cleanup: 200×100 ImageData, paper lum 200 (grey), a dark 50×10 block at (60,40)
  const out = cleanupSignature(img, 0.5);
  expect(out.width).toBe(50 + 16); expect(out.height).toBe(10 + 16);
  expect(alphaAt(out, 0, 0)).toBe(0); expect(alphaAt(out, 8 + 25, 8 + 5)).toBe(255);
  // already-transparent input is only cropped: the colours of the ink pixels are unchanged
  ```
  The `imageFileToSignature` limits (12 MP sideways photo → upright, ≤ 1200 px wide, Review Focus 4) are covered in Task 14's e2e, using a fixture JPEG with EXIF orientation 6.
- [ ] **Step 2:** Run `npm test -- ink cleanup`. Expected: FAIL.
- [ ] **Step 3:** Implement `strokesToInk`, `cleanupSignature`, `imageFileToSignature`, `DrawPad`.
- [ ] **Step 4:** Run `npm test -- ink cleanup`. Expected: PASS.
- [ ] **Step 5:** Commit "Add signature drawing pad and photo clean-up".

### Task 11: Signature library and placing signatures and images

**Files:**
- Create: `src/signatures/store.ts`, `src/ui/SignatureSheet.tsx`, `src/ui/UploadSignature.tsx`
- Modify: `src/ui/Toolbar.tsx` (Sign and Image buttons), `src/ui/FieldLayer.tsx` ("Sign here" opens the sheet and places the signature over that field's rect)
- Test: `tests/unit/store.test.ts`, `tests/e2e/signatures.spec.ts`

**Interfaces:**
- Consumes: `DrawPad`, `strokesToInk`, `imageFileToSignature` (Task 10); `Item` (Task 2); `historyReducer` (Task 7).
- Produces:
  ```ts
  export type SavedSignature = { id: string; name: string; createdAt: number } & (
    | { kind: 'ink'; ink: InkData } | { kind: 'image'; png: Uint8Array; w: number; h: number });
  export function listSignatures(): Promise<SavedSignature[]>;   // newest first
  export function saveSignature(s: SavedSignature): Promise<void>;
  export function renameSignature(id: string, name: string): Promise<void>;
  export function deleteSignature(id: string): Promise<void>;
  export function requestPersistence(): Promise<boolean>;         // navigator.storage.persist(); false when unsupported
  ```
  The database is `ts-pdf-editor`, version 1, with object store `signatures` (keyPath `id`).
- Behaviour:
  - **The "My signatures" sheet** is a bottom sheet on phones and a dialog on desktop. It lists saved signatures (preview, name, rename, delete with no confirmation but an Undo toast for 5 s) and offers **Draw new** and **Upload photo**.
  - **Upload:** a file input accepting `image/png,image/jpeg` (the camera can be used on phones). It shows a preview on a checkerboard and a "Clean-up" slider (strength 0–1, default 0.5). Save asks for a name (default "Signature").
  - **Placing:** tapping a saved signature closes the sheet and places it on the current page at the centre of the visible area, width 160 pt with aspect ratio kept, or fitted into the field rect when opened from "Sign here". The item is `ink` or `image`, with `isSignature: true`.
  - **The Image tool** places a PNG/JPG as `image` with `isSignature: false`, at most 50% of the page width.
  - `requestPersistence()` is called the first time a signature is saved.
- [ ] **Step 1: Write the failing tests.**
  - `store.test.ts` with `fake-indexeddb/auto`: save → list returns it; rename persists; delete removes; list order is newest first.
  - `signatures.spec.ts` (both projects; on mobile, draw with CDP `Input.dispatchTouchEvent` touchStart/Move/End):
    - Draw and save a signature, reload the page: it's still listed.
    - Place it on `label.pdf`: an item with `data-kind="ink"` appears.
    - Upload `tests/fixtures/sig-photo.jpg` (grey paper, dark scribble; add it to `make-fixtures`) and save: the preview has transparent corners.
    - Delete it, then Undo in the toast: it's back.
    - On `form.pdf`, "Sign here" places the signature inside `managerSig`'s rect.
- [ ] **Step 2:** Run `npm test -- store` and `npm run e2e -- signatures`. Expected: FAIL.
- [ ] **Step 3:** Implement the store and the UI.
- [ ] **Step 4:** Run both. Expected: PASS.
- [ ] **Step 5:** Commit "Add on-device signature library, upload and placement".

### Task 12: Pen, marker and eraser (Edge-style drawing)

**Files:**
- Modify: `src/draw/strokes.ts` (add hit-testing), `src/ui/Toolbar.tsx` (Pen ▾, Marker ▾, Eraser), `src/ui/ItemLayer.tsx` (draw/erase capture layer, stroke rendering), `src/ui/usePinchZoom.ts` (two-finger pan in drawing modes)
- Create: `src/ui/DrawLayer.tsx`
- Test: `tests/unit/strokes.test.ts` (extend), `tests/e2e/draw.spec.ts`

**Interfaces:**
- Consumes: `strokeOutlinePath` (Task 5); `historyReducer` with `add` and `removeMany` (Task 7); `ColorPicker`, `WidthPicker` (Task 9); `PEN_RGB`, `MARKER_RGB`, `PEN_WIDTHS`, `MARKER_WIDTHS`, `MARKER_OPACITY`, `StrokePoint` (Task 2).
- Produces:
  ```ts
  export function strokeHit(item: Extract<Item, { kind: 'stroke' }>, p: Point, radius: number): boolean; // distance from p to any segment of item.points <= item.width / 2 + radius
  export function strokesHitByPath(items: Item[], page: number, path: Point[], radius: number): string[]; // ids of stroke items on that page touched by any point or segment of path
  export const ERASER_RADIUS = 6; // view points, before zoom
  ```
- Behaviour:
  - **Pen ▾ and Marker ▾:** tapping the tool selects it. Tapping it again (or the ▾) opens its palette (8 pen colours or 5 marker colours) and thicknesses. Each tool remembers its own last colour and thickness in `localStorage` (`pdfedit.pen`, `pdfedit.marker`), with defaults from Global Constraints.
  - **Drawing:**
    - `DrawLayer` covers the page overlay with `touch-action: none` while Pen, Marker or Eraser is active. Points are captured with Pointer Events (`setPointerCapture`, `getCoalescedEvents()`), in view points (screen ÷ zoom).
    - A stroke in progress renders live with `strokeOutlinePath`. On pointer-up, dispatch one `add` with the `stroke` item.
    - A pen's `e.pressure` is used. Mouse and touch use 0.5.
    - Marker strokes render under text items and signatures on screen (z-order: marker < everything else) and at 0.35 opacity with `mix-blend-mode: multiply`, matching the export.
  - **Eraser:** during a drag, strokes touched are hidden at once (preview). On pointer-up, one `removeMany` with all touched ids. A simple tap also erases what it touches. Only `stroke` items are erasable.
  - **Touch:** in Pen, Marker or Eraser mode, a single touch pointer draws. When a second touch pointer arrives within the first 150 ms, or at any point, cancel the in-progress stroke (nothing is added) and hand both pointers to `usePinchZoom`, which pans by the midpoint movement and zooms by the distance change. A stylus or mouse always draws.
  - Strokes are selectable with the Select tool (hit test with `strokeHit`) and can be moved or deleted like other items, but not resized.
- [ ] **Step 1: Write the failing tests.**
  ```ts
  const s = { id: 's1', page: 0, kind: 'stroke', tool: 'pen', points: [{x:0,y:0,pressure:.5},{x:100,y:0,pressure:.5}], width: 2, color: 'blue' } as const;
  expect(strokeHit(s, { x: 50, y: 6 }, 6)).toBe(true);     // 6 <= 1 + 6
  expect(strokeHit(s, { x: 50, y: 8 }, 6)).toBe(false);
  expect(strokeHit(s, { x: 110, y: 0 }, 6)).toBe(false);   // past the end
  expect(strokesHitByPath([s, otherPageStroke, textItem], 0, [{x:50,y:-20},{x:50,y:20}], 6)).toEqual(['s1']); // a drag crossing the line between samples still hits
  ```
  `draw.spec.ts` (both projects; on mobile, use CDP touch events):
  - Choose Pen, red, thickness 5, and drag across page 1: one `data-kind="stroke"` item appears. Undo removes it, and Redo brings it back.
  - Choose Marker, yellow, and drag over "Full name:": the item's computed opacity is 0.35. (The exported marker's opacity is already pinned by Task 5's unit test.)
  - Draw three pen lines, choose Eraser, and drag through two of them: one remains. A single Undo restores both.
  - Eraser dragged over a text item and a signature leaves them in place.
  - Reload the page and choose Pen: the last colour and thickness are still selected.
  - Mobile only: in Pen mode, a two-finger drag scrolls the document and adds no stroke, and a pinch changes the page width.
- [ ] **Step 2:** Run `npm test -- strokes` and `npm run e2e -- draw`. Expected: FAIL.
- [ ] **Step 3:** Implement `strokeHit`, `strokesHitByPath` (point-to-segment distance, plus segment-to-segment distance between consecutive eraser samples so fast drags don't skip lines), `DrawLayer`, the toolbar menus, and the two-finger handover.
- [ ] **Step 4:** Run both. Expected: PASS.
- [ ] **Step 5:** Commit "Add Edge-style pen, marker and stroke eraser".

### Task 13: Saving (download, share, warnings)

**Files:**
- Create: `src/save/deliver.ts`, `src/ui/SaveBar.tsx`
- Modify: `src/ui/Editor.tsx` (Save button, unsaved-changes guard)
- Test: `tests/unit/deliver.test.ts`, `tests/e2e/save.spec.ts`

**Interfaces:**
- Consumes: `exportPdf` (Tasks 5–6), `findUnsupportedChars` (Task 5), `Item` (Task 2).
- Produces:
  ```ts
  export function outputName(original: string, items: Item[]): string;
  export function canShareFiles(): boolean;                                 // navigator.canShare?.({ files: [probe] }) === true
  export function sharePdf(bytes: Uint8Array, name: string): Promise<'shared' | 'cancelled'>;
  export function downloadPdf(bytes: Uint8Array, name: string): void;      // object URL + <a download>, revoked after use
  ```
- Behaviour:
  - Save loads `/fonts/NotoSans-Regular.ttf` once and caches it.
  - If any text contains unsupported characters, show "These characters can't be saved and will be left out: …" with **Save anyway** and **Go back**.
  - Then export. On a computer, download. Where `canShareFiles()` is true, show **Share** (primary) and **Download**.
  - While exporting, show a spinner and disable Save.
  - `beforeunload` warns when there are unsaved items or field values. Clear the flag after a successful save, and set it again on the next change.
- [ ] **Step 1: Write the failing tests.**
  ```ts
  expect(outputName('Contract.PDF', [inkSig])).toBe('Contract-signed.pdf');
  expect(outputName('form.pdf', [textItem])).toBe('form-edited.pdf');
  expect(outputName('scan', [])).toBe('scan-edited.pdf');
  expect(outputName('a.b.pdf', [imgNotSig])).toBe('a.b-edited.pdf');
  ```
  `save.spec.ts` (desktop):
  - Add text next to "Full name:" and a drawn signature, then Save. The download is named `label-signed.pdf`. Read it with pdf.js in the test: the typed text is found at the label's baseline (±0.5 pt).
  - Save a second time without changes: it gives the same text positions (Review Focus 1, end to end).
  - Typing "Ada 😀" shows the unsupported-character warning, naming 😀.
- [ ] **Step 2:** Run `npm test -- deliver` and `npm run e2e -- save`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run both. Expected: PASS.
- [ ] **Step 5:** Commit "Add saving with download, share sheet and warnings".

### Task 14: Hardening, privacy check, deploy notes

**Files:**
- Create: `tests/e2e/privacy.spec.ts`, `tests/e2e/photo.spec.ts`, `tests/fixtures/sig-sideways.jpg` (4000×3000, EXIF orientation 6, via `make-fixtures`), `deploy/Caddyfile.snippet`, `docs/manual-device-check.md`
- Modify: `README.md`, `index.html` (CSP meta as a fallback)

**Interfaces:**
- Consumes: the whole app.
- Produces: the Caddy site block for `pdf.trucksoft.com.ng`, serving `dist/` with `try_files {path} /index.html` and this header:
  `Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'`
  It also sets long cache headers for hashed `/assets/*` and `no-cache` for `index.html`.

- [ ] **Step 1:** Write `privacy.spec.ts`. Record every request during the full flow (open `form.pdf`, fill, sign, upload a photo signature, draw with pen and marker, erase, save). Assert that every request URL has the app's origin, and that no request body contains the bytes `%PDF`.
- [ ] **Step 2:** Write `photo.spec.ts` (Review Focus 4). The fixture's scribble is horizontal when the photo is viewed upright, so it's vertical in the stored pixels. Upload it as a signature, then assert:
  - the saved signature has `w > h` (it came out upright) and `w ≤ 1200`;
  - the step finishes in under 5 s on desktop.
- [ ] **Step 3:** Run `npm run e2e`. Fix anything red. Expected: the whole suite PASSES on both projects.
- [ ] **Step 4:** Write `docs/manual-device-check.md`: a checklist for a real iPhone (Safari) and a mid-range Android (Chrome).
  - Open from Files or Drive.
  - Pinch zoom.
  - Draw a signature with a finger without the page moving.
  - Pen and marker with a finger. Two-finger scroll while the pen is on. Eraser.
  - Upload a camera photo.
  - Share to WhatsApp.
  - Open the result in Adobe Reader and in Chrome, and print one.
  - Open a 50-page / 20 MB PDF without the browser crashing.

  Also add a test matrix row for Windows Chrome and Edge with a trackpad.
- [ ] **Step 5:** Update `README.md`: what it is, `npm install`, `npm run dev`, `npm test`, `npm run e2e`, `npm run build`, and the deploy notes. Deploy = copy `dist/` to the server folder and add `deploy/Caddyfile.snippet` to Caddy. That's done by IT, not by an agent: the server rules forbid agents changing it directly.
- [ ] **Step 6:** Commit "Add privacy and photo end-to-end checks, CSP and deploy notes".

---

## Spec coverage check

| Spec item | Task |
|---|---|
| Open, view, scroll, zoom | 1, 8 |
| Add text anywhere, size, colour, drag | 9 |
| Snap to label | 4, 9 |
| Fill form fields; flatten filled, keep blank live | 6, 9 |
| Signature library: draw, upload + clean-up, name, delete, place repeatedly, on-device only, persistence | 10, 11 |
| Images (transparent PNG kept) | 5, 11 |
| Tick, cross, line, rectangle, date stamp (pen palette) | 5, 9 |
| Pen, marker (palettes, thicknesses, remembered), stroke eraser, two-finger scroll while drawing | 5, 12 |
| Select, move, resize, delete, undo/redo (one step per line and per erase drag) | 7, 9, 12 |
| Save: name suffix, download, share on phones, original untouched | 3, 5, 13 |
| Phone handling: picker, fit width, pinch, drag items, lazy render | 8, 9, 12, 14 |
| Restricted PDFs supported, password PDFs refused with message | 3, 8 |
| Existing digital signature warning | 3, 8 |
| Unicode font, accented names; tone-mark limit | 5 |
| Nothing leaves the browser | Global Constraints, 14 |
| WYSIWYG in Reader/Chrome/print | 5, 12, 13, 14 (manual) |
| Static hosting via Caddy, no running service | 14 |
