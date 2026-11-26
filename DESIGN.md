---
name: CRM Builders
description: A flat financial ledger for construction project decisions.
colors:
  ground: "#f2f4f7"
  surface: "#fff"
  raised: "#e9edf1"
  border: "#dfe3e8"
  rule: "#edf0f3"
  control: "#a5adb7"
  text: "#171b21"
  muted: "#606974"
  subtle: "#737b85"
  data: "#1d5fbf"
  comparison: "#8a939e"
  negative: "#b52b32"
  positive: "#267138"
  focus: "#1d5fbf"
typography:
  headline:
    fontFamily: "Geist Variable, Arial, sans-serif"
    fontSize: "24px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-.025em"
  title:
    fontFamily: "Geist Variable, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0"
  body:
    fontFamily: "Geist Variable, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0"
  label:
    fontFamily: "Geist Variable, Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0"
  metric:
    fontFamily: "Geist Variable, Arial, sans-serif"
    fontSize: "30px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-.035em"
rounded:
  field: "5px"
  control: "6px"
  panel: "8px"
  dialog: "12px"
spacing:
  step-4: "4px"
  step-8: "8px"
  step-12: "12px"
  step-16: "16px"
  step-20: "20px"
  step-24: "24px"
  step-32: "32px"
components:
  button-primary:
    backgroundColor: "{colors.text}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "7px 12px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "7px 12px"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
    padding: "20px"
---

# Design System: CRM Builders

## Overview

**Creative North Star: "Achromatic Ledger"**

An achromatic ledger for a director comparing construction project profit with budget. Cool gray canvas, flat white panels and ink controls keep the working surface quiet; blue identifies actual chart data, while gray dashed lines identify plan.

The shipped system prioritizes numerical comparison and document drilldown. This documents the implemented dashboard, P&L, cash flow and financial registers, not a claim that a full concept workshop, seed, quality bar or decision comparison was completed.

**Key Characteristics:**
- Flat bordered panels on a cool gray canvas.
- Tabular figures and explicit fact/plan hierarchy.
- Labeled navigation, filters and honest source states.

## Colors

### Primary
Data blue identifies actual trend values and keyboard focus. Ink is the primary action fill. Positive green and negative red communicate financial meaning, with supporting labels and values.

### Neutral
Ground is the application canvas; surface is white panel material. Raised supports hover and avatars; border defines panels; rule separates rows and tracks. Control is the stronger field stroke. Muted and subtle support secondary information; comparison identifies plan. Frontmatter preserves the CSS source values.

**The Series Identity Rule.** Keep actual blue and plan gray dashed; accompany both with text labels.

## Typography

Geist Variable with Arial and sans-serif fallbacks serves all roles. The base is body; headline is page h1; title is section h2; metric is KPI magnitude. No separate display or mono family is established. Labels typically use 11–13px; dense report metadata includes smaller one-off sizes that are not promoted into the reusable ramp. Responsive headings and metrics reduce with available width.

**The Ledger Figures Rule.** Use tabular figures for tables, KPIs and report summaries.

## Layout

Desktop uses a fixed labeled sidebar (248px), a canvas offset by its width, canvas padding (32px 32px 20px) and maximum canvas width (1900px). Dashboard columns are three equal tracks with 16px gaps; the trend spans two, costs one, and KPI/project sections span all columns. The KPI strip has four equal cells. Filters wrap and retain visible labels.

At 1180px the sidebar is 216px and dashboard has two columns; at 900px the sidebar is 198px, KPIs become two columns and chart/cost panels span full width. At 700px navigation becomes an explicit full-screen menu, canvas padding becomes 20px 16px and panel padding becomes 16px. At 1700px canvas side padding grows to 40px. Tables scroll instead of discarding columns. The P&L article column is sticky at 290px, reduced to 168px on mobile; headers stick vertically. The report scroll region is capped at 690px, or 65dvh on mobile.

## Elevation & Depth

Ordinary surfaces are flat, separated by borders, white/gray planes and subtotal fills. The native dialog alone uses the modal shadow (0 12px 40px #0002), with backdrop (#10192366). Net-result rows use a distinct tonal band, rather than shadow.

**The Flat Surface Rule.** Use borders and tonal fills for ordinary panels; reserve the implemented shadow for modal dialogs.

## Shapes

Panels use the panel radius, buttons and navigation use the control radius, fields use the field radius, and dialogs use the dialog radius. Thin tracks have 2px rounded ends. Borders are 1px; keyboard focus is a 2px blue outline offset by 3px, with search focus-within offset by 2px.

## Components

### Buttons
Ink primary and white bordered secondary buttons use 13px text, a 36px minimum height and 7px 12px padding. Primary hover is #303943; secondary hover uses raised. A pressed enabled button scales to .98; disabled buttons reduce opacity to .52. Background/color transitions last 140ms. Icon buttons are 36px square. Reduced-motion disables transitions and pressed scaling.

### Inputs / Fields
Labeled selects and search fields use #f8f9fa backgrounds, a control border and 36px height. Selects become 40px high on mobile. Search uses focus-within to preserve its visible focus outline. Native checkboxes use ink accent.

### Navigation
Muted icon-and-text rows have a 36px minimum height, 7px 12px padding and control corners. Selected and hover fills are #e3e7ec; selected text is ink, weight 500. Future destinations remain disabled with an explicit later label. Mobile rows increase to a 40px minimum height.

### Cards / Containers
White bordered panels use 20px padding on desktop. KPI separators are vertical border rules; mobile KPIs form two rows. The filter container uses 16px padding, reduced to 12px on mobile. No chip/tag primitive is implemented.

### Project Cost to Budget
The signature ratio displays cost actual / cost plan as a percentage and a written status. Its thin track clips at 100%; over-budget states use negative red while retaining the actual percentage. Object names and adjacent arrow actions open the P&L filtered to that object.

### P&L and Documents
Each period cell stacks actual over muted plan. Actual amounts are buttons opening document detail; percentages and accumulated values are plain text. Subtotals, net result and the total column use tonal hierarchy. Native dialog provides document detail, Escape closing and backdrop dismissal; its sticky header remains visible while document tables scroll. Standard width is min(540px, viewport minus 32px), wide detail is min(1080px, viewport minus 32px), and height is capped at 85dvh.

## Do's and Don'ts

### Do:
- Do keep fact above plan within each period cell.
- Do preserve the sticky article column and horizontal financial-table scrolling.
- Do label synthetic data and disconnected external systems explicitly.
- Do preserve visible keyboard focus and reduced-motion behavior.

### Don't:
- Don't use chart blue as a general decorative fill.
- Don't imply live integration or verified company accounting rules from the synthetic dataset.
- Don't remove the numerical cost-to-budget ratio in favor of the clipped track alone.


## Financial registers · 24.11.2026

Cash flow reuses the sticky financial table: actual above plan, signed outgoing payments, category and activity subtotals, opening/closing balances as values instead of drilldown buttons. Actual flow values open the underlying payments. The project view shows flow without an invented project bank balance; account-specific views omit plans that have no account allocation.

Documents, payments, projects, plans and dictionaries use flat register tables with search, a sticky header and paging at 50 rows. Amounts are right-aligned with two decimal places. Forms use visible labels, native required/date validation, a shared dialog and server error feedback. Plan approval names the plan and explains that it becomes immutable.

On phones, common filters open from a labeled button with the current scope, period and scenario. The button retains its full accessible text; its visual line truncates to fit. Tables scroll within their own frame. Form columns and plan lines stack at narrow widths. Minimum secondary text is 11px, raised from older 10px one-offs; the mobile header uses the same 16px outer margin as the canvas. Calculation explanations for cash flow are available in a disclosure beside the report.
