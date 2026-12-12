# Margin — design

## Direction contract

- **THESIS:** Margin is a proofreader's galley. Every answer is checked against the page, and you can see the checking happen.
- **OWN-WORLD:** paper white sheets on a pale desk; one ink; a red pencil for citations and marks; a highlighter for the sentence an answer came from. It looks like editing, not like a chatbot.
- **STORY:**
  1. Hero: a question gets an answer with a red citation.
  2. "Watch it read": a pinned page is scanned and highlighted as you scroll.
  3. "Ask": the question is typed, the answer is written, and a red line runs from [1] to the exact sentence.
  4. What it reads.
  5. Three sample sheets stacking.
  6. Honest FAQ.
  7. Wordmark.
- **FIRST VIEWPORT:** a headline on the left. On the right, a real galley sheet with one sentence marked and a margin note answering a question.
- **FORM:** typeset sheets, rules and margin notes. No cards-as-layout, no gradients, no glass.

## Type

All fonts are self-hosted from Fontshare (ITF Free Font License) in `public/fonts`.

- **Sentient** (variable 200–700, roman and italic) is the reading face. It sets document text, headlines and answers. Italic is used only for quoted source text.
- **Switzer** (variable 100–900) is the UI face. It sets controls, labels, chat chrome and numbers (`font-variant-numeric: tabular-nums`).
- **Scale:** 13 / 15 / 17 / 20 / 26 / 36 / 54 / 88 px. Display is capped at 88px (5.5rem). Tracking is -0.035em on display and 0 on body.
- Document measure is 66ch. Line-height is 1.62 for reading and 1.45 for UI.

## Colour

| token | value | use |
|---|---|---|
| `--desk` | `#f2f2ef` | page background behind sheets |
| `--paper` | `#ffffff` | sheets, panels |
| `--ink` | `#141414` | text |
| `--ink-2` | `#55554f` | secondary text (7:1 on paper) |
| `--ink-3` | `#76766f` | tertiary text, large only or ≥4.5:1 on paper |
| `--rule` | `#e3e3de` | hairlines |
| `--pencil` | `#c63c22` | citations, marks, focus (5.1:1 on paper) |
| `--marker` | `#fde68a` | sentence highlight (always behind ink text) |

This is one ink plus one accent. Yellow is never used for text, only behind it.

## Depth

- Sheets use `0 1px 0 rgba(20,20,20,.04), 0 12px 32px -12px rgba(20,20,20,.18)`. Shadows always have an offset; there are no halos.
- Radii are 4px on sheets (paper is barely rounded) and 999px on pills (the island and chips).

## Motion

- **Easing:** exponential out, `cubic-bezier(.16,1,.3,1)`. Durations are 180ms for UI, 420ms for reveals and 1.1s for scroll-to-citation.
- **The one authored moment** is the citation jump: the pane scrolls, the red pencil line draws, and the marker sweeps across the sentence from left to right (a `background-size` animation).
- **Dynamic Island:** a pill whose width springs between states (idle, reading with progress, thinking, answered with N sources, error).
- **Landing:** two pinned, scroll-scrubbed scenes (read, ask), a stacking card scroll and a spring accordion.
- **Smooth scroll:** Lenis on the window for the landing page, and on the document pane in the reader.
- **Reduced motion:** Lenis is off, jumps are instant, pinned scenes show their end state, and there are no sweeps.

## Components

- Island
- AskBar: a rounded field with a cycling placeholder, a source chip and a send button
- Sheet (galley page with ¶ numbers in the margin)
- Cite: superscript red number; a button with a focus ring
- Sources list
- Palette (⌘K)
- Sheet drawer (on mobile, chat sits in a bottom sheet with snap points)
