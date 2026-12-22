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

## Post-deploy smoke test (on the real server, after every deploy)

Do this on a computer, in Chrome, with the developer tools open (F12) on the Console and Network tabs.

- [ ] Open the deployed address. The "Open a PDF" screen appears. Pass: the Console shows no red errors, and nothing mentioning "Content Security Policy".
- [ ] Open a normal PDF, then reload the page and open a restricted (no-edit) PDF. Pass: both open and show their pages.
- [ ] In the Network tab, check that these loaded with status 200 (not red, not blocked): the page's `.js` files, the `pdf.worker...mjs` file, and, for the restricted PDF, the `qpdf...wasm` file. Pass: every request is to the same address as the page, none to another site.
- [ ] Run the two `curl -I` checks from the README deploy section. Pass: `.mjs` is `text/javascript` and `.wasm` is `application/wasm`.
- [ ] Add some text, draw a signature, and Save. Pass: the file downloads and still shows no Console errors.

## Install and offline (phones and computers)

Do this on the deployed site, once per release, on the iPhone and the Android phone, and in Chrome or Edge on Windows.

- [ ] Open the site. Pass: after a few seconds a "Ready to work offline." message appears at the top and fades away by itself.
- [ ] Look for the **Install app** button at the top right of the home page (wait a few seconds on the first visit). Pass: in Chrome or Edge (Android, Windows) tapping it opens the browser's own install prompt; on iPhone (and in Safari on a Mac) it shows the steps, and Close puts you back on the home page. Firefox shows no button.
- [ ] Install it: Android Chrome "Add to Home screen" or "Install app", iPhone Safari Share then "Add to Home Screen", Chrome or Edge the Install icon in the address bar. Pass: an icon with the coloured dots, named "PDF Editor", appears on the home screen or desktop, and opening it shows the editor with no browser address bar.
- [ ] Open the installed app. Pass: there is no Install app button inside it.
- [ ] Switch on aeroplane mode (or turn Wi-Fi off), then close the app completely and open it from its icon. Pass: the "Open a PDF" screen appears.
- [ ] Computer only (Windows and Mac, Chrome and Edge), with the app installed: right-click a PDF in File Explorer or Finder, Open with, PDF Editor. Pass: the browser asks once whether to allow it; after Allow, the PDF opens in the editor in its own app window. A second PDF opened the same way gets a second window, and the first keeps its edits.
- [ ] Android only, with the app installed: in WhatsApp (and again in Files), tap Share on a PDF, then PDF Editor. Pass: the PDF opens in the editor and the address is plain (no `?shared=1`). Repeat in aeroplane mode: it still opens. Share a digitally signed PDF: the signature warning appears first. Share a PDF while another PDF with unsaved edits is open in the app: either a new window opens or Chrome asks before leaving the page; the edits are never lost silently.
- [ ] Still offline, open a PDF, add some text, and Save. Pass: the file downloads or the share sheet opens, and the saved PDF shows the text. Open a restricted PDF as well: it opens too.
- [ ] Back online, deploy a small change (IT), then open the app and wait a moment. Pass: "A new version is ready." with a Reload button appears and the page you were on is not reloaded by itself. Tap the cross: the bar goes away and your work is still there. Reload the app: the new version runs.

## Checklist (phones)

Opening and viewing
- [ ] Open a PDF from Files (iPhone) or Drive (Android) with the "Open a PDF" button.
- [ ] Pinch zoom works on the page and the browser's own page does not zoom (Safari: the toolbar and header stay the same size).
- [ ] One-finger scroll moves the document; the toolbar stays reachable at 375 px wide.
- [ ] On iPhone Safari, open the deployed site with the Web Inspector attached (or, without a Mac, simply open a restricted PDF). Pass: the restricted PDF opens and there are no Content Security Policy errors. This proves Safari honours `'wasm-unsafe-eval'` and runs the WASM; if the restricted PDF fails to open on iPhone only, the policy is the first suspect.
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
- [ ] Save shows the "Save or share" sheet with Share… first. Share to WhatsApp and to Files: the file arrives named `<name>-signed.pdf` (or `-edited.pdf` with no signature). Pass: afterwards Close goes straight back to the open screen (the share counted as saved).
- [ ] In the sheet, Download to this phone saves a plain PDF that opens (Safari: in Downloads in Files; Android: in Downloads).
- [ ] Share… then close the share panel without choosing anything. Pass: no error appears, and Close still asks "Discard your changes?".
- [ ] iPhone slow export: open the 50-page scanned PDF (see Load below), add some text, then Save, Share…. Pass: either the share panel opens, or "Your PDF is ready" appears and its Share button opens the share panel on one more tap. Download from that dialog also works.
- [ ] Type an emoji in a text box, then Save, Share…. Pass: the warning naming the emoji appears before the share panel; Go back shares nothing.
- [ ] Open the saved PDF in Adobe Reader, in Chrome and in Edge: text, signatures and strokes sit exactly where the editor showed them.
- [ ] Print one page: signature and text are in the right place and crisp.

Recent PDFs
- [ ] On a fresh install the home page shows **Recent** with the switch off and no tiles. Open and edit a PDF, go back: still no tiles.
- [ ] Turn the switch on, open a PDF from Files (iPhone) or Drive (Android), add some text and do not save. Then kill the app: swipe it away in the app switcher (or, in the browser, close the tab) within a few seconds of the last change. Reopen the app. Pass: the tile shows page 1, the file name, "Edited today, hh:mm" and "Not saved yet"; tapping it opens the PDF with the text there.
- [ ] Save or share that PDF, Close, and look at the home page. Pass: the tile no longer says "Not saved yet".
- [ ] Remove a tile with its X, then Clear all. Pass: X removes that tile at once; Clear all asks once, then removes them all.
- [ ] Turn the switch off with tiles showing. Pass: it asks "Turn off and delete…"; after yes, close and reopen the app: no tiles, and turning it on again shows the empty message.
- [ ] At phone width the tiles scroll sideways in their own row; the page itself does not move sideways.

Load
- [ ] Open a 50-page scanned PDF of about 20 MB: the browser does not crash or reload the tab; scrolling stays usable; saving completes.

## Checklist (Windows Chrome and Edge, trackpad)
- [ ] Pinch on the trackpad zooms the document, not the browser page.
- [ ] Two-finger scroll moves the document with the pen tool on.
- [ ] Save downloads directly (no Share dialog). Ctrl+S does the same, also while typing in a text box, and the browser's "Save as" window never opens.
- [ ] The ▾ beside Save opens a menu with Download PDF (showing Ctrl+S) and Share…. With the keyboard: Tab to ▾, Enter opens it with Download PDF highlighted, the arrow keys move, Escape closes it and leaves focus on ▾.
- [ ] Share… opens the Windows share panel (Chrome and Edge) listing apps such as Mail, Outlook, Teams or Nearby sharing. Share to Mail or Outlook: the attachment is `<name>-edited.pdf` (or `-signed.pdf`) and opens. Cancelling the panel shows no error.
- [ ] The saved file renders the same in Adobe Reader.

## Checklist (Mac, Safari and Chrome)
- [ ] Save downloads directly; ⌘S does the same and Safari's own "Save As" sheet never opens. The menu shows ⌘S beside Download PDF.
- [ ] Safari: ▾, Share… opens the macOS share menu (Mail, Messages, AirDrop). Share to Mail: the attachment is the edited PDF and opens in Preview.
- [ ] Chrome on a Mac: Share… appears only if Chrome offers file sharing on that version; if it is missing, Download PDF still works.
