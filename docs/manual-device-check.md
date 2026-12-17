# Manual device check

The automated suite (Vitest and Playwright on desktop Chrome and an emulated Pixel 7) cannot cover
real touch hardware, real Safari or real viewers. Run this before each release on:

- a real iPhone (Safari), and
- a mid-range Android phone (Chrome).

Use a PDF from Files (iPhone) or Drive (Android), plus a restricted PDF and a form PDF.

## Test matrix

| Device | Browser | Input | Done | Notes |
| --- | --- | --- | --- | --- |
| iPhone | Safari | finger | | |
| iPhone + Apple Pencil | Safari | pencil | | |
| Mid-range Android | Chrome | finger | | |
| Android with stylus (if available) | Chrome | stylus | | |
| Windows laptop | Chrome | trackpad | | |
| Windows laptop | Edge | trackpad | | |

## Checklist (phones)

Opening and viewing
- [ ] Open a PDF from Files (iPhone) or Drive (Android) with the "Open a PDF" button.
- [ ] Pinch zoom works on the page and the browser's own page does not zoom (Safari: the toolbar and header stay the same size).
- [ ] One-finger scroll moves the document; the toolbar stays reachable at 375 px wide.
- [ ] A password-protected file shows the exact password message; a restricted (no-edit) file opens.

Text and forms
- [ ] Add text next to a label; it snaps to the baseline. On iPhone, tapping a colour swatch in the text draft does not commit or close the draft.
- [ ] Fill a form field, then tick, cross, line and box tools place correctly.

Signatures
- [ ] Draw a signature with a finger: the page does not scroll or zoom while drawing.
- [ ] Save it, close the tab, reopen the site: the signature is still in the library.
- [ ] Upload a camera photo of a signature (taken in portrait and landscape): it comes out upright and cleaned up, and the app does not freeze.
- [ ] In a private tab, the app shows its "can't save signatures here" message rather than failing silently.

Pen, marker, eraser
- [ ] Pen and marker work with a finger; marker text stays readable underneath.
- [ ] With the pen on, a two-finger drag scrolls the page and a second finger landing mid-stroke hands over cleanly (no stray line).
- [ ] With Apple Pencil or a stylus, the pen takes priority and a resting palm does not draw.
- [ ] The eraser removes whole strokes only, and Undo restores them.

Saving and sharing
- [ ] Save shows the Share / Download dialog. Share to WhatsApp and to Files: the file arrives named `<name>-signed.pdf` (or `-edited.pdf` with no signature).
- [ ] Download in Safari saves a plain PDF that opens.
- [ ] Open the saved PDF in Adobe Reader, in Chrome and in Edge: text, signatures and strokes sit exactly where the editor showed them.
- [ ] Print one page: signature and text are in the right place and crisp.

Load
- [ ] Open a 50-page scanned PDF of about 20 MB: the browser does not crash or reload the tab; scrolling stays usable; saving completes.

## Checklist (Windows Chrome and Edge, trackpad)
- [ ] Pinch on the trackpad zooms the document, not the browser page.
- [ ] Two-finger scroll moves the document with the pen tool on.
- [ ] Save downloads directly (no Share dialog).
- [ ] The saved file renders the same in Adobe Reader.
