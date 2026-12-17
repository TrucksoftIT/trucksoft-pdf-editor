# TruckSoft PDF Editor: design

Date: 2026-12-17
Status: draft, awaiting approval

## Intent and why

TruckSoft office staff regularly have to fill in and sign PDFs: forms with blanks such as "Full name:", "Date:" and "Signature:", agreements, and supplier and customer paperwork. Today that means a paid desktop PDF tool for each person, printing and scanning, or uploading company documents to free websites.

We want one in-house tool where a staff member opens a PDF, adds what's needed (their name, a date, a signature, a stamp, a tick) and downloads the finished copy. The documents never leave their computer.

## Who uses it

- **Primary:** office staff on a Windows computer with a mouse or laptop trackpad, in a desktop browser (Chrome or Edge).
- **Secondary:** the same staff signing on a phone or touchscreen. Drawing a signature with a finger must work properly. The rest of the editor must be usable on a phone, but it doesn't need to be comfortable there.

## Goals (v1)

1. **Open** a PDF from the computer (file picker or drag and drop). View every page, scroll, and zoom.
2. **Add text** anywhere on a page.
   - Click a spot and a text box appears there with the cursor in it. Type. Drag it to adjust.
   - Choose the size (preset list) and the colour (black or blue).
   - **Snap to the line:** when the click lands just after existing text on the same line (for example, right after "Full name:"), the new text's baseline lines up with that line, and its size defaults to roughly the size of the label. Read text positions from the page (pdf.js text content) to do this. If no text is nearby, place the text exactly where the user clicked.
3. **Fill real form fields.** If the PDF has fillable fields (AcroForm text fields, checkboxes, dropdowns), show them as editable inputs in place, and write the values into the fields on save.
4. **Sign.** A "Sign" button opens a drawing pad.
   - Drawing works the same with a mouse, a trackpad (click-and-drag), a finger or a stylus (Pointer Events).
   - While drawing, the page must not scroll or zoom.
   - Options: Clear, and Use. The finished signature is placed on the page, then moved and resized like any object.
   - Ink is smooth, not jagged, and stored as vector strokes so it stays sharp at any zoom and in print.
   - **Remember on this computer:** checked by default. It keeps the last signature in the browser's local storage, so the next time is one click. A "Forget my signature" control removes it. (Office computers may be shared, so this must be easy to turn off.)
5. **Insert images.** PNG or JPG (a company stamp, logo or photo), placed, moved and resized with the aspect ratio kept. Transparent PNGs stay transparent.
6. **Objects:** tick ✓, cross ✗, straight line, rectangle (outline), translucent highlighter, and a date stamp. The date stamp inserts today's date as editable text in DD/MM/YYYY format.
7. **Edit what you added.** Select, move, resize, delete (Delete key and a button), and undo/redo (Ctrl+Z / Ctrl+Y and buttons). Only items added in this session can be changed. The original page content is never editable.
8. **Download** the finished PDF. The filename is the original name plus `-signed` (or `-edited`). The original file is never modified.

## Non-goals (v1)

- Editing, deleting or retyping text that is already in the PDF.
- Scanned documents and text recognition (OCR). A scan can still be signed and have text added on top. It just can't be read.
- Cryptographic or certified digital signatures, signing audit trails, or sending documents to other people to sign.
- Storing documents on a server, document history, or sharing inside the app.
- Merging, splitting, reordering, rotating or compressing pages.
- Password-protected or encrypted PDFs. Detect these and show a clear "this file is password-protected; remove the password first" message.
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
- Users are office staff, desktop first. Finger signing on phones and touchscreens must work.
- Feature set as in Goals, including the objects list (tick, cross, line, rectangle, highlighter, date stamp).

## Builder's calls already made (can be revisited)

- **Libraries:** `pdfjs-dist` (render pages, read text positions for snap-to-line, detect form fields); `pdf-lib` + `@pdf-lib/fontkit` (write the output, fill AcroForm fields, embed fonts and images, draw vector paths); `perfect-freehand` or `signature_pad` for smooth ink. All are permissively licensed.
- **Font:** embed one Unicode sans font (for example Noto Sans, Regular and Bold) with subsetting, so accented and Nigerian-language letters render. Don't rely on the PDF standard fonts, which only cover Western European characters.
- **Flatten on save:** all added items are drawn into the page content. Filled form fields are flattened too, so every viewer shows the same thing and the recipient can't move the signature.
- **Coordinates:** keep added items in PDF page coordinates (points), not screen pixels, so zoom never shifts them. Handle page rotation and CropBox offsets.
- **Signature storage:** vector strokes as JSON in `localStorage`, behind "Remember on this computer".
- **Existing digital signatures:** if the PDF already carries a cryptographic signature, warn that saving will invalidate it, and let the user continue.

## Left to the builder

- Internal state model, component structure, and how undo/redo is implemented.
- Exact toolbar layout and icons, the zoom steps, and text size presets.
- How close a click must be to existing text to snap, and how the label's font size is estimated.
- Large-file behaviour (render pages lazily). Aim to stay smooth for 50 pages / 20 MB on a typical office laptop.
- Test approach. At minimum: automated tests for coordinate conversion (including rotated pages) and for generated output (text position, embedded font, flattened fields), plus a manual check that the output is correct in Adobe Reader and Chrome.
- The Caddy config and how the static build reaches the server.
