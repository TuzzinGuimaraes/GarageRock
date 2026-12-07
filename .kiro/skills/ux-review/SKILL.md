---
name: ux-review
description: Audit a UI screen, component, or prototype for UX/UI quality and practical usability before it is approved or shipped. Use when the user asks whether a screen follows UX/UI standards, is well planned for real use, or wants a design-level review of a page or prototype (not a code-standards review).
---

Audit a UI surface — a screen, a component, or a prototype variant — against **practical usability** and this repo's own UI standards, before it becomes the base for implementation. This is a **design-level** review: it asks "will a real user succeed with this, and does it match the product's patterns?", not "does the code follow the linter?" (that is `code-review`).

## Model

Run this audit on **Opus 5.5**. It is the default model for any UX/UI audit whenever the invoking instruction does not name one. If the current session is on a weaker model and cannot switch, say so in the report rather than running the audit degraded and presenting it as authoritative.

## Run the audit in a sub-agent

Dispatch the audit to a **sub-agent** (via `orchestrate_subagent`, role `context-gatherer`) so the reading legwork does not pollute the main context, and so the reviewer forms its own view of the code. Give it the surface to review, the primary sources below, and the axes. Have it return a written report; do not have it edit code.

## Feed it the primary sources

The audit is only as good as what the reviewer reads. Point it at, in order:

1. **The surface under review**: the exact file(s) / prototype variant, named precisely.
2. **The requirement**: the issue, spec, or ticket the surface answers — and any reference image (a production screenshot, a design print). The reviewer checks the surface *against* this, so an audit with no requirement can only judge generic heuristics.
3. **The repo's UI patterns**: the shared components the surface should reuse (buttons, cards, inputs), the theming/token setup, and an existing production screen that already does the same job well. A deviation from the house pattern is a finding; the reviewer can only see it if it read the pattern.

## The axes

Have the reviewer work every axis and organise findings **by severity** (blocks approval / should adjust / nice-to-have), each finding citing the specific line or element and proposing a concrete fix:

- **Practical usability**: is the surface self-explanatory? Trace the real task end to end (not just the happy path) and name where the user hesitates, guesses, or loses their place. Does every action give feedback?
- **Discoverability & affordance**: does an interactive element look interactive *before* the user commits? Beware affordances that appear only on hover (invisible on touch and to non-mouse users) and ambiguous overlapping click targets.
- **Visual hierarchy & density**: does the eye land on the right thing first? Is information dense enough to be useful without becoming noise? Do fixed widths break with longer real content?
- **Fidelity to the requirement**: does anything diverge from the reference design or the spec? Name each divergence and whether it is a deliberate, approved extra or an error.
- **Accessibility**: keyboard focus and operation (is a clickable element a real `<a>`/`<button>`, not a `<div>` with `onClick`?), screen-reader labelling, colour contrast (WCAG AA), and touch targets.
- **Missing states**: the states that occupy the *same space* as the happy path and can push the approved layout around — empty, loading, error, permission-blocked, partial/truncated lists, and any domain-specific variant. A surface approved on the happy path alone is one state out of many.
- **Theming**: hardcoded colours that break in the other theme (light/dark); what should become a theme token.

## The verdict

End with a **binary verdict**: is the surface ready to become the implementation base as-is, or what must change first? Call out explicitly which findings *change the markup or layout* (accessibility structure, missing states) — those cannot be deferred to implementation, because the thing approved would not be the thing built. When reviewing a prototype, the fix is usually to fold the blocking findings back into the prototype and re-review, so what gets approved is what ships.
