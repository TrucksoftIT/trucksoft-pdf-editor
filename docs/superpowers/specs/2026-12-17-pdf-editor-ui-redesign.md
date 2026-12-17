# PDF Editor — UI redesign and signature export (short design)

Approved by the user on 2026-12-17 from the inline mockup ("Build as shown"). Extends `2026-12-17-pdf-editor-design.md`; everything there still binds.

## Intent

The editor works; it should now look like a finished TruckSoft internal tool. Calm, rounded, light, in the style of the Dialtone reference shots the user supplied. Tools are grouped and shown as icons, with names on hover, so the toolbar is compact and easy to scan. Separately, staff want to take a saved signature out of the app as an image.

## Goals

1. **Brand mark.** A cluster of round dots taken from the TruckSoft logo's orb (red `#E53935`, orange `#F57C00`, yellow `#FDD835`, light blue `#29A3DD`, TruckSoft blue `#1170B8`) beside "PDF Editor" in TruckSoft blue. Drawn as an SVG in the repo (not a copy of the TRUCKSOFT wordmark). Used in the top bar, on the open screen, and as the favicon.
2. **Look.**
   - Soft grey page background, with white rounded surfaces.
   - Pill-shaped controls (white with a hairline border) and large, light headings.
   - TruckSoft blue for the primary action (Save) and the active tool. The orb's colours are used sparingly, mainly on the open screen's drop card.
   - No heavy shadows.
3. **Toolbar groups, icons only.**
   - Groups: Select | Text (Text, Date, Tick, Cross) | Draw (Pen, Marker, Eraser, Line, Box) | Insert (Signature, Image) | Undo, Redo, Delete (always visible).
   - Each group is a white pill with a small group label on desktop.
   - Pen and Marker keep their colour/width options.
4. **Names.**
   - Desktop: a tooltip with the tool's name (and shortcut where one exists) on hover and on keyboard focus.
   - Every icon button has an `aria-label`.
   - Phone (coarse pointer): a long press shows the name.
5. **Phone layout.**
   - The bottom bar holds Select, Text, Draw, Insert and Undo.
   - Tapping a group opens a one-row tray of its tools just above the bar. Choosing a tool closes the tray and shows that tool's icon on the group button.
   - Delete appears when something is selected.
   - The page scroller keeps at least 60% of a 375×667 screen (R13 still holds).
6. **Open screen.**
   - The brand mark, then a large light heading "Open a PDF" and the line "Add your name, a date or a signature, then save or share it."
   - One warm drop card reading "Drop a PDF here or choose a file". The privacy line "Your file stays on this device. Nothing is uploaded." stays inside it.
7. **Signature export.**
   - Each signature in "My signatures" offers "Download as JPG" and "Download as PNG".
   - Both are about 1200 px wide and named `<signature name>.jpg` / `.png`.
   - JPG: black ink (or the upload's own ink) flattened on white. PNG: transparent background.
   - Computers download directly. Phones use the same Share / Download dialog as PDFs.
   - Nothing leaves the device.

## Non-goals

No dark mode. No change to the editing behaviour, the export, or the privacy and CSP rules.

## Constraints

- **Icons:** Lucide (`lucide-react`, ISC licence), exact-pinned.
- **No web fonts from other origins.** The UI font can stay the system font. Noto Sans stays for document text.
- All existing e2e tests must keep passing. Selectors may move from visible text to `aria-label`/role names.
- **Accessibility:** visible focus rings; tooltips reachable by keyboard focus; 44 px touch targets on touch devices.

## Approaches considered

1. **Restyle in place with CSS variables, plus a Toolbar rewrite (chosen).** The smallest change and keeps the tested behaviour.
2. **Adopt a component library (e.g. Radix plus a theme).** Rejected because it adds dependencies and a visual language not asked for.
3. **Tailwind.** Rejected because it changes how all styling is written, for a single restyle.
