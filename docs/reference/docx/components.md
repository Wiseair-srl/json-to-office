# DOCX component reference

The complete catalog of DOCX components: what each one does, every prop it accepts, and a compact example. For the `docx` root and `section` containers, see the [document reference](/reference/docx/document); for a narrative introduction, see [Writing DOCX documents](/guide/writing-docx).

## Overview

| Component                                     | Category               | Children allowed                                                                                                                                      |
| --------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`docx`](/reference/docx/document#docx-root)  | container              | `section` only                                                                                                                                        |
| [`section`](/reference/docx/document#section) | container              | heading, paragraph, image, statistic, table, list, toc, divider, equation, signature-line, highcharts, chart, visual, columns, text-box, block, group |
| [`columns`](#columns)                         | layout                 | same as section, minus `columns` (no nesting)                                                                                                         |
| [`text-box`](#text-box)                       | layout                 | same as section — the box is a one-cell table, so it holds a table, a columns, another text-box                                                       |
| [`heading`](#heading)                         | content                | —                                                                                                                                                     |
| [`paragraph`](#paragraph)                     | content                | —                                                                                                                                                     |
| [`image`](#image)                             | content                | —                                                                                                                                                     |
| [`statistic`](#statistic)                     | content                | —                                                                                                                                                     |
| [`table`](#table)                             | content                | — (a cell's `content` is text, or a `paragraph`, `image`, `visual` or `highcharts`)                                                                   |
| [`list`](#list)                               | content                | —                                                                                                                                                     |
| [`toc`](#toc)                                 | content                | —                                                                                                                                                     |
| [`divider`](#divider)                         | content                | —                                                                                                                                                     |
| [`equation`](#equation)                       | content                | — (`docxjs` only)                                                                                                                                     |
| [`signature-line`](#signature-line)           | content                | — (`docxjs` only)                                                                                                                                     |
| [`highcharts`](#highcharts)                   | content                | —                                                                                                                                                     |
| [`chart`](#chart)                             | content                | —                                                                                                                                                     |
| [`visual`](#visual)                           | content                | —                                                                                                                                                     |
| [`text-space-after`](#text-space-after)       | legacy custom (opt-in) | —                                                                                                                                                     |

Every node is `{ name, props, children? }` plus optional `id` and `enabled` fields; `enabled: false` removes the node from the render. Custom plugin components (see [API reference](/reference/api)) are allowed as children of any container.

| [`block`](#block) | composition | — (defined by `props.blocks`) |
| [`group`](#group) | container | flow components |

### Units at a glance

Different Word constructs use different native units; json-to-office keeps each prop in its natural unit rather than converting behind your back.

| Where                                                           | Unit                                 |
| --------------------------------------------------------------- | ------------------------------------ |
| `spacing` (`before`/`after`), `lineSpacing` `exactly`/`atLeast` | points                               |
| `lineSpacing` `multiple`, and a bare-number line spacing        | multiples of single spacing          |
| Column widths and gaps, table cell padding/height/border size   | points (or `"%"` strings)            |
| Image and text-box `width`/`height`                             | pixels (or `"%"` strings)            |
| Floating offsets, frame width/height, page margins              | twips (1/20 pt; 1440 twips = 1 inch) |
| Visual canvas                                                   | inches                               |

`Spacing` is always `{ before?, after? }` with values ≥ 0 in points (lists add an `item` field).

### Shared text features

`heading` and `paragraph` text supports inline markdown (`**bold**`, `*italic*`, `***bold italic***`, `_underscore variants_`), `\n` line breaks, `[text](url)` hyperlinks (internal bookmark links when the URL starts with `#`; a title after the target, `[text](url "title")` or `[text](url 'title')`, is the ScreenTip Word shows over the link, up to 260 characters; the title is read only after a target with no space in it, so write a space in a titled target as `%20`), `[@id]` cross-references (below), and the placeholders `{PAGE}`, `{TOTAL_PAGES}`, `{DATE}`, `{DATETIME}`, `{YEAR}` and `{SEQ:name}`. Unknown placeholders are kept as literal text. `{SEQ:figure}` is a Word `SEQ` field: every occurrence of the same name counts up in document order — `Figure {SEQ:figure}.` in three captions reads Figure 1, 2, 3 — and the number is written into the field, so headless LibreOffice and the preview PDF show it without recomputing; Word recomputes it on open, so it follows a figure that moves. All text is Unicode NFC-normalized. Image and visual captions support the bold/italic subset.

#### Escaping

A backslash before `*`, `_`, `[`, `]`, `{`, `}` or `\` keeps that character as itself instead of opening syntax. Everything else — `C:\temp`, `50\%` — leaves the backslash alone, so existing text is unaffected.

This matters most for code samples, where the delimiters are ordinary identifier characters: `grant_type=client_credentials` has two underscores, so the span between them reads as emphasis and renders as _granttype=clientcredentials_. Written `grant\_type=client\_credentials`, it renders as typed. In JSON, remember the string escape too — `"grant\\_type"`.

An escape covers exactly one character: `\\_x_` is a literal backslash followed by an emphasized `x`. Escapes are a feature of the inline mini-language, so the paths that render text character for character (image and visual captions) keep the backslash.

#### Formulas

A `paragraph`, a `list` item and a table cell's text take inline formulas between `\(` and `\)`, written in LaTeX: `"The mean \\(\\bar{x} = \\frac{1}{n}\\sum x_i\\) holds."` (every backslash doubled in JSON). Each becomes a native Word equation in the line, the kind Word's equation editor makes and a reader can click into. For a formula on a line of its own, use [`equation`](#equation).

Not `$…$`: in business prose a dollar sign is a price far more often than a formula, so `$5` stays `$5`. Inside the delimiters nothing is markup — `x_1`, `a*b` and `{n}` are LaTeX, not emphasis or a placeholder — and the cost is that a `**bold**` pair cannot straddle a formula. A heading, a caption and a header or footer keep `\(` as typed. A formula that will not convert is refused by validation with `invalid_latex` (`E_INVALID_LATEX` from `jto_validate`) at the text that holds it, with the converter's own message saying where it broke. Formulas need the default `docxjs` renderer; `office-open` refuses them by name.

#### Cross-references

`[@id]` inserts a Word `REF` field pointing at a [numbered heading](#heading-numbering) or a [list item](#list) that declares an `id`. It renders as the target's number and hyperlinks to it, so the number follows the target when sections are reordered.

| Token                | Word switch | Renders                                                     |
| -------------------- | ----------- | ----------------------------------------------------------- |
| `[@id]`              | `\r`        | The number relative to where the reference sits (default)   |
| `[@id:no_context]`   | `\n`        | Only the target's own level counter — `3` for heading 2.1.3 |
| `[@id:full_context]` | `\w`        | The whole number — `2.1.3`                                  |
| `[@id:none]`         | —           | The target's text instead of its number                     |

A heading's `id` is its explicit node `id` if it has one, otherwise a slug of its text (`"Data Sources"` → `data-sources`, disambiguated with `-1`, `-2` on collision). List items take the `id` written on the item.

A reference renders the bare number — `1.1` — while the heading itself renders `1.1.`: the trailing period belongs to the heading's numbering, and Word's reference switches drop it.

```json
[
  {
    "name": "heading",
    "props": { "text": "Field study", "level": 1, "numbering": true }
  },
  {
    "name": "heading",
    "id": "methods",
    "props": { "text": "Methods", "level": 2, "numbering": true }
  },
  {
    "name": "paragraph",
    "props": {
      "text": "Sampling is described in [@methods] ([@methods:none])."
    }
  }
]
```

"Field study" is the document's first level-1 heading, so it numbers `1.` and "Methods" numbers `1.1.` — the paragraph renders as "Sampling is described in 1.1 (Methods)."

Two caveats:

- **The number is cached at generation time.** Word recomputes every field on open (the document sets `updateFields`), but headless LibreOffice — and therefore the PDF export — shows the cached value, so a `[@id]` in a PDF reflects the document as generated. `[@id]` (relative) is the approximation: its true value depends on where the reference sits, which only Word resolves.
- **A reference the pre-pass cannot resolve degrades rather than breaking.** An unknown id renders as the literal `[@id]` text with a warning — never as Word's "Error! Reference source not found". A target that exists but carries no number (a bullet-list item, an unnumbered heading) gets a real field with no cached value: blank until the reader updates fields, and a warning suggesting `:none`.

The `font` prop, where present, is a partial font override with the same fields as a theme font definition: `family`, `size` (8–1638), `color`, `bold`, `fontWeight` (100–900, wins over `bold`), `italic`, `underline`, `lineSpacing`, `spacing`, `characterSpacing` (`{ type: 'condensed' | 'expanded', value }`), `case` (`'none' | 'upper' | 'smallCaps'`).

`case` is display formatting: DOCX writes native caps/small-caps formatting (`w:caps` / `w:smallCaps`) and preserves text, so the run keeps the case it was authored in and Word shows it in capitals or small capitals. `none` turns off a case the paragraph would otherwise inherit from its theme style.

In `lineSpacing`, `value` is points for `exactly` and `atLeast` and a multiple of single spacing for `multiple`. `exactly` pins an absolute line box and clips the glyphs to it, and unlike `size` it has no floor — an empty spacer paragraph legitimately pins a fraction of a point. On a paragraph or heading that has text, a box smaller than the type it holds is reported as [`W_QUALITY_LINE_BOX_COLLAPSE`](/guide/design-quality#built-in-docx-rules).

---

## `heading`

A document heading. Headings feed the [table of contents](#toc) and Word's navigation pane.

| Prop           | Type                                                                                 | Required | Default             | Description                                                              |
| -------------- | ------------------------------------------------------------------------------------ | -------- | ------------------- | ------------------------------------------------------------------------ |
| `text`         | `string`                                                                             | **yes**  | —                   | Heading text (inline markdown supported)                                 |
| `level`        | `1`–`6`                                                                              | no       | `1`                 | Heading level                                                            |
| `font`         | partial font object                                                                  | no       | theme               | Local font override                                                      |
| `language`     | `string` (BCP-47)                                                                    | no       | document `language` | Local proofing language                                                  |
| `noProof`      | `boolean`                                                                            | no       | —                   | Disable spell/grammar check on this heading                              |
| `noProofWords` | `string[]`                                                                           | no       | —                   | Extra no-proof words, merged with the document list                      |
| `alignment`    | `'left'` \| `'center'` \| `'right'` \| `'justify'`                                   | no       | theme               |                                                                          |
| `spacing`      | `{ before?, after? }` (points)                                                       | no       | theme               |                                                                          |
| `lineSpacing`  | `number` \| `{ type: 'single'\|'atLeast'\|'exactly'\|'double'\|'multiple', value? }` | no       | theme               |                                                                          |
| `pageBreak`    | `boolean`                                                                            | no       | —                   | Page break before the heading (`w:pageBreakBefore`, in the same section) |
| `columnBreak`  | `boolean`                                                                            | no       | —                   | Column break before the heading                                          |
| `numbering`    | `boolean`                                                                            | no       | —                   | Auto-number this heading (see below)                                     |
| `keepNext`     | `boolean`                                                                            | no       | —                   | Keep with the next paragraph                                             |
| `keepLines`    | `boolean`                                                                            | no       | —                   | Keep all lines on one page                                               |
| `revision`     | `Revision`                                                                           | no       | —                   | Tracked-change segments (see [Revisions](#revisions-tracked-changes))    |
| `comment`      | `Comment`                                                                            | no       | —                   | Review comment (see [Comments](#comments))                               |

```json
{
  "name": "heading",
  "props": { "text": "Methodology", "level": 2, "keepNext": true }
}
```

### Heading numbering

`numbering: true` puts the heading in the document's multilevel heading numbering — `1.`, `1.1.`, `1.1.1.`, one continuous sequence across the whole document, with the number rendered by Word rather than typed into `text`. The definition binds each level to the matching `Heading1`–`Heading6` style, so Word's own "Continue numbering" UI, the TOC refresh, and `[@id]` cross-references all agree with it.

Turn it on for the whole document through the theme's `componentDefaults.heading.numbering`, and set `numbering: false` on a single heading to opt that one out (an unnumbered appendix title, say). A heading whose level appears before any heading of the level above it numbers with zeros — `2.0.1` — exactly as Word does.

Only numbered headings advance the counters: an unnumbered heading in the middle of a numbered document does not consume a number.

## `paragraph`

Body text. The workhorse component — also used inside headers, footers, table cells, and text boxes.

| Prop           | Type                                               | Required | Default             | Description                                                                                                                                      |
| -------------- | -------------------------------------------------- | -------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `text`         | `string`                                           | **yes**  | —                   | Paragraph text (inline markdown, placeholders, hyperlinks)                                                                                       |
| `font`         | partial font object                                | no       | theme               | Local font override (nested — there are no flat font props)                                                                                      |
| `themeStyle`   | `string`                                           | no       | —                   | Name of a style from the theme's `styles` map                                                                                                    |
| `language`     | `string` (BCP-47)                                  | no       | document `language` | Local proofing language                                                                                                                          |
| `noProof`      | `boolean`                                          | no       | —                   | Disable proofing                                                                                                                                 |
| `noProofWords` | `string[]`                                         | no       | —                   | Merged with the document list                                                                                                                    |
| `boldColor`    | `string`                                           | no       | —                   | Color applied only to `**bold**` segments                                                                                                        |
| `spacing`      | `{ before?, after? }` (points)                     | no       | theme               |                                                                                                                                                  |
| `alignment`    | `'left'` \| `'center'` \| `'right'` \| `'justify'` | no       | theme               |                                                                                                                                                  |
| `pageBreak`    | `boolean`                                          | no       | —                   | Page break before (`w:pageBreakBefore`, in the same section). An empty paragraph with it is Word's manual page break: a `w:br w:type="page"` run |
| `columnBreak`  | `boolean`                                          | no       | —                   | Column break before                                                                                                                              |
| `floating`     | frame object                                       | no       | —                   | Render as a positioned text frame (see below)                                                                                                    |
| `keepNext`     | `boolean`                                          | no       | —                   |                                                                                                                                                  |
| `keepLines`    | `boolean`                                          | no       | —                   |                                                                                                                                                  |
| `id`           | `string`                                           | no       | —                   | Bookmark anchor targeted by internal links `[text](#id)`                                                                                         |
| `revision`     | `Revision`                                         | no       | —                   | Tracked-change segments                                                                                                                          |
| `comment`      | `Comment`                                          | no       | —                   | Review comment (see [Comments](#comments))                                                                                                       |
| `footnotes`    | `Note[]` (min 1)                                   | no       | —                   | Footnote bodies for the `[^id]` markers in `text`                                                                                                |
| `endnotes`     | `Note[]` (min 1)                                   | no       | —                   | Endnote bodies for the `[^id]` markers in `text`                                                                                                 |

The `floating` frame object: `horizontalPosition` / `verticalPosition` as `{ relative: 'margin' | 'page' | 'text', align?, offset? }` (offsets in twips or `"%"` strings), `wrap.type` (`'around'` \| `'none'` \| `'notBeside'` \| `'through'` \| `'tight'` \| `'auto'`), `lockAnchor`, and `width`/`height` in twips.

```json
{
  "name": "paragraph",
  "props": {
    "id": "exec-summary",
    "text": "**Executive summary.** Revenue grew 14% — see [details](#details) or the {YEAR} filing.",
    "boldColor": "1D4ED8",
    "spacing": { "after": 8 }
  }
}
```

## `image`

An embedded picture, with optional caption and floating (anchored) placement.

| Prop               | Type                                | Required  | Default      | Description                                                                                                                                                                                        |
| ------------------ | ----------------------------------- | --------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `path`             | `string`                            | one of ⚠ | —            | File path or URL                                                                                                                                                                                   |
| `base64`           | `string`                            | one of ⚠ | —            | Data URI, e.g. `data:image/png;base64,...`                                                                                                                                                         |
| `svg`              | `string`                            | one of ⚠ | —            | Raw inline SVG markup; stays vector in Word 2016+, intrinsic size from the `viewBox`                                                                                                               |
| `alt`              | `string`                            | no        | —            | Accessibility text                                                                                                                                                                                 |
| `width`            | `number` (px, ≥ 1) \| `"%"` string  | no        | `'100%'`     | Percentages are relative to `widthRelativeTo`                                                                                                                                                      |
| `height`           | `number` (px) \| `"%"` string       | no        | aspect ratio |                                                                                                                                                                                                    |
| `widthRelativeTo`  | `'content'` \| `'page'`             | no        | `'content'`  | `content` = the width it stands in: page less margins, or its text box or column                                                                                                                   |
| `heightRelativeTo` | `'content'` \| `'page'`             | no        | `'content'`  |                                                                                                                                                                                                    |
| `alignment`        | `'left'` \| `'center'` \| `'right'` | no        | theme        | Falls back to `'center'` when the theme sets none                                                                                                                                                  |
| `caption`          | `string`                            | no        | —            | Supports `**bold**`, `*italic*`, `***both***`                                                                                                                                                      |
| `spacing`          | `{ before?, after? }` (points)      | no        | —            |                                                                                                                                                                                                    |
| `floating`         | floating object                     | no        | —            | Anchored placement (see below)                                                                                                                                                                     |
| `locked`           | `boolean`                           | no        | —            | Stop the image being selected with the mouse in Word, so it cannot be dragged, resized, rotated or reformatted: for a logo that has to stay as placed. It is still deleted with the text around it |
| `keepNext`         | `boolean`                           | no        | —            |                                                                                                                                                                                                    |
| `keepLines`        | `boolean`                           | no        | —            |                                                                                                                                                                                                    |

::: warning One source only
Exactly one of `path`, `base64`, or `svg` must be set. Providing two is a semantic validation error (`mutually_exclusive`): _Image component accepts only one source... Use exactly one of "path", "base64", or "svg"._
:::

The `floating` object (shared with [`text-box`](#text-box)):

| Field                | Type                            | Description                                                                                                                             |
| -------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `horizontalPosition` | `{ relative, align?, offset? }` | `relative`: `character` \| `column` \| `margin` \| `page` \| `text`; `offset` in twips or `"%"`                                         |
| `verticalPosition`   | `{ relative, align?, offset? }` | `relative`: `margin` \| `page` \| `paragraph` \| `line` \| `text`                                                                       |
| `wrap`               | `{ type, side?, margins? }`     | `type`: `none` \| `square` \| `topAndBottom` \| `around` \| `tight` \| `through`; `side`: `bothSides` \| `left` \| `right` \| `largest` |
| `allowOverlap`       | `boolean`                       |                                                                                                                                         |
| `behindDocument`     | `boolean`                       | Place behind text                                                                                                                       |
| `lockAnchor`         | `boolean`                       |                                                                                                                                         |
| `layoutInCell`       | `boolean`                       |                                                                                                                                         |
| `zIndex`             | `number` (≥ 0)                  | Stacking order                                                                                                                          |
| `rotation`           | `number`                        | Degrees                                                                                                                                 |
| `visibility`         | `'hidden'` \| `'inherit'`       |                                                                                                                                         |

A floating `image` or `text-box` sits in a paragraph of its own, and that paragraph takes a line. When its `verticalPosition` is relative to the `page` or `margin`, where it is anchored does not move it, so it is anchored in the paragraph before it instead and adds no line; one placed against its `paragraph` or `line` keeps its own paragraph, which is what it is measured from.

```json
{
  "name": "image",
  "props": {
    "svg": "<svg viewBox=\"0 0 100 40\" xmlns=\"http://www.w3.org/2000/svg\"><rect width=\"100\" height=\"40\" fill=\"#2563EB\"/></svg>",
    "width": "40%",
    "alignment": "center",
    "caption": "**Figure 3.** A vector image, crisp at any zoom."
  }
}
```

## `statistic`

A KPI card: a large number with unit, description, and an optional trend indicator. Put several in a [`columns`](#columns) block for a KPI row.

The theme sets its look. On a theme with type roles the figure takes the `stat` role — its size, face, weight and colour, with `small` and `large` a step of the theme's type scale either side — and the unit, trend and description take the `label` role's size: on `consulting`, a 22pt regular figure in the accent over 9pt text. A theme without roles keeps the built-in sizes (28pt bold figure, 20pt `small`, 40pt `large`, unit and trend at half the figure, 10pt description), and a theme that defines the `StatisticNumber` or `StatisticDescription` style decides those outright.

| Prop          | Type                                 | Required | Default | Description                             |
| ------------- | ------------------------------------ | -------- | ------- | --------------------------------------- |
| `number`      | `string`                             | **yes**  | —       | The headline figure                     |
| `description` | `string`                             | **yes**  | —       | What the figure measures                |
| `unit`        | `string`                             | no       | —       | e.g. `"%"`, `"€"`, `"ms"`               |
| `format`      | `string`                             | no       | —       | Number format pattern                   |
| `trend`       | `'up'` \| `'down'` \| `'neutral'`    | no       | —       | Trend direction                         |
| `trendValue`  | `string` \| `number`                 | no       | —       | Trend delta shown next to the indicator |
| `alignment`   | `'left'` \| `'center'` \| `'right'`  | no       | theme   |                                         |
| `spacing`     | `{ before?, after? }` (points)       | no       | —       |                                         |
| `size`        | `'small'` \| `'medium'` \| `'large'` | no       | —       | Card scale: a step of the theme's scale |

```json
{
  "name": "statistic",
  "props": {
    "number": "98.7",
    "unit": "%",
    "description": "Uptime last quarter",
    "trend": "up",
    "trendValue": "+0.3"
  }
}
```

## `divider`

A horizontal divider: the thin line a brand system draws between sections.
Named `divider` rather than `rule`, the typographic term, because "rule" is
already spent here on the [quality lint](/guide/design-quality) and on OOXML's
own `lineRule`.

Word has no divider element. It draws one as a paragraph border on an empty
paragraph, and that is what this compiles to — a real Word object a reader can
select and restyle, not a picture of a line. The component also collapses the
paragraph's own line box, so the divider costs its thickness and its spacing
rather than a full line of invisible type. Hand-rolling that collapse on a
paragraph that _does_ carry text is what
[`W_QUALITY_LINE_BOX_COLLAPSE`](/guide/design-quality#built-in-docx-rules)
reports; this component is the way to draw a line without it.

| Prop        | Type                                                | Required | Default        | Description                                                   |
| ----------- | --------------------------------------------------- | -------- | -------------- | ------------------------------------------------------------- |
| `thickness` | `number` (points, 0.25–12)                          | no       | `1`            | Line weight. OOXML measures borders in eighths of a point     |
| `color`     | hex or theme token                                  | no       | theme `border` | e.g. `"#E6620C"`, `"accent"`                                  |
| `style`     | `'solid'` \| `'dashed'` \| `'dotted'` \| `'double'` | no       | `'solid'`      | `double` draws two lines, so it reads about twice as tall     |
| `width`     | `number` (points) \| `"NN%"`                        | no       | full measure   | How far the line runs                                         |
| `alignment` | `'left'` \| `'center'` \| `'right'`                 | no       | `'left'`       | Which end a partial divider sits at; ignored at full width    |
| `spacing`   | `{ before?, after? }` (points)                      | no       | `6` / `6`      | Room above and below. A separator with no room reads as noise |

```json
{
  "name": "divider",
  "props": { "thickness": 3, "color": "accent", "width": "40%" }
}
```

A partial `width` becomes paragraph indents — a paragraph border spans the
measure between the left and right indents, and `alignment` decides which side
keeps the line. Resolving a percentage or a point width needs a measure, and
the only one available at compile time is the theme's page setup, the same
approximation [`image`](#image) makes for its own percentage widths: inside a
`columns` block or a re-margined section a partial divider is still measured
against the page. The default full-measure divider states no indent at all, so
it is exact wherever it lands. A `width` wider than the measure runs the full
measure and warns.

To draw a _gap_ rather than a line, use an empty paragraph — that idiom is
untouched and needs no border.

## `equation`

A display equation: a formula on its own line, written in LaTeX and drawn as Word's own display equation (`m:oMathPara`) — editable in Word's equation editor, not a picture, and set on a line of its own at full size in LibreOffice as in Word. For a formula inside a sentence, write it in the text between `\(` and `\)` ([Formulas](#formulas)).

| Prop        | Type                                | Required | Default    | Description                                                |
| ----------- | ----------------------------------- | -------- | ---------- | ---------------------------------------------------------- |
| `latex`     | `string` (non-empty)                | **yes**  | —          | The formula in LaTeX math; every backslash doubled in JSON |
| `alignment` | `'left'` \| `'center'` \| `'right'` | no       | `'center'` | Where the equation sits across the measure                 |
| `spacing`   | `{ before?, after? }` (points)      | no       | `6` / `6`  | Room above and below                                       |

```json
{
  "name": "equation",
  "props": { "latex": "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}" }
}
```

The LaTeX is converted by docx's own `latexToMath`, the function the `docxjs` renderer draws the equation with, so a formula that validates is one that renders. It reads what LaTeX, MathJax and KaTeX write: fractions, scripts, roots, sums, integrals and other large operators, functions such as `\sin` and `\lim`, `\left`/`\right` brackets, accents, braces, boxes, fonts such as `\mathbb` and `\mathrm`, `\text`, Greek letters and symbols, and the `matrix`, `cases` and `aligned` environments. Surrounding `$…$`, `$$…$$`, `\(…\)` or `\[…\]` are optional. Colours, sizes and manual spacing are left to Word.

`\tag{1}` numbers an equation: Word 2016 and later put the number at the right margin, while LibreOffice — and so `jto_preview` — shows it after a `#`, as `#(1)`. A command the converter does not know, or an unbalanced brace, is refused by validation with `invalid_latex` (`E_INVALID_LATEX`) at `props/latex`, naming the character where it broke.

Only the default `docxjs` renderer draws equations. `office-open` writes Office Math from a structure of its own and reads no LaTeX, so its schema has no `equation` and validation refuses any formula under it.

## `signature-line`

A line for someone to sign the document on with a digital signature: the object Word's **Insert → Signature Line** makes. It shows an X, the line, and the signer's name and title under it, at the one size Word gives a new line, 192 by 96 points. Every prop is optional; a bare `{ "name": "signature-line" }` is a line with nobody named under it.

| Prop            | Type                                | Required | Default  | Description                                                           |
| --------------- | ----------------------------------- | -------- | -------- | --------------------------------------------------------------------- |
| `signer`        | `string`                            | no       | —        | Name of the person who is to sign, shown under the line               |
| `signerTitle`   | `string`                            | no       | —        | Their title or role, shown under the name                             |
| `signerEmail`   | `string`                            | no       | —        | Their email address; Word keeps it with the line and does not show it |
| `showSignDate`  | `boolean`                           | no       | `true`   | Show the date of signing on the line once it is signed                |
| `allowComments` | `boolean`                           | no       | `false`  | Let the signer add a comment when they sign                           |
| `alignment`     | `'left'` \| `'center'` \| `'right'` | no       | `'left'` | Where the line sits across the measure                                |
| `spacing`       | `{ before?, after? }` (points)      | no       | —        | Room above and below                                                  |

```json
{
  "name": "columns",
  "props": { "columns": 2 },
  "children": [
    {
      "name": "signature-line",
      "props": {
        "signer": "Jane Doe",
        "signerTitle": "Chief Executive Officer"
      }
    },
    {
      "name": "signature-line",
      "props": { "signer": "Mario Rossi", "signerTitle": "Mobility Manager" }
    }
  ]
}
```

The document is written unsigned. The signer signs it in Word for Windows with their own certificate, by double-clicking the line; Word then draws the signature on it. Word for Mac shows the line and keeps it on save, but has no command to sign it. LibreOffice, and so `jto_preview`, reads it as a signature line too. Printed, it is a place to sign by hand.

The name and title under the line are part of a picture Word keeps in the document, set in Calibri: characters Calibri does not have, such as Chinese or Japanese, show as boxes until the line is signed. Every line gets an id derived from its place in the document, so the same document is the same bytes on every render.

Only the default `docxjs` renderer draws signature lines. `office-open` has none, so its schema has no `signature-line` and validation refuses the component under it (`unsupported_renderer_feature`).

## `table`

A **column-based** table: each column declares its header, width, cell defaults, and cells top-to-bottom. Cell `content` is a string or one of `paragraph`, `image`, `visual` and `highcharts` — see [What a cell holds](#what-a-cell-holds).

| Prop                      | Type                                                                                | Required | Default | Description                                                                                                                                                                                                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------- | -------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `columns`                 | `Column[]` (min 1)                                                                  | **yes**  | —       | See the Column table below                                                                                                                                                                                                                                                               |
| `rows`                    | `Row[]`                                                                             | no       | —       | Row-parallel properties, indexed like `cells` (see [Table rows](#table-rows))                                                                                                                                                                                                            |
| `borderColor`             | `string` \| `{ top?, bottom?, left?, right? }`                                      | no       | theme   | Hex without `#`                                                                                                                                                                                                                                                                          |
| `borderSize`              | `number` \| per-side object                                                         | no       | theme   | Points                                                                                                                                                                                                                                                                                   |
| `hideBorders`             | `boolean` \| `{ top?, bottom?, left?, right?, insideHorizontal?, insideVertical? }` | no       | —       | Hide all borders or specific sides. Yields to a side named on a cell or column                                                                                                                                                                                                           |
| `cellDefaults`            | `Cell` defaults object                                                              | no       | —       | Defaults for body cells                                                                                                                                                                                                                                                                  |
| `headerCellDefaults`      | `Cell` defaults object                                                              | no       | —       | Defaults for header cells                                                                                                                                                                                                                                                                |
| `width`                   | `number` (0–100)                                                                    | no       | —       | Table width as a percentage of content width                                                                                                                                                                                                                                             |
| `keepInOnePage`           | `boolean`                                                                           | no       | —       | Sets `keepNext` on all rows to avoid page splits                                                                                                                                                                                                                                         |
| `keepNext`                | `boolean`                                                                           | no       | `false` | Keep the last row attached to the next element                                                                                                                                                                                                                                           |
| `repeatHeaderOnPageBreak` | `boolean`                                                                           | no       | `true`  | Repeat the header row on every page the table spans — set it to `false` to opt out                                                                                                                                                                                                       |
| `floating`                | Floating object (as `image`)                                                        | no       | —       | Position the table on the page instead of in the flow, as Word does with a table moved by its handle: `horizontalPosition` / `verticalPosition` (`relative`, `offset` in twips or `align`), `wrap.margins` for the clearance, `allowOverlap: false` to keep it off other floating tables |

::: warning Header rows repeat by default
The header row emits `<w:tblHeader/>` unless `repeatHeaderOnPageBreak` is explicitly `false`. This changes how existing multi-page tables render: a table that spans a page break now repeats its header on every page instead of showing it once. Pass `"repeatHeaderOnPageBreak": false` to keep the header on the first page only.
:::

**Column**

| Field          | Type                              | Description                                  |
| -------------- | --------------------------------- | -------------------------------------------- |
| `width`        | `number` (points) \| `"%"` string | Unspecified columns share the leftover width |
| `cellDefaults` | Cell defaults                     | Per-column cell defaults                     |
| `header`       | `Cell`                            | Header cell                                  |
| `cells`        | `Cell[]`                          | Body cells, top to bottom                    |

**Cell**

| Field                        | Type                                                                                                          | Description                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `content`                    | `string` \| `paragraph` \| `image` \| `visual` \| `highcharts` \| `(string \| paragraph)[]`                   | Plain text, with the inline formatting syntax, or one component a cell renders, or an array of strings and paragraphs, one paragraph each — see [What a cell holds](#what-a-cell-holds)                                                                                                                                                                       |
| `color`                      | `string`                                                                                                      | Text color. `#`-prefixed hex, a theme color name, or `"auto"`                                                                                                                                                                                                                                                                                                 |
| `backgroundColor`            | `string`                                                                                                      | Cell fill. Same values as `color`, plus `"transparent"` to leave the cell unshaded                                                                                                                                                                                                                                                                            |
| `horizontalAlignment`        | `'left'` \| `'center'` \| `'right'` \| `'justify'`                                                            |                                                                                                                                                                                                                                                                                                                                                               |
| `verticalAlignment`          | `'top'` \| `'middle'` \| `'bottom'`                                                                           |                                                                                                                                                                                                                                                                                                                                                               |
| `font`                       | `{ family?, size?, bold?, fontWeight?, italic?, underline?, case?, characterSpacing?, scale?, lineSpacing? }` | `fontWeight` (100–900) overrides `bold`. `case`, `characterSpacing` and `scale` work as on a paragraph's font. `lineSpacing` (`{ type: 'single'\|'atLeast'\|'exactly'\|'double'\|'multiple', value? }`) sets the cell paragraph's line spacing — `exactly` pins the line height for dense rows (content, padding and row height rules can still grow the row) |
| `borderColor` / `borderSize` | `string` \| per-side object / `number` (points) \| per-side object                                            | Per-cell border override. A side named in a per-side object owns its edge — see the border rules below                                                                                                                                                                                                                                                        |
| `padding`                    | `number` \| `{ top?, bottom?, left?, right? }` (points)                                                       |                                                                                                                                                                                                                                                                                                                                                               |
| `spacing`                    | `{ before?, after? }` (points)                                                                                | Space before and after the cell's paragraph. Overrides the theme's `tableCell` (or `tableHeader`) style; a cell's own value wins over `cellDefaults`, a side at a time.                                                                                                                                                                                       |
| `height`                     | `number` (points)                                                                                             | Minimum row height contribution                                                                                                                                                                                                                                                                                                                               |
| `comment`                    | `Comment`                                                                                                     | Review comment wrapping the cell's content (see [Comments](#comments))                                                                                                                                                                                                                                                                                        |
| `revision`                   | `Revision`                                                                                                    | Word-level tracked change on the cell's text (see [Revisions](#revisions-tracked-changes))                                                                                                                                                                                                                                                                    |

### What a cell holds

A cell renders one paragraph. A string — with the inline formatting syntax — or a `paragraph` gives it its text, styled by the cell's `font`, `color` and alignment, with a `paragraph`'s own `font` and `revision` layered on top. An `image` or a `visual` sits in that paragraph as a drawing, and a `highcharts` chart as the image it renders to.

A cell of several paragraphs holds an array, one item per paragraph: a string, or a `paragraph`. Every paragraph takes the cell's `spacing`, alignment and `font.lineSpacing`; a `paragraph` item may state its own `spacing`, `alignment` and `font.lineSpacing` instead, and `keepNext` or `keepLines` to hold it with the next paragraph or on one page (a boxed example kept whole), and `tabStops` for the tabs in its text. A `paragraph` that is a cell's only content brings its `tabStops` too, so a footer line can put a page number at a right tab. A `comment` on the cell covers its first paragraph, and a cell `revision` cannot be stated on several. An array holds only strings and paragraphs: an `image` or any other component among its items is refused with `unsupported_cell_content` at the item.

```json
{
  "content": [
    "Key message",
    {
      "name": "paragraph",
      "props": {
        "text": "The figure that matters.",
        "spacing": { "before": 4 }
      }
    }
  ]
}
```

Nothing else has a cell form. A `statistic`, `heading`, `list`, `table`, `toc`, `divider`, `columns`, `text-box`, `chart`, `group` or `block` in a cell is refused by validation with `unsupported_cell_content` (`E_UNSUPPORTED_CELL_CONTENT` from `jto_validate`), at the cell's `content`, and the message names what a cell takes. For headline figures side by side, use a [`columns`](#columns) with one `statistic` per column; for a heading or list inside a bordered box, a [`text-box`](#text-box).

A document that reaches generation without that check — a plugin's output, a caller that turned validation off — still renders, but the cell shows a grey `[Unsupported component type: statistic]` and generation warns `W_UNSUPPORTED_CELL_CONTENT` for each such cell. The rendered pass reports the same text on the page as `W_QUALITY_RENDERED_PLACEHOLDER`, at the cell when the document puts it there.

Cell `color` and `backgroundColor` are resolved the same way paragraph and heading `font.color` are: `#RRGGBB` is normalized to bare uppercase hex, and a theme color name (`primary`, `accent`, `text`, ...) resolves to that theme's value. A bare hex without `#` still works for backwards compatibility, but only when it starts with a letter (`F0FDF4`) — a digit-leading one such as `0F0FDF` fails validation, because the shared color pattern accepts only `#RRGGBB` or an identifier.

`"auto"` is accepted on both props and passed through to OOXML unchanged (`w:fill="auto"` / `w:val="auto"`) — it is the one non-hex keyword Word itself understands.

**Border rules.** Borders cascade per side — cell over column over table — and two rules keep a stated side authoritative:

- A side **named** in a per-side `borderColor`/`borderSize` object on a cell or its column (`borderColor: { "right": "EF4130" }`) always renders as stated: it survives `hideBorders`, which only silences inherited table-level borders. A scalar `borderColor`/`borderSize` on a cell restyles its visible borders without unhiding any.
- A named side **owns its shared edge**. Adjacent cells each carry half of every interior edge, and when the halves disagree Word and LibreOffice pick winners differently — a stated red divider could render in Word and vanish from a PDF preview of the same file. The pipeline therefore resolves every interior edge itself (a named side beats an inherited one; two named sides fall to OOXML's weight rules, where the wider then darker border wins) and writes the winner on both cells, so every viewer draws the same table. Naming one side of an edge is enough — the neighbouring cell does not need the matching statement.

`"transparent"` is a **`backgroundColor`-only** sentinel: it suppresses the `w:shd` element so the cell stays unshaded. On `color` there is nothing to suppress and no legal `w:color` value to emit, so it is dropped with a `TABLE_CELL_COLOR_INVALID` warning on stderr and the cell's text takes the table style's color instead. The warning is deduplicated per table, so a whole column of `"transparent"` cells reports once.

Anything else the theme cannot resolve **aborts generation** with a message naming the prop — for example _Invalid table cell color: "accnet". Must be a hex color with # prefix (e.g. "#000000"), a theme color name, or "auto"._ (the `backgroundColor` variant ends `..., "auto", or "transparent" for no shading.`). Failing here is deliberate: the underlying `docx` library rejects every non-hex, non-`"auto"` fill and color value anyway, so passing the value through would fail all the same, deeper down and with an opaque message.

Note the conventions differ between the two color families: `borderColor` (table- and cell-level) is hex **without** `#`, passed to OOXML unchanged, and theme color names are **not** resolved there.

```json
{
  "name": "table",
  "props": {
    "width": 100,
    "headerCellDefaults": { "backgroundColor": "#111827", "color": "#FFFFFF" },
    "columns": [
      {
        "width": "60%",
        "header": { "content": "Milestone" },
        "cells": [{ "content": "Alpha" }, { "content": "GA" }]
      },
      {
        "header": { "content": "Date" },
        "cells": [{ "content": "May 2026" }, { "content": "Sep 2026" }]
      }
    ]
  }
}
```

## `list`

Bulleted or numbered lists with up to nine nesting levels and fully configurable numbering.

| Prop        | Type                                                     | Required | Default        | Description                                                                                                                                                                                                                                                                                 |
| ----------- | -------------------------------------------------------- | -------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `items`     | `(string \| { text, level?, id?, revision? })[]` (min 1) | **yes**  | —              | `level` is 0–8; `id` bookmarks the item (see below)                                                                                                                                                                                                                                         |
| `reference` | `string`                                                 | no       | auto-generated | Numbering configuration ID (share it to continue numbering across lists)                                                                                                                                                                                                                    |
| `levels`    | `Level[]` (1–9 items)                                    | no       | —              | Per-level configuration (see below)                                                                                                                                                                                                                                                         |
| `format`    | LevelFormat \| `'numbered'` \| `'none'`                  | no       | bullets        | Shorthand for the level-0 format                                                                                                                                                                                                                                                            |
| `bullet`    | `string`                                                 | no       | —              | Custom bullet character                                                                                                                                                                                                                                                                     |
| `start`     | `number` (≥ 1)                                           | no       | `1`            | Level-0 starting number (applies with or without `levels`)                                                                                                                                                                                                                                  |
| `font`      | partial font object                                      | no       | theme          | Base run style for every item's text (inline decorators layer on top). Distinct from a level's `font`, which styles the marker glyph only                                                                                                                                                   |
| `spacing`   | `{ before?, after?, item?, itemBefore? }` (points)       | no       | —              | `item` = spacing between items. With `itemBefore`, every item but the first takes that space before it and every item but the last `item` after it, as Word writes a list whose items each carry both; readers that keep the larger of two neighbouring spaces then lay it out as Word does |
| `alignment` | `'left'` \| `'center'` \| `'right'` \| `'justify'`       | no       | —              |                                                                                                                                                                                                                                                                                             |
| `keepNext`  | `boolean`                                                | no       | —              | Set on every item, so the list stays with the text that introduces it                                                                                                                                                                                                                       |
| `keepLines` | `boolean`                                                | no       | —              | Keep all lines of each item on one page                                                                                                                                                                                                                                                     |
| `indent`    | `number` \| `{ left?, hanging? }`                        | no       | —              |                                                                                                                                                                                                                                                                                             |
| `comment`   | `Comment`                                                | no       | —              | Review comment spanning the whole list (see [Comments](#comments))                                                                                                                                                                                                                          |

**Level**

| Field       | Type                                                        | Required | Default | Description                                                                                                                                                                                                        |
| ----------- | ----------------------------------------------------------- | -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `level`     | `0`–`8`                                                     | **yes**  | —       | Which nesting level this configures                                                                                                                                                                                |
| `format`    | LevelFormat                                                 | no       | —       | `decimal`, `upperRoman`, `lowerRoman`, `upperLetter`, `lowerLetter`, `bullet`, `ordinal`, `ordinalText`, `hex`, `chicago`, plus CJK/Hebrew/Arabic/Hindi/Thai formats, `none`, `numberInDash` — 60+ values in total |
| `text`      | `string`                                                    | no       | —       | Visible pattern; `%1`, `%2`, ... are the per-level counters (e.g. `"%1."`)                                                                                                                                         |
| `alignment` | `'start'` \| `'end'` \| `'left'` \| `'right'` \| `'center'` | no       | —       | Number alignment                                                                                                                                                                                                   |
| `indent`    | `{ left?, hanging? }`                                       | no       | —       | Points, converted internally (e.g. `left: 36` ≈ 0.5 in)                                                                                                                                                            |
| `start`     | `number` (≥ 1)                                              | no       | `1`     | Starting value                                                                                                                                                                                                     |
| `font`      | `{ family?, size?, color?, bold?, italic?, underline? }`    | no       | —       | Styles the marker glyph (the number or bullet) only — the list text is unaffected. `size` in points, `color` accepts a hex value or a theme colour token                                                           |

```json
{
  "name": "list",
  "props": {
    "levels": [
      {
        "level": 0,
        "format": "upperRoman",
        "text": "%1.",
        "font": { "color": "primary", "bold": true }
      },
      { "level": 1, "format": "decimal", "text": "%1.%2" }
    ],
    "spacing": { "item": 3 },
    "items": [
      "Definitions",
      { "text": "Services", "level": 1 },
      { "text": "Deliverables", "level": 1 },
      "Term and termination"
    ]
  }
}
```

**Item ids.** An item written as an object may carry an `id`, which bookmarks that item: `[jump](#id)` links to it, and `[@id]` [cross-references](#cross-references) it — rendering its counter (`3`, `c`, `iv`) for a numbered level, or its text with `[@id:none]`. Two lists sharing a `reference` share one counter, so an item in the second list numbers on from the first.

## `toc`

A native Word table of contents built from headings (and optionally custom styles). Word refreshes it as a field.

| Prop                 | Type                                    | Required | Default              | Description                                                                                                                                                                           |
| -------------------- | --------------------------------------- | -------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pageBreak`          | `boolean`                               | no       | —                    | Page break before the TOC                                                                                                                                                             |
| `depth`              | `{ from? (1–6), to? (1–6) }`            | no       | `{ from: 1, to: 3 }` | Heading levels included                                                                                                                                                               |
| `pageNumbersDepth`   | same shape                              | no       | —                    | Which levels show page numbers                                                                                                                                                        |
| `numberingStyle`     | `'numeric'` \| `'bullet'` \| `'none'`   | no       | —                    | Accepted but not applied — Word's TOC field has no numbering switch, so entries inherit numbering from the heading styles they reference; setting it logs a warning during generation |
| `title`              | `string`                                | no       | —                    | TOC heading                                                                                                                                                                           |
| `includePageNumbers` | `boolean`                               | no       | `true`               |                                                                                                                                                                                       |
| `numberSeparator`    | `boolean`                               | no       | `true`               | `true` = tab before the page number, `false` = space                                                                                                                                  |
| `scope`              | `'document'` \| `'section'` \| `'auto'` | no       | `'auto'`             | `auto` = section-scoped when inside a section, else document-wide                                                                                                                     |
| `styles`             | `{ styleId: string, level: 1–6 }[]`     | no       | —                    | Map custom theme styles into TOC levels                                                                                                                                               |

```json
{
  "name": "toc",
  "props": { "title": "Contents", "depth": { "to": 2 }, "pageBreak": true }
}
```

### Cached entries

The field is also written with its entries already filled in, so readers that never refresh fields — headless LibreOffice, and therefore the PDF export path — show the contents rather than nothing but the TOC title.

On the default renderer (`docxjs`) the entries are the headings inside the `depth` range, plus paragraphs whose `themeStyle` this TOC maps through `styles`, restricted to the TOC's own section when it is section-scoped, each linked to its heading and followed by the page it starts on. The pages are laid out at generation time with `docx/layout`, which follows Word's rules and font metrics, so the numbers are Word's as near as that layout knows. A heading numbered with `numbering: true` keeps its number in the entry. Headings in headers and footers, and in shape-mode text boxes, never appear.

- **Laid out to the end**: the page numbers are written and Word opens the document without asking to update fields.
- **Laid out with a guess** — a frame, a floating table, a font the layout has no measurements for, such as Helvetica: the numbers are written from the best guess, and Word still asks to update fields on open, which corrects them.
- **Not laid out** — the layout failed: the entries are written without page numbers, Word asks to update fields, and generation reports `W_DOCX_PAGE_NUMBERS_UNAVAILABLE`.

Only a document with a TOC is laid out; nothing else pays for it. Every entry takes its level's `TOC{level}` style, a mapped style's entries included, as Word does on refresh.

On the `office-open` renderer the entries are the cached copy jto collects before rendering, the same headings without page numbers or entry hyperlinks; Word supplies both on refresh. A TOC in a header or footer is written that way on both renderers.

## `columns`

Side-by-side column layout. Each child fills the next column. Allowed children: everything a section allows except another `columns`.

| Prop      | Type                                   | Required | Default            | Description                                  |
| --------- | -------------------------------------- | -------- | ------------------ | -------------------------------------------- |
| `columns` | `number` (≥ 1) \| `ColumnDescriptor[]` | **yes**  | —                  | A number gives that many equal-width columns |
| `gap`     | `number` (points) \| `"%"` string      | no       | 720 twips (0.5 in) | Gap after each column except the last        |

**ColumnDescriptor**: `width?` (`number` in points, `"%"` string, or `'auto'` for remaining space) and `gap?` (points or `"%"`). Percentages are relative to the available content width.

```json
{
  "name": "columns",
  "props": { "columns": [{ "width": "30%" }, { "width": "auto" }], "gap": 18 },
  "children": [
    { "name": "image", "props": { "path": "./logo.png", "width": "100%" } },
    {
      "name": "paragraph",
      "props": { "text": "Company profile text flows in the wide column." }
    }
  ]
}
```

::: info
Inside a `text-box`, a nested `columns` renders as a multi-column table.
:::

## `text-box`

A bordered, padded box — callouts, sidebars, cover-page blocks. It holds what a section holds: headings, paragraphs, images, and also a `table` (the cover block's metadata band), a `columns`, another `text-box` — the box is a one-cell table, and a cell takes any flow content.

| Prop            | Type                                                                                | Required | Default   | Description                                                                            |
| --------------- | ----------------------------------------------------------------------------------- | -------- | --------- | -------------------------------------------------------------------------------------- |
| `renderAs`      | `'table'` \| `'shape'`                                                              | no       | `'table'` | Rendering strategy (see below)                                                         |
| `width`         | `number` (px, ≥ 1) \| `"%"` string                                                  | no       | —         | Relative to content width                                                              |
| `height`        | `number` (px, ≥ 1) \| `"%"` string                                                  | no       | —         |                                                                                        |
| `floating`      | floating object                                                                     | no       | —         | Identical schema to [`image`](#image) — one shared floating schema for both components |
| `style.padding` | `{ top?, right?, bottom?, left? }` (≥ 0)                                            | no       | —         | Inner padding                                                                          |
| `style.border`  | per-side `{ style: 'solid'\|'dashed'\|'dotted'\|'double'\|'none', width?, color? }` | no       | —         | `color` takes `#`-prefixed hex or a theme color name                                   |
| `style.shading` | `{ fill?: color }`                                                                  | no       | —         | Background fill. `fill` takes the same color type as `style.border.*.color`            |

`style.shading.fill` and every `style.border.*.color` share one color type — `#RRGGBB` hex or a theme color name — enforced by the schema rather than at render time. Malformed values (`#F0F`, `#GGGGGG`, `rgb(240, 253, 244)`, `light green`, a digit-leading bare hex such as `0F0FDF`, the empty string) are rejected at validation. A letter-leading bare hex such as `F0FDF4` is indistinguishable from a theme color name under that pattern, so it passes validation — and resolves as hex at render, since no theme color name is six hex characters. Write `#F0FDF4` anyway; it is the only form that works whether the value starts with a digit or a letter.

```json
{
  "name": "text-box",
  "props": {
    "width": "45%",
    "style": {
      "padding": { "top": 6, "right": 8, "bottom": 6, "left": 8 },
      "border": {
        "left": { "style": "solid", "width": 3, "color": "#16A34A" }
      },
      "shading": { "fill": "#F0FDF4" }
    }
  },
  "children": [
    {
      "name": "paragraph",
      "props": { "text": "**Note.** Figures exclude one-off items." }
    }
  ]
}
```

### `renderAs`: table or shape

The default `'table'` renders the box as a borderless one-cell table. `'shape'` renders a native Word text box (a `wps:wsp` DrawingML shape) instead — the thing Word's own Insert → Text Box produces. The two trade different capabilities:

| Capability                     | `'table'` (default)                                 | `'shape'`                                                                  |
| ------------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------- |
| Height                         | Auto-fits the content                               | Fixed; `width` **and** `height` are required, content that overflows clips |
| Text wrapping                  | Table float clearances only                         | Real wrap modes (`square`, `topAndBottom`, `none`, …)                      |
| Z-order / behind text          | Not available                                       | `floating.zIndex`, `floating.behindDocument`                               |
| Borders                        | Per side, each with its own style, width and colour | One uniform `solid` outline                                                |
| Border **and** fill together   | Both                                                | Both                                                                       |
| `width` / `height` percentages | Resolved by Word, so they follow the page           | Resolved at generation time against the current content box                |
| Children                       | Anything, including nested `columns`                | Paragraph-producing components only                                        |

Two shape limits are **rejected at validation**, so a document that validates gets the shape it asked for:

- a missing `width` or `height` — a shape has no autofit, so its size cannot come from its content;
- a `dashed`, `dotted` or `double` border — a shape outline carries no dash pattern.

Both errors name the two ways out: fix the prop, or drop to `renderAs: 'table'`, which auto-fits and draws every border style.

One limit stays a **render-time fallback**, because it depends on what the children render to rather than on the props: non-paragraph content (a nested `columns`, which renders as a table) degrades to the table rendering with a warning.

Two further warnings report a downgrade inside shape mode rather than a fallback: per-side borders that disagree (the first declared side of top/left/bottom/right wins), and a percentage size being frozen.

## `block`

Invokes a definition in the current document’s `props.blocks`. `props.ref` names the definition; `props.slots` supplies its declared content. Unknown names fail even when the MCP catalog contains an example with that name. See the [JSON block contract](/reference/blocks) for a complete example, constraints and expansion rules.

## `group`

A transparent sequence of flow components with optional `children` and empty `props`. Blocks expand into groups, preserving their authored order. Groups can contain flow primitives, columns, other groups and registered plugin components; they cannot contain document or section roots.

## `highcharts`

Renders a chart through a Highcharts export server and embeds the result as an image. Requires a Node.js environment and a reachable export server (or the `services.highcharts` generation option). See [Charts](/guide/charts).

| Prop                     | Type                          | Required | Default                 | Description                                                                                                                                                                                                                                                                                                                                  |
| ------------------------ | ----------------------------- | -------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `options`                | Highcharts config object      | **yes**  | —                       | Passed to the export server as written, except that a missing top-level `colors` is filled from the [theme palette](/guide/charts#theme-palette) and the [theme typography](/guide/charts#theme-typography-in-highcharts-output) is written beneath any text style the config sets; `chart.width` and `chart.height` (numbers) are mandatory |
| `scale`                  | `number`                      | no       | —                       | Export scale factor (higher = sharper raster)                                                                                                                                                                                                                                                                                                |
| `resources`              | `{ css?, js?, files? }`       | no       | —                       | Forwarded to the export server; enables custom `@font-face`, plugins. Registered non-safe theme families are inlined as `@font-face` ahead of `css`                                                                                                                                                                                          |
| `serverUrl`              | `string`                      | no       | `http://localhost:7801` | Export server URL override; takes precedence over the `services.highcharts` config, which in turn overrides the default `http://localhost:7801`. A URL outside this machine and its private networks needs `services.highcharts.allowRemote` — see [What leaves the process](/guide/charts#what-leaves-the-process)                          |
| `width` / `height`       | `number` (px) \| `"%"` string | no       | —                       | Rendered image size in the document                                                                                                                                                                                                                                                                                                          |
| `keepNext` / `keepLines` | `boolean`                     | no       | —                       | As [`image`](#image), on the paragraph that holds the chart: `keepNext` keeps the chart on the page of the component after it, such as a paragraph of commentary                                                                                                                                                                             |

```json
{
  "name": "highcharts",
  "props": {
    "width": "85%",
    "options": {
      "chart": { "type": "column", "width": 900, "height": 500 },
      "title": { "text": "Revenue by quarter" },
      "xAxis": { "categories": ["Q1", "Q2", "Q3", "Q4"] },
      "series": [{ "name": "2026", "data": [120, 132, 145, 160] }]
    }
  }
}
```

## `chart`

A native Word chart: a real chart part with its own embedded workbook, not a picture. Recipients can restyle it with Word's chart tools and open its numbers with **Edit Data**, and it stays crisp at any zoom. No export server and no network access — unlike [`highcharts`](#highcharts), it also works in the browser.

Both renderers draw it: the default `docxjs` through docx's own chart run (docx 9.8 or later), `office-open` through its chart run with the workbook spliced in afterwards. The data, colors, titles, legend, text sizes and the plot's own styling — gridlines, bar gaps, markers — are the same on both, in the look of Word's Insert Chart. See [Charts](/guide/charts).

| Prop                                           | Type                                                                                 | Required | Default                    | Description                                                                                                                                                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------------------------ | -------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`                                         | `area` \| `bar` \| `column` \| `doughnut` \| `line` \| `pie` \| `radar` \| `scatter` | **yes**  | —                          | Chart type                                                                                                                                                                                                |
| `data`                                         | array of `{ name?, labels, values }`                                                 | **yes**  | —                          | Series. `labels` and `values` are needed on **every** series, must be the same length, and every series must name the same categories in the same order. On a `scatter` chart each label is the point's x |
| `title`                                        | `string`                                                                             | no       | —                          | Chart title                                                                                                                                                                                               |
| `showTitle`                                    | `boolean`                                                                            | no       | `true` when `title` is set | Set `false` to keep a title in the JSON without drawing it                                                                                                                                                |
| `showLegend`                                   | `boolean`                                                                            | no       | —                          | Show the legend                                                                                                                                                                                           |
| `legendPos`                                    | `b` \| `l` \| `r` \| `t` \| `tr`                                                     | no       | `b`                        | Legend position                                                                                                                                                                                           |
| `chartColors`                                  | `string[]`                                                                           | no       | theme palette              | Series colors, hex or semantic theme names. Unset pulls the [theme palette](/guide/charts#theme-palette); a palette shorter than the series list wraps                                                    |
| `catAxisTitle`                                 | `string`                                                                             | no       | —                          | Category axis title                                                                                                                                                                                       |
| `valAxisTitle`                                 | `string`                                                                             | no       | —                          | Value axis title                                                                                                                                                                                          |
| `font`                                         | `{ family?, size?, bold?, color? }`                                                  | no       | theme body font, ≤ 10pt    | Font of the axis labels, legend and titles                                                                                                                                                                |
| `width` / `height`                             | `number` (inches)                                                                    | no       | content width / `3`        | Placed size. Inches, not pixels — a chart is vector, so there is no intrinsic pixel size to scale from                                                                                                    |
| `alignment`                                    | alignment                                                                            | no       | `center`                   | Paragraph alignment                                                                                                                                                                                       |
| `caption`                                      | `string`                                                                             | no       | —                          | Caption paragraph after the chart; supports `**bold**` and `*italic*`                                                                                                                                     |
| `alt`                                          | `string`                                                                             | no       | —                          | Alternative text for accessibility                                                                                                                                                                        |
| `spacing`, `floating`, `keepNext`, `keepLines` | as [`image`](#image)                                                                 | no       | —                          | Same flow placement vocabulary as every other figure                                                                                                                                                      |

Slide coordinates (`x`, `y`, `w`, `h`) are **rejected**, not ignored: a Word chart flows with the document, so there is nowhere for them to mean anything.

The data is checked when the document is generated, on both renderers, and a chart that breaks a rule is refused with an error naming it rather than drawn wrong:

- a `pie` draws one series — use a `doughnut` for one ring per series, or a `column` chart to compare them;
- `pie` and `doughnut` values cannot be negative;
- every series needs at least one point, and every value must be a finite number;
- the chart needs room: a `width` or `height` that rounds to nothing, or a container with no width left, has nothing to draw in.

Two things warn instead: a `scatter` label that is not a number (the point is placed at its position, 1, 2, 3…), and `catAxisTitle` or `valAxisTitle` on a `pie` or `doughnut`, which have no axes to title.

```json
{
  "name": "chart",
  "props": {
    "type": "bar",
    "data": [
      {
        "name": "Revenue",
        "labels": ["Q1", "Q2", "Q3"],
        "values": [120, 132, 145]
      },
      { "name": "Cost", "labels": ["Q1", "Q2", "Q3"], "values": [80, 84, 91] }
    ],
    "title": "Revenue by quarter",
    "showLegend": true,
    "catAxisTitle": "Quarter",
    "valAxisTitle": "EUR (thousands)",
    "width": 6,
    "height": 3.2,
    "caption": "Revenue and cost, first three quarters.",
    "alt": "Bar chart comparing quarterly revenue and cost"
  }
}
```

## `visual`

A free-canvas graphic — absolute positioning, overlapping shapes and layered art that the document flow cannot express. There are two ways to draw one, chosen with `renderMode`.

**`raster`** (the default, and what an omitted `renderMode` means) authors the canvas as a **single PPTX slide** — text, shapes, images, tables and charts positioned in inches — rasterized to a PNG by a PPTX rendering service and placed like an [`image`](#image). This gives Word documents the full expressiveness of the slide engine; see the [PPTX component reference](/reference/pptx/components) for the element types.

**`native`** draws the same canvas as one Word **DrawingML group**: real text boxes, real shapes, real pictures, with no PPTX, no rasterization service and no PNG. Text stays searchable and every object stays editable in Word. Both renderers draw it, and its content model is narrower — see [Native mode](#visual-native-mode) below.

| Prop                                              | Type                                | Required | Default                          | Description                                                                                                                                        |
| ------------------------------------------------- | ----------------------------------- | -------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderMode`                                      | `'raster'` \| `'native'`            | no       | `'raster'`                       | `'native'` draws a Word drawing group instead of a rasterized slide                                                                                |
| `canvas`                                          | object                              | **yes**  | —                                | `{ width, height }` in **inches** (each ≥ 0.1), optional `theme` (a PPTX theme name) and `background` (`{ color?, image?: { path? \| base64? } }`) |
| `elements`                                        | PPTX slide-content array            | no       | —                                | The real PPTX slide-content union: `text`, `image`, `shape`, `table`, `highcharts`, `chart` nodes with `x`/`y`/`w`/`h` in inches                   |
| `dpi`                                             | `number` (36–600)                   | no       | `200`                            | Raster resolution; out-of-range values fail validation (the render-time clamp applies only to unvalidated inputs like `services.pptx.dpi`)         |
| `serverUrl`                                       | `string`                            | no       | `http://localhost:7802`          | Rasterization service URL; an in-process `services.pptx.render` callback takes precedence                                                          |
| `width` / `height`                                | `number` (px) \| `"%"` string       | no       | `width`: canvas size at 96 px/in | `width` defaults to the canvas physical size; `height` is left unset so the rendered PNG's aspect ratio is preserved                               |
| `alignment`                                       | `'left'` \| `'center'` \| `'right'` | no       | `'center'`                       |                                                                                                                                                    |
| `caption`                                         | `string`                            | no       | —                                | Rich text (bold/italic)                                                                                                                            |
| `alt`                                             | `string`                            | no       | —                                | Accessibility text                                                                                                                                 |
| `spacing` / `floating` / `keepNext` / `keepLines` | as `image`                          | no       | —                                |                                                                                                                                                    |

At render time the visual becomes a one-slide presentation `{ name: 'pptx', ... }` and is POSTed to the service's `/rasterize` endpoint as `{ presentation, dpi }`; the response `{ base64DataUri, width, height }` is embedded as an image. If the service is unreachable, the error suggests configuring `services.pptx`.

```json
{
  "name": "visual",
  "props": {
    "alignment": "center",
    "caption": "**Figure 1.** Authored as a pptx slide, embedded as an image.",
    "canvas": {
      "width": 7.2,
      "height": 2.6,
      "background": { "color": "F4F8FF" }
    },
    "elements": [
      {
        "name": "shape",
        "props": {
          "type": "chevron",
          "x": 0.3,
          "y": 0.7,
          "w": 2.0,
          "h": 1.2,
          "fill": { "color": "BBD3FF" }
        }
      }
    ]
  }
}
```

::: tip Offline documents
`flattenVisuals(doc, { rasterize, dpi?, concurrency? })` pre-renders every enabled **raster** `visual` into a plain base64 `image` node — including visuals inside section headers/footers and table cells — producing a portable `.docx.json` that renders with no services configured. Disabled visuals (`enabled: false`) are left untouched, and so are native ones: they already need no service, and flattening would trade their editable objects for pixels. See the [API reference](/reference/api).
:::

### Native mode {#visual-native-mode}

Set `"renderMode": "native"`, on either renderer, and the canvas becomes a `wpg:wgp` drawing group placed exactly the way a raster visual is — same `width`/`height`, `alignment`, `caption`, `alt`, `spacing`, `floating`, `keepNext` and `keepLines`.

`dpi` and `serverUrl` are **not valid** in native mode: nothing is rasterized, so a resolution or a service URL would describe work that never happens. Setting either is a validation error.

**Canvas.** `{ width, height }` in inches, plus an optional `background` of a `color` and/or an `image`. A background colour becomes the bottom-most rectangle and a background image the bottom-most picture. There is no `theme`: a native visual resolves colours against the document's own docx theme, not a PPTX one.

**Elements.** Three kinds — `text`, `shape` and `image` — drawn in array order, so later elements sit above earlier ones. `table`, `chart` and `highcharts` have no native form and are rejected by name; use `renderMode: "raster"` for those. Every native props schema is strict: a property native mode cannot draw is a validation error rather than a silent no-op.

Positions and sizes are **inches**, or a percentage string resolved against the canvas on that axis (`"50%"`). Colours are `#RRGGBB`, bare `RRGGBB`, or a docx theme colour name.

| Element | Props                                                                                                                                                                                                                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text`  | `text` or `runs` (`{ text, fontFace?, fontSize?, color?, bold?, italic?, underline?, strike?, breakLine? }`), `x`, `y`, `w`, `h`, `fontFace`, `fontSize`, `color`, `bold`, `italic`, `underline`, `strike`, `align`, `valign`, `margin`, `fill`, `rotate`                                      |
| `shape` | `type` (the same preset list as a PPTX shape), `x`, `y`, `w`, `h`, `fill` (`{ color?, transparency? }`), `line` (`{ color?, width?, dashType? }`), `text` (string or segments), `fontFace`, `fontSize`, `fontColor`, `bold`, `italic`, `align`, `valign`, `margin`, `rotate`, `flipH`, `flipV` |
| `image` | `path` / `base64` / `svg`, `x`, `y`, `w`, `h`, `sizing` (`{ type: 'contain' \| 'cover' \| 'crop', w?, h? }` — `sizing.w`/`sizing.h` state the box and outrank the element's own `w`/`h`, as they do in raster mode), `rotate`, `alt`                                                           |

An unstated `w` covers three quarters of the canvas for `text` and `shape`; an unstated `h` is derived from the font size for `text`. An `image` sizes itself instead: one unstated axis comes from the image's own proportions, and an image that states neither is drawn at its stored size (falling back to three quarters of the canvas width only when that size cannot be read). Omitting `width`/`height` on the component places the drawing at the canvas's physical size, so a 6.5 × 3 inch canvas prints 6.5 × 3. An SVG stays vector, with a raster fallback beside it for Word before 2016. An element with `enabled: false` draws nothing.

```json
{
  "name": "visual",
  "props": {
    "renderMode": "native",
    "caption": "**Figure 2.** Drawn natively — the text is still text.",
    "canvas": {
      "width": 6.5,
      "height": 3,
      "background": { "color": "#F5F7FA" }
    },
    "elements": [
      {
        "name": "shape",
        "props": {
          "type": "roundRect",
          "x": 0.25,
          "y": 0.25,
          "w": 2,
          "h": 1,
          "fill": { "color": "#0F172A" },
          "line": { "color": "#334155", "width": 1.5, "dashType": "dash" }
        }
      },
      {
        "name": "text",
        "props": {
          "text": "Editable Word content",
          "x": 2.5,
          "y": 0.4,
          "w": 3.5,
          "h": 0.5,
          "fontSize": 22,
          "bold": true
        }
      }
    ]
  }
}
```

## `text-space-after`

A **legacy custom component**, not part of the standard registry: a document using it fails default validation (`unknown_component`) and the stock renderer rejects it. It ships from `packages/core-docx/src/components/text-space-after.ts` and must be registered on a custom generator before use:

```ts
const generator = createDocumentGenerator({}).addComponent(
  textSpaceAfterComponent
);
```

Once registered, it takes `{ text: string, spaceAfter?: number }` — the text to display and the trailing space in points — and renders as a paragraph with that `spacing.after`. See the plugin API in the [API reference](/reference/api).

For a component written against the current plugin API, see the `weather` example in `packages/core-docx/src/plugin/example/`, which fetches live data from Open-Meteo.

## Revisions (tracked changes)

`heading`, `paragraph`, individual `list` items and table cells can carry a `revision` prop describing word-level edits, rendered as native Word tracked changes (`w:ins`/`w:del`). Whole table rows can be marked inserted or deleted through `props.rows` (see [Table rows](#table-rows)). The [diff engine](/guide/writing-docx#tracked-changes-diffing-two-documents) generates all of these automatically; you can also author them by hand.

**Revision**

| Field      | Type                | Required | Default                               | Description                 |
| ---------- | ------------------- | -------- | ------------------------------------- | --------------------------- |
| `author`   | `string`            | no       | `"json-to-office"`                    | Shown in Word's review pane |
| `date`     | `string` (ISO 8601) | no       | Unix epoch (for deterministic output) | Revision timestamp          |
| `segments` | `Segment[]` (min 1) | **yes**  | —                                     | The edit sequence           |

**Segment**: `{ type: 'equal' | 'insert' | 'delete', text: string }`. Segments are concatenated in order — `equal` text is untouched, `insert` renders as an insertion, `delete` as a struck-through deletion.

```json
{
  "name": "paragraph",
  "props": {
    "text": "Payment is due within 30 days.",
    "revision": {
      "author": "Legal team",
      "date": "2026-06-09T10:00:00Z",
      "segments": [
        { "type": "equal", "text": "Payment is due within " },
        { "type": "delete", "text": "45" },
        { "type": "insert", "text": "30" },
        { "type": "equal", "text": " days." }
      ]
    }
  }
}
```

### Table rows

The table model is column-major (`columns[].cells[rowIndex]`), so anything belonging to a whole row lives in a row-parallel `props.rows` array, indexed the same way as `cells`:

```json
{
  "name": "table",
  "props": {
    "columns": [
      {
        "header": { "content": "Tier" },
        "cells": [{ "content": "Basic" }, { "content": "Legacy" }]
      }
    ],
    "rows": [{}, { "revision": { "type": "delete", "author": "Legal" } }]
  }
}
```

| Field         | Type                                             | Description                                                                                                                                   |
| ------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `revision`    | `{ type: 'insert' \| 'delete', author?, date? }` | The row itself was inserted or deleted (`w:trPr/w:ins` \| `w:del`)                                                                            |
| `cantSplit`   | `boolean`                                        | Keep this row on one page                                                                                                                     |
| `keepNext`    | `boolean`                                        | Keep this row on the same page as the next one; on the first row it keeps the header row with it too. `keepInOnePage` does this for every row |
| `tableHeader` | `boolean`                                        | Repeat this row as a header on each page                                                                                                      |

A row revision is structural, so it uses a different shape from the text `Revision` above — there is no text to segment. Marking a row deleted also renders its cell text as deleted runs and marks each cell's closing paragraph mark: without that second half, accepting the change in Word would leave an empty row behind instead of removing it.

Not supported, and reported as untracked by the differ: column insert/delete, cell merging, and the `*PrChange` family (formatting-only tracked changes).

`rows` is excluded from `componentDefaults.table`: it is optional on a table, so a theme's `rows` would otherwise reach every table that does not declare its own and mark the same row inserted or deleted. `columns` stays allowed but has no effect — theme defaults replace arrays wholesale rather than merging them, and `columns` is required on every table, so an instance always supplies its own.

Set `trackRevisions: true` on the [`docx` root](/reference/docx/document#docx-root) to open the document with track-changes mode active (redlines produced by `diffDocuments` do this automatically). `revision` is deliberately excluded from `componentDefaults` — revisions describe specific edits and cannot be defaulted.

## Footnotes and endnotes

A note is authored in two halves: an inline `[^id]` marker in a `paragraph`'s text, and the body declared on that same paragraph. Footnotes and endnotes share the marker syntax and differ only in where Word puts the body — the foot of the page, or the end of the document.

```json
{
  "name": "paragraph",
  "props": {
    "text": "Revenue grew 12%[^rev] year over year.",
    "footnotes": [
      { "id": "rev", "text": "Source: FY26 audited accounts, page 14." }
    ]
  }
}
```

The marker renders as a superscript reference; Word numbers the notes and places them at the foot of the page. Declare the body under `endnotes` instead to collect it at the end of the document:

```json
{
  "name": "paragraph",
  "props": {
    "text": "Sampling followed the standard protocol[^proto].",
    "endnotes": [
      { "id": "proto", "text": "See Annex B for the full protocol." }
    ]
  }
}
```

**Note**

| Field   | Type             | Required | Description                                                                                                         |
| ------- | ---------------- | -------- | ------------------------------------------------------------------------------------------------------------------- |
| `id`    | `string` (min 1) | **yes**  | Referenced from the text as `[^id]`; no whitespace or `]`                                                           |
| `text`  | `string` (min 1) | **yes**  | Body; newlines split it into separate paragraphs                                                                    |
| `table` | table props      | no       | Endnotes only. A table under the note's text: the props of the [`table`](#table) component, with cells of text only |

An endnote can carry the figures behind a claim as a table under its text:

```json
{
  "name": "paragraph",
  "props": {
    "text": "The method is unchanged[^m].",
    "endnotes": [
      {
        "id": "m",
        "text": "Survey waves:",
        "table": {
          "columns": [
            {
              "header": { "content": "Wave" },
              "cells": [{ "content": "First" }, { "content": "Second" }]
            },
            {
              "header": { "content": "Answers" },
              "cells": [{ "content": "1,204" }, { "content": "1,377" }]
            }
          ]
        }
      }
    ]
  }
}
```

The table takes everything the `table` component does — column widths, borders, cell defaults, the theme's `componentDefaults.table` — except in its cells, which hold text: no component, comment or revision, since a component could declare notes of its own and a note cannot hold a note. Its rows take no `revision` either, so `rows[]` keeps `cantSplit` and `tableHeader` only. It is as wide as the text its note belongs to, and comes after the note's text, whose first paragraph carries the note's number.

Rules worth knowing:

- **A table goes in an endnote, never a footnote.** Word lays a table out in a footnote, but LibreOffice — which draws `jto_preview` and the PDF — sets every row of it on the same line. `footnotes` therefore has no `table`, and validation refuses one there.
- **`[^id]` is only syntax where notes are declared.** A paragraph with neither `footnotes` nor `endnotes` renders `[^a-z]+` exactly as written, so regexes and character classes in prose are safe.
- **An id is resolved against `footnotes` first, then `endnotes`.** Declaring the same id twice — in one array or across both — logs a warning and uses the first declaration, so the outcome does not depend on authoring order.
- **Notes and `revision` do not combine, and the pair is rejected at validation.** Tracked-change text renders literally, so a marker inside it cannot resolve — and `docx` offers no way to place a footnote reference inside `w:ins`/`w:del` at all. Put the notes on a paragraph without a revision. (Callers that disable validation get a warning naming the notes that will be dropped.)
- **Numbering follows reference order, not declaration order**, and footnotes and endnotes number independently — they are separate parts. A body that no marker resolves to is not emitted, and a warning names it.
- **Repeating a marker reuses the same note** rather than duplicating the body.
- Markers resolve inside decorated text and around links (`**bold[^n]**`, `[a link](https://example.com)[^m]`), but **not** in text that also contains `{PLACEHOLDER}` substitutions — there the marker stays literal and a warning says so.
- Notes are a `paragraph` prop only — including a paragraph whose text is markdown list syntax. Like `revision` and `comment`, they are excluded from `componentDefaults`.

Note text is styled from the theme's `normal` style, two points smaller, through Word's built-in `FootnoteText`/`FootnoteReference` and `EndnoteText`/`EndnoteReference` styles.

## Comments

`heading`, `paragraph`, `list` and table cells (header and body alike) can carry a `comment` prop: a Word review comment anchored to that component's text. The text itself is unchanged — the runs are wrapped in a comment range and the body goes to `word/comments.xml`, so a reader that ignores comments sees exactly the same document.

**Comment**

| Field      | Type                | Required | Default                               | Description                                       |
| ---------- | ------------------- | -------- | ------------------------------------- | ------------------------------------------------- |
| `text`     | `string` (min 1)    | **yes**  | —                                     | Comment body; newlines become separate paragraphs |
| `author`   | `string`            | no       | `"json-to-office"`                    | Shown in Word's review pane                       |
| `initials` | `string`            | no       | derived from `author`                 | Shown on the comment bubble                       |
| `date`     | `string` (ISO 8601) | no       | Unix epoch (for deterministic output) | Comment timestamp                                 |
| `replies`  | `Reply[]` (min 1)   | no       | —                                     | Replies, in order — Word shows them as one thread |
| `resolved` | `boolean`           | no       | —                                     | Marks the whole thread resolved (`w15:done`)      |

**Reply**: `{ text, author?, initials?, date? }` — the same fields as a comment, minus threading. Word threads are one level deep, so a reply cannot itself carry replies.

```json
{
  "name": "paragraph",
  "props": {
    "text": "Revenue grew 12% year over year.",
    "comment": {
      "text": "Confirm this figure with finance before circulating.",
      "author": "Reviewer One",
      "date": "2026-06-09T10:00:00Z",
      "replies": [
        {
          "text": "Confirmed against the audited accounts.",
          "author": "Reviewer Two"
        }
      ],
      "resolved": true
    }
  }
}
```

On a `list` — or a `paragraph` whose text is markdown list syntax — the comment anchors to the list as a whole: the range opens on the first rendered item and closes on the last. On a table cell it wraps whatever the cell renders, string or component; a cell with no content still gets a zero-length anchor, so the comment survives.

Every comment in a thread anchors over the same range, which is how Word groups them. Thread parentage is derived, never authored: the renderer writes `word/commentsExtended.xml` with each reply pointing at its root.

One limitation worth knowing: Word stores the resolved flag in that same part, and `docx` writes the part only when the document contains at least one reply. Setting `resolved` on a comment with no replies anywhere in the document logs a warning and the flag does not survive.

Comment ids live in their own OOXML namespace, separate from the `w:ins`/`w:del` ids used by revisions, and are allocated per render. Like `revision`, `comment` is deliberately excluded from `componentDefaults` — a shared default would attach the same comment to every component.
