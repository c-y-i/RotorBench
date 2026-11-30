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

<!-- impeccable:design-map -->
Name: RotorBench
Colors: primary: gold #e9b641; secondary: violet #8f7bff; tertiary: blue #5b95ff; neutral: carbon-0 #0a0b0d; tertiary: teal #3fcdc1; tertiary: green #4cc58f; tertiary: amber #ffa24a (+2 more in the sidecar)
Fonts: Barlow Condensed (specimen, display, headline, title, label); Barlow (body); Martian Mono (data)
Spacing: 1 4px, 2 8px, 3 12px, 4 16px, 5 24px, 6 32px, 7 48px
Radius: control 3px, card 4px, panel 6px
North Star: "The Carbon Cut-Sheet"
Rules:
- The One Gold Rule. Each view gets exactly one gold control: the next action.
- The One Job Rule. Every anodized hue has one meaning, and it is always paired with a text label.
- The Mono Is Data Rule. Martian Mono marks a value: a measurement, ID, count or check line.
- The Specimen Rule. When a single number is the message, set it in condensed 700 at specimen scale with its unit small and in `ash-2`.
- The Plate Not Shadow Rule. Raise a plate by moving it one step up the carbon ramp or giving it a `hairline-strong` edge, never by adding a drop shadow.
Elevation:
- Soft: 0 24px 60px rgba(0,0,0,.55)
- Card: 0 1px 0 rgba(255,255,255,.03) inset, 0 10px 24px rgba(0,0,0,.35)
- Ground: the viewer ground defaults to carbon-0.
- Lighting: a hemispheric light at 0.9 with a violet-grey ground colour, a key light at 1.4, and a violet-tinted rim light at 0.7.
- Dark-material lift: glTF PBR materials darker than a 0.2 albedo luminance are lifted to that floor, with a slight blue bias, so carbon parts read against carbon ground.
- Procedural parts: PART_COLORS
Don't:
- Don't use gold for selection, status, decoration or a second action.
- Don't add drop shadows or hover lifts to plates.
- Don't set headings, buttons or prose in Martian Mono.
- Don't add a second authored motion moment or ambient looping animation.
- Don't introduce white or light card surfaces, account or profile UI, or rounded pill shapes.
Do:
- Do keep exactly one gold control per view, for the next action, and make every other button a carbon plate.
- Do pair every anodized hue with a text label, and keep each hue to its one job.
- Do raise plates by carbon step and hairline, using 3/4/6px corners.
- Do set lone numbers at specimen scale with a small `ash-2` unit, and set values in Martian Mono.
- (+2 more)
Full: .impeccable/design-full.md (read a section when you need its detail)
