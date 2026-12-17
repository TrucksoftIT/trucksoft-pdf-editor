# TruckSoft PDF Editor: design

Date: 2026-12-17
Status: draft, awaiting approval

## Intent and why

TruckSoft office staff regularly have to fill in and sign PDFs: forms with blanks such as "Full name:", "Date:" and "Signature:", agreements, and supplier and customer paperwork. Today that means a paid desktop PDF tool for each person, printing and scanning, or uploading company documents to free websites.

We want one in-house tool where a staff member opens a PDF, adds what's needed (their name, a date, a signature, a stamp, a tick) and downloads the finished copy. The documents never leave their computer.

## Who uses it

- Office staff on a Windows computer with a mouse or laptop trackpad, in a desktop browser (Chrome or Edge).
- The same staff **doing the whole job on a phone**: open the PDF, add text, sign and save it, all on the phone (Android Chrome and iPhone Safari). The phone is a full way of using the editor, not a lesser one, so every goal below must be comfortable at phone width with touch.

## Goals (v1)

1. **Open** a PDF from the computer (file picker or drag and drop). View every page, scroll, and zoom.
2. **Add text** anywhere on a page.
   - Click a spot and a text box appears there with the cursor in it. Type. Drag it to adjust.
   - Choose the size (preset list) and the colour (from the pen palette in goal 6a).
   - **Snap to the line:** when the click lands just after existing text on the same line (for example, right after "Full name:"), the new text's baseline lines up with that line, and its size defaults to roughly the size of the label. Read text positions from the page (pdf.js text content) to do this. If no text is nearby, place the text exactly where the user clicked.
3. **Fill real form fields.** If the PDF has fillable fields (AcroForm text fields, checkboxes, dropdowns), show them as editable inputs in place, and write the values into the fields on save.
4. **Sign, from a saved signature library.** A "Sign" button opens "My signatures": the signatures saved in the app on this device, plus two ways to add a new one.
   - **Draw one.** A drawing pad that works the same with a mouse, a trackpad (click-and-drag), a finger or a stylus (Pointer Events). The page must not scroll or zoom while drawing. Ink is smooth, not jagged, and kept as vector strokes so it stays sharp at any zoom and in print. Clear, then Save.
   - **Upload one.** A photo or scan of a paper signature (PNG or JPG, from the phone camera or files). The app crops it to the ink and makes the paper background transparent, so it sits cleanly on the page and doesn't show as a white or grey box. Show a preview and let the user adjust the clean-up strength before saving. A PNG that is already transparent is kept as is.
   - Saved signatures can be named (for example "Full signature" and "Initials") and deleted.
   - Tap a saved signature to place it on the page, then move and resize it like any object. The same signature can be placed several times (for example initials on every page).
   - Signatures are stored only on this device, in this browser. They are never uploaded. Clearing the browser's data, or using another device, means saving them again there. Office computers may be shared, so deleting a signature must be obvious and immediate.
5. **Insert images.** PNG or JPG (a company stamp, logo or photo), placed, moved and resized with the aspect ratio kept. Transparent PNGs stay transparent.
6. **Objects:** tick ✓, cross ✗, straight line, rectangle (outline), and a date stamp. All use the pen palette. The date stamp inserts today's date as editable text in DD/MM/YYYY format.
6a. **Draw like Microsoft Edge's PDF reader.**
   - **Pen:** freehand drawing with a mouse, trackpad, finger or stylus. 8 colours (black, dark blue, blue, red, green, orange, purple, grey) and 5 thicknesses. Lines are smoothed and kept as vectors, so they stay sharp when zoomed or printed.
   - **Marker:** freehand and see-through (the text underneath stays readable). 5 colours (yellow, green, pink, light blue, orange) and 3 thicknesses. This replaces the box highlighter.
   - **Eraser:** a stroke eraser like Edge's. Touching a pen or marker line removes that whole line. It erases only pen and marker lines. The original document and added text, signatures, images and objects are untouched by it (they're removed with Delete).
   - The toolbar remembers the last colour and thickness used for pen and marker separately.
   - **On phones and touchscreens**, while Pen, Marker or Eraser is active, one finger draws or erases, and two fingers scroll and pinch-zoom (as in Edge). With Select active, one finger scrolls.
   - Each line drawn is one undo step, and each eraser drag (however many lines it removes) is one undo step.
7. **Edit what you added.** Select, move, resize, delete (Delete key and a button), and undo/redo (Ctrl+Z / Ctrl+Y and buttons). Only items added in this session can be changed. The original page content is never editable.
8. **Save** the finished PDF. The filename is the original name plus `-signed` (or `-edited`). The original file is never modified.
   - On a computer, it downloads.
   - On a phone, offer **Share** through the phone's share sheet (WhatsApp, email, Files, Drive) where the browser supports sharing files, and **Download** as well. iPhone Safari handles plain downloads awkwardly, so Share is the main path there.
9. **Phone handling.** Open the PDF through the phone's file picker (Files, Drive, downloads). Pages fit the screen width. Pinch to zoom and scroll the document, but a drag that starts on an added item moves that item. Toolbars stay reachable with a thumb. Large documents must not crash the phone's browser (render pages lazily, at a resolution suited to the screen).

## Non-goals (v1)

- Editing, deleting or retyping text that is already in the PDF.
- Scanned documents and text recognition (OCR). A scan can still be signed and have text added on top. It just can't be read.
- Cryptographic or certified digital signatures, signing audit trails, or sending documents to other people to sign.
- Storing documents on a server, document history, or sharing inside the app.
- Merging, splitting, reordering, rotating or compressing pages.
- PDFs that need a password to open. Detect these and show a clear "this file is password-protected; remove the password first" message. (Files that open freely but restrict editing are supported. See builder's calls.)
- Sign-in. Nothing is stored server-side, so v1 is an open static site. Staff Portal single sign-on can come later.
- Working offline (installable app). That's a later option.

## Anti-goals (failure even if it "works")

- Any document, or part of one, is sent to a server or third party. All PDF processing happens in the browser. There are no analytics or error-reporting calls that include file contents or names.
- The downloaded PDF looks different from the editor: text in a different place, at a different size, or with missing letters. What you see must be what you get, in Adobe Reader, Chrome and Edge, and in print.
- Names with Nigerian or other accented letters (for example ọ, ẹ, ṣ, é) come out as boxes or garbled text.
- Added items can easily be pulled apart from the page by the recipient. They should be part of the page, not loose annotations.
- The original document is damaged: pages missing, existing form fields broken, quality lowered.

## Constraints

- Runs in the browser only. Hosting is plain static files.
- It will be served from TruckSoft's single shared Windows Server through Caddy, on a subdomain (for example `pdf.trucksoft.com.ng`). There must be no running service, because server RAM is already tight. DNS is wildcard, so no new DNS work is needed.
- The stack matches the ERP admin: React + Vite + TypeScript.
- It's a standalone repo, separate from `trucksoft-platform`, so it isn't held to that repo's work-board and release process.
- Every library must have a licence that allows closed internal use (MIT, Apache-2.0 or BSD). No AGPL engines and no paid SDKs.

## Approaches considered

1. **Standalone in-browser editor. (Chosen.)** A separate static web app. The PDF is opened, edited and saved in the browser. Nothing is stored, it uses almost no server resources, and it ships soonest. There is no shared document history, which is acceptable because nobody asked for it. It can later move into the ERP or behind Portal sign-in without changing the editing code.
2. **A page inside the ERP admin.** The same editor under the ERP's sign-in. Rejected for now: the ERP only builds its current Operations work, and it doesn't store documents yet, so linking documents to trips or drivers (the main reason to put it there) isn't available.
3. **Self-host Stirling-PDF.** It already signs and adds text and images. Rejected because it's a Java service that needs a gigabyte or more of RAM the server can't spare, and because its tool-by-tool forms make "click next to 'Full name:' and type" awkward.

We also considered editing existing text (cover-and-retype, or a commercial SDK for true in-place editing). It was dropped from scope by the user: adding text is enough.

## Decided

- Option 1, standalone in-browser editor.
- Add text only. Existing text is never edited.
- Users are office staff, on a computer or doing the whole job on a phone.
- Signatures come from a saved library in the app (drawn or uploaded as an image), stored on the device.
- Feature set as in Goals, including the objects list (tick, cross, line, rectangle, date stamp).
- Edge-style Pen, Marker and stroke Eraser with colour palettes and thicknesses (goal 6a), added 2026-12-17 after the first approval and approved by the user.

## Builder's calls already made (can be revisited)

- **Libraries:** `pdfjs-dist` (render pages, read text positions for snap-to-line, detect form fields); `pdf-lib` + `@pdf-lib/fontkit` (write the output, fill AcroForm fields, embed fonts and images, draw vector paths); `perfect-freehand` or `signature_pad` for smooth ink. All are permissively licensed.
- **Font:** embed one Unicode sans font (for example Noto Sans, Regular and Bold) with subsetting, so accented and Nigerian-language letters render. Don't rely on the PDF standard fonts, which only cover Western European characters.
- **Flatten on save:** all added items are drawn into the page content. Form fields the user filled in are flattened, so every viewer shows the same thing and the recipient can't change them. **Fields left empty stay live and fillable** (including empty signature fields), so a document that needs a second signer or a manager's details still works for them. The AcroForm must remain valid after the filled fields are removed.
- **Restriction-only encrypted PDFs** (they open without a password but carry an owner password that limits editing or printing) are common in supplier, bank and government paperwork and must be supported. Decrypt them in the browser before editing, for example with a WASM build of qpdf (Apache-2.0), loaded only when such a file is opened so the normal bundle stays small. Only PDFs that need a password to open are rejected.
- **Coordinates:** keep added items in PDF page coordinates (points), not screen pixels, so zoom never shifts them. Handle page rotation and CropBox offsets.
- **Signature storage:** IndexedDB (drawn signatures as vector strokes; uploaded ones as the cleaned-up transparent PNG), not `localStorage`, which is too small for images. Ask the browser for persistent storage (`navigator.storage.persist()`) so the library isn't cleared silently.
- **Uploaded signature clean-up:** in the browser, on a canvas. Convert to greyscale, threshold against the estimated paper colour, make everything lighter than the threshold transparent, keep the ink colour, crop to the ink's bounding box with a small margin, and cap the stored size (for example 1200 px wide).
- **Tone marks:** v1 supports precomposed accented letters (ọ, ẹ, ṣ, é, à, and so on) via the embedded Unicode font. Stacked or combining tone marks (for example "Ọ̀") aren't positioned correctly by pdf-lib. That's a known v1 limit, and if staff need it, a text-shaping step (harfbuzzjs) can be added later. The user didn't raise it as a need.
- **Existing digital signatures:** if the PDF already carries a cryptographic signature, warn that saving will invalidate it, and let the user continue.

## Left to the builder

- Internal state model, component structure, and how undo/redo is implemented.
- Exact toolbar layout and icons, the zoom steps, and text size presets.
- How close a click must be to existing text to snap, and how the label's font size is estimated.
- Large-file behaviour (render pages lazily). Aim to stay smooth for 50 pages / 20 MB on a typical office laptop and a mid-range Android phone.
- Test on real devices before calling it done: Chrome on Windows, Edge, Android Chrome and iPhone Safari.
- Test approach. At minimum: automated tests for coordinate conversion (including rotated pages) and for generated output (text position, embedded font, flattened fields), plus a manual check that the output is correct in Adobe Reader and Chrome.
- The Caddy config and how the static build reaches the server.
