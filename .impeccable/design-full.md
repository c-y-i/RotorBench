---
name: RotorBench
description: A source-backed FPV build and hardware bench workbench, cut from one carbon sheet.
colors:
  carbon-0: "#0a0b0d"
  carbon-1: "#101215"
  carbon-2: "#16191d"
  carbon-3: "#1d2126"
  carbon-4: "#272c33"
  carbon-5: "#343a43"
  sidebar-carbon: "#08090b"
  hairline: "#262a30"
  hairline-strong: "#3a4049"
  ash-0: "#ecebe6"
  ash-1: "#c2c1bb"
  ash-2: "#94948f"
  gold: "#e9b641"
  gold-hover: "#f4c85c"
  gold-ink: "#15110a"
  gold-text: "#f4d07a"
  gold-wash: "#2a2110"
  gold-line: "#6b5420"
  violet: "#8f7bff"
  violet-text: "#c9bfff"
  violet-wash: "#1e1a3a"
  violet-line: "#4a3f8c"
  blue: "#5b95ff"
  blue-text: "#a9c6ff"
  blue-wash: "#111d33"
  blue-line: "#2c4a80"
  teal: "#3fcdc1"
  teal-text: "#95e8e0"
  teal-wash: "#0d2725"
  teal-line: "#1e5c57"
  green: "#4cc58f"
  green-text: "#97e2bf"
  green-wash: "#0f2619"
  green-line: "#24563d"
  amber: "#ffa24a"
  amber-text: "#ffc792"
  amber-wash: "#2c1c0c"
  amber-line: "#6a431d"
  red: "#ff5f66"
  red-text: "#ffa3a7"
  red-wash: "#331315"
  red-line: "#7a2b30"
typography:
  specimen:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "clamp(150px, 17vw, 300px)"
    fontWeight: 700
    lineHeight: 0.78
    letterSpacing: "-0.015em"
  display:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "clamp(64px, 7.4vw, 124px)"
    fontWeight: 700
    lineHeight: 0.84
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "clamp(2.4rem, 4.2vw, 3.6rem)"
    fontWeight: 700
    lineHeight: 0.88
    letterSpacing: "-0.005em"
  title:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 600
    letterSpacing: "0.02em"
  body:
    fontFamily: "Barlow, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    letterSpacing: "0.14em"
  data:
    fontFamily: "Martian Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 500
    fontFeature: "tnum"
rounded:
  control: "3px"
  card: "4px"
  panel: "6px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "24px"
  "6": "32px"
  "7": "48px"
components:
  button-primary:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.gold-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 22px"
    height: "50px"
  button-primary-hover:
    backgroundColor: "{colors.gold-hover}"
  button-plate:
    backgroundColor: "{colors.carbon-2}"
    textColor: "{colors.ash-0}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  nav-item:
    textColor: "{colors.ash-2}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "46px"
  nav-item-active:
    backgroundColor: "{colors.violet-wash}"
    textColor: "{colors.ash-0}"
  filter-chip:
    textColor: "{colors.ash-1}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "38px"
  filter-chip-active:
    backgroundColor: "{colors.violet-wash}"
    textColor: "{colors.violet-text}"
  input-field:
    backgroundColor: "{colors.carbon-1}"
    textColor: "{colors.ash-0}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    height: "46px"
  source-build-plate:
    backgroundColor: "{colors.carbon-1}"
    textColor: "{colors.ash-0}"
    rounded: "{rounded.panel}"
    padding: "22px 22px 18px"
  run-log:
    backgroundColor: "{colors.carbon-0}"
    textColor: "{colors.ash-0}"
    typography: "{typography.data}"
    rounded: "{rounded.panel}"
---

# Design System: RotorBench

## Overview

**Creative North Star: "The Carbon Cut-Sheet"**

The build is a laser-cut sheet of 3K carbon. Every panel is a plate cut from it: near-black twill ground with a faint 45-degree weave, ash-white engraved hairlines and labels, and anodized-aluminium colours that each do exactly one job. The world is dark by construction (`color-scheme: dark`); there is no light theme. White cards on grey are refused.

Density is a working bench: a left rail, a full-height 3D assembly, a parts manifest, a run log of checks. Display type is condensed and uppercase, set at specimen scale where a number is the point (frame size, prop size, cell count). Data is set in a monospace that reads like engraved part IDs. Depth comes from stacking plates of slightly lighter carbon and from a real 3D scene, not from shadows.

The app has four destinations: Overview, Build, Setup, Saved. There are no accounts or profiles; builds save only in browser storage, so no surface shows sign-in, avatars, or user identity.

**Key Characteristics:**
- Carbon plates (`carbon-0` to `carbon-5`) on a twill ground; engraved 1px hairlines.
- One colour per job: gold = next action, violet = selection, blue = plan/data, teal = measured/live, green = ok, amber = warn, red = conflict.
- Condensed uppercase display and labels; mono for data only.
- Tight corners (3/4/6px).
- One authored motion moment, the Overview fly-through; everything else moves only when the user moves it.

## Colors

A near-black carbon ramp with an ash text ramp, plus seven anodized hues that are never decorative.

### Primary
- **Anodized Gold** (`gold`): the single next action in a view. Examples are "Start a build" on the Overview and Analysis in the build command bar. It also serves as the caret colour and the skip-link. Text on gold is **Gold Ink**. `gold-hover` lightens it on hover.

### Secondary
- **Anodized Violet** (`violet`, `-text`, `-wash`, `-line`): selection and active state. It covers the active rail item, active filter chip, the front face of a drum, a selected part, the view-switch slider, focus outlines (2px, 2px offset) and `accent-color`.

### Tertiary
- **Anodized Blue** (`blue` family): plan, data, links, and estimated or catalog provenance. Links are `blue-text` with a 1px underline. Secondary-button hover goes to `blue-line` / `blue-text`.
- **Anodized Teal** (`teal` family): measured or live. It marks measured fit, a running check, and the run-log light while it is running. The 3D viewer's fit crosses and connectors also use it.
- **Status hues**: `green` = ok, verified or done; `amber` = warn, review, unverified or awaiting; `red` = conflict. Each family pairs a `-text` foreground with a `-line` border on a transparent or `-wash` ground.

### Neutral
- **Carbon 0 to 5**: the plate ramp. `carbon-0` is the page ground and the sunken run log. `carbon-1` is the default plate, inputs and secondary buttons. `carbon-2` is a raised plate, the drum's front face and plate buttons. `carbon-3` is plate hover. `carbon-4` and `carbon-5` are scrollbar thumb and dim engraved indices. `sidebar-carbon` sits under the rail.
- **Hairline / Hairline Strong**: the engraved 1px rules. Use `hairline` between rows and around plates, and `hairline-strong` for table tops, secondary-button borders and status-chip borders.
- **Ash 0 / 1 / 2**: engraved text. Use `ash-0` for primary text and numerals, `ash-1` for body and secondary copy, and `ash-2` for labels, units and muted meta.

### Named Rules
**The One Gold Rule.** Each view gets exactly one gold control: the next action. Save, order, the global mobile "new build" shortcut, and every other button are carbon plates. If two gold controls are visible, one of them is wrong.

**The One Job Rule.** Every anodized hue has one meaning, and it is always paired with a text label. Never use a status hue for decoration, and never use violet to mean "ok" or blue to mean "selected".

## Typography

**Display Font:** Barlow Condensed (500/600/700), falling back to Barlow
**Body Font:** Barlow (400/500/600), falling back to Segoe UI and system-ui
**Label/Mono Font:** Barlow Condensed for labels; Martian Mono (variable 100-800) for data only

All faces are self-hosted woff2 with latin and latin-ext subsets. Numerals are tabular app-wide.

**Character:** A condensed industrial grotesk sets the engraving and the specimen numerals. A quiet Barlow carries reading text. A wide mono marks measured and catalog values like stamped part IDs.

### Hierarchy
- **Specimen** (700, clamp 150-300px, 0.78): fly-through spec numerals with a unit at 0.32em in `ash-2`. Smaller specimens follow the same form: 104px on source-build plates, clamp 56-84px on the build-summary KPIs, 30-34px on the dock status and drum count.
- **Display** (700, clamp 64-124px, 0.84, uppercase): the Overview title. A second line steps down to `ash-2`.
- **Headline** (700, clamp 2.4-3.6rem, 0.88, uppercase): route `h1` and page titles. Section `h2` on the Overview reaches clamp 42-72px.
- **Title** (600, 1.2rem, 0.02em, uppercase, condensed): route `h2`. `h3` drops to Barlow 600 in sentence case.
- **Body** (400, 16px, 1.5): reading copy. Leads run at 18px with 36ch max; descriptions at 14-16px with 52ch max.
- **Label** (600, 12-13px, 0.14em, uppercase, condensed): `dt`s, field labels, metric captions. Buttons and nav use the same face at 15-17px with 0.04-0.08em.
- **Data** (Martian Mono, 11-15px): readout values, counts, run-log lines, nav indices. It is never used for prose or headings.

### Named Rules
**The Mono Is Data Rule.** Martian Mono marks a value: a measurement, ID, count or check line. Headings, buttons and sentences never use it.

**The Specimen Rule.** When a single number is the message, set it in condensed 700 at specimen scale with its unit small and in `ash-2`. Never set it as a coloured badge.

## Layout

- **Shell:** a 232px left rail, with the route stage beside it. At 900px and below, the rail becomes a translucent carbon mobile header plus bottom nav. Controls are at least 44px high.
- **Spacing:** a 4px-based scale (4/8/12/16/24/32/48). Page gutters use `clamp(24px, 4vw, 64px)` on desktop and 16px on narrow screens.
- **Overview, first viewport:** a sticky stage two columns wide. The title column (`minmax(380px, .82fr)`) faces a full-bleed transparent Babylon canvas on a violet-tinted radial over twill. A translucent dock with a 12px blur sits bottom-right.
- **Build:** the 3D viewer takes `clamp(420px, 64vh, 760px)`. The run log sits directly beneath it.
- **Build summary:** a cut-sheet table on a 12-column grid. It has three KPI cells and a four-column spec row, divided only by hairlines with no card backgrounds. On narrow screens it drops to 1 and 2 columns.
- **Breakpoints:** 640px hides drum faces beyond five until expanded; 900px switches to mobile structure and flat fallbacks; 1180px narrows the Overview stage.

## Elevation & Depth

Depth is tonal and spatial, not shadowed. Plates step up the carbon ramp (`carbon-0` ground, `carbon-1` plate, `carbon-2` raised or front). The twill gradient on plates and ground carries the material. Real depth lives in two places only: the 3D assembly, and the CSS 3D of the fly-through and drums (perspective 900-1400px). Overlays over the canvas use `color-mix` carbon at 80-88% with backdrop blur instead of a shadow.

### Shadow Vocabulary
- **Soft** (`box-shadow: 0 24px 60px rgba(0,0,0,.55)`): temporary overlays and dialogs only.
- **Card** (`box-shadow: 0 1px 0 rgba(255,255,255,.03) inset, 0 10px 24px rgba(0,0,0,.35)`): a legacy plate token. Authored carbon surfaces set `box-shadow: none`.

### Named Rules
**The Plate Not Shadow Rule.** Raise a plate by moving it one step up the carbon ramp or giving it a `hairline-strong` edge, never by adding a drop shadow.

### 3D viewer palette
- **Ground:** the viewer ground defaults to `carbon-0`. On the Overview it is transparent (clear colour alpha 0), so the twill shows through and the spec plates sit behind the airframe in Z. Other grounds the user can pick: Graphite, Black, Night blue, Ash, White.
- **Lighting:** a hemispheric light at 0.9 with a violet-grey ground colour, a key light at 1.4, and a violet-tinted rim light at 0.7.
- **Dark-material lift:** glTF PBR materials darker than a 0.2 albedo luminance are lifted to that floor, with a slight blue bias, so carbon parts read against carbon ground.
- **Procedural parts** (`PART_COLORS`):
  - carbon `#34383f` with edge `#5a6069`;
  - violet standoffs `#7a5cff`;
  - motor bells in red `#c8323c` or blue `#2f6fe0`;
  - props CW `#e9ecef` and CCW `#3d8bff`;
  - gold nuts, leads and battery label `#d9a521`;
  - copper `#c69a4a`;
  - near-black PCBs.

## Shapes

Corners are tight and machined: 3px for controls, 4px for cards, 6px for panels and plates. The view-switch slider and status chips go to 2px. The only circle is the 8px run-log status light. Edges are 1px engraved hairlines. A dashed hairline means hidden or empty (a hidden visibility chip, an empty source-build list). Drum edges fade through a horizontal mask (transparent to solid over the outer 9%).

## Components

### Buttons
- **Shape:** 3px corners. Height is 44-50px. Labels are condensed 600 uppercase.
- **Primary (gold):** `gold` ground with `gold-ink` text and a `gold` border. Hover goes to `gold-hover`. Colour transitions run 160ms on `cubic-bezier(.16,1,.3,1)`. One per view.
- **Plate (secondary):** `carbon-1` or `carbon-2` with `ash-0` text and a `hairline-strong` border. Hover moves to `blue-line` / `blue-text`, or to `carbon-3` with `violet-line` in the build bar. Disabled: `ash-2` at 0.55 opacity with a not-allowed cursor.
- **Focus:** a 2px violet outline, offset 2px, on every interactive element.

### Chips
- **Filter chip:** transparent with a `hairline` border and `ash-1` condensed uppercase. A mono count rides at 11px. Active is `violet-wash` / `violet-line` / `violet-text`.
- **Status chip:** 2px corners, transparent, 12px condensed uppercase. Text and border take the status family's `-text` and `-line`: green verified, teal measured, amber review, red conflict, blue estimated or catalog.
- **Visibility chip:** pressed is `carbon-2` with `hairline-strong`. Hidden is transparent with a dashed border.

### Cards / Containers
- **Source-build plate:** twill over `carbon-1`, a `hairline` border, 6px corners, no shadow. It runs top to bottom as specimen size numeral, condensed name with three-line description, mono metric pair over a hairline, status chips, then an action row over a hairline. The front face on the drum moves to `carbon-2` with `violet-line`, and its action text turns `violet-text`.
- **Cut-sheet table:** no plate at all. A `hairline-strong` top rule and `hairline` dividers between cells hold the condensed labels, specimen KPIs and spec rows.

### Inputs / Fields
- **Style:** `carbon-0` or `carbon-1` ground, `hairline` border, 3px corners, `ash-0` text, `ash-2` placeholder, 46px tall.
- **Focus:** the border shifts to `violet-line`, plus the global violet outline.

### Navigation
- **Rail:** twill over `sidebar-carbon`. Items are condensed 600 16px uppercase in `ash-2`, 46px tall, with a mono two-digit index (01-04) engraved at the right in `carbon-5`. Hover is `ash-0` on `carbon-2`. Active is `violet-wash` with a `violet-line` edge, while the icon and index turn `violet-text`. The items are Overview, Build, Setup and Saved, then a Legal link in the footer.
- **Mobile (at most 900px):** a carbon header and bottom nav at 88% opacity. The active item is `violet-wash` / `violet-text`. The header's new-build shortcut is a carbon plate, never gold.

### Overview Fly-Through (signature)
Scrolling a 280vh track drives one CSS variable, `--p` (0 to 1), and costs no React renders. The airframe scales from 0.86 to 1.0. Spec plates sit in a `preserve-3d` tunnel behind the transparent canvas. Each plate translates in Z by `(p*3 - k) * 560px` and fades as it passes the viewer. The scroll cue fades out over the first sixth of the run.

### Cylinder Drum (signature)
Source builds line the inside of a cylinder. The front face sits flat and neighbours curve toward the viewer within a 62-degree visible arc. Drag, wheel, arrow keys, step buttons and focus all turn it. On release it springs to the nearest face with a critically damped approach and no overshoot. Step buttons are 46px plates, and a condensed count sits between them.

### Part-Picker Drum
A single-column result list that bends about the reading line as it scrolls. Each row rotates in X by `--drum * -12deg` and scales and fades with the square of its offset. Hover and focus restore full opacity. A selected part is `violet-wash` / `violet-line`.

### Assembly Run Log (signature)
A sunken `carbon-0` panel under the viewer. The head has a status light, a condensed title and a mono summary. The light pulses teal while running, then settles green when done or red on conflict. Each line is mono 12px with an index, a check and its detail, and a status word coloured by its family. Queued lines sit at 0.38 opacity. Lines reveal 110ms apart.

### Motion
- There is one authored motion moment, the Overview fly-through.
- The drums and the view-switch slider (220ms) move only in response to the user. Viewer auto-rotate is also gated on reduced motion.
- With reduced motion or at 900px and below, the fly-through flattens into a static stacked layout: lead numeral, title, viewer, dock. Only the first spec plate stays, and the scroll cue is removed.
- The source-build drum becomes a flat grid with the same buttons in the same order, so nothing is reachable only by motion.
- Under reduced motion, the part-picker drum is removed, the run-log pulse stops, and all log lines show at once.

## Do's and Don'ts

### Do:
- **Do** keep exactly one gold control per view, for the next action, and make every other button a carbon plate.
- **Do** pair every anodized hue with a text label, and keep each hue to its one job.
- **Do** raise plates by carbon step and hairline, using 3/4/6px corners.
- **Do** set lone numbers at specimen scale with a small `ash-2` unit, and set values in Martian Mono.
- **Do** give every motion a flat or static fallback under `prefers-reduced-motion` and at 900px and below.
- **Do** let the 3D ground be transparent on the Overview so the plates and twill read behind the airframe.

### Don't:
- **Don't** use gold for selection, status, decoration or a second action. Selection is violet.
- **Don't** add drop shadows or hover lifts to plates. Shadows are for transient overlays only.
- **Don't** set headings, buttons or prose in Martian Mono.
- **Don't** add a second authored motion moment or ambient looping animation. The run-log light is the only pulse.
- **Don't** introduce white or light card surfaces, account or profile UI, or rounded pill shapes.
