---
'@json-to-office/shared-docx': minor
'@json-to-office/core-docx': minor
'@json-to-office/json-to-docx': minor
'@json-to-office/jto-ops': minor
'@json-to-office/jto-cli': minor
'@json-to-office/jto': minor
---

Import `.docx` files into authoring JSON, and bring corrections made in Word back to the source.

- **Import.** `importDocx(bytes)` (and `jto docx import <file>`) reads any Word document into plain authoring JSON made of standard components, plus a theme derived from the document's styles and a coverage report. Whatever the schema cannot express is approximated, replaced by its image or dropped, and every case is reported with the place it happened. With LibreOffice and `pdftoppm` installed, the report includes a visual score: the import is generated again and compared with the original page by page.
- **Import from the playground.** In the playground's New Document dialog, "Import .docx…" (a button at the bottom left, or an entry under Base Document) uploads a Word file to the new `POST /api/docx/import` endpoint. The derived theme is filed as a theme of its own, named after the document (with a `-2`, `-3`… suffix when the name is taken), and the import report is shown before the dialog closes.
- **New props the import needed.** `table.floating` positions a table on the page as Word does; `table` cell `font` takes `case`, `characterSpacing` and `scale`; `chart.font` sets the text of axes, labels and legend; `section.firstPageHeader` / `firstPageFooter` give a section a different first page. An empty paragraph's paragraph mark now carries its font, so an empty line is as tall as that font. The root's new `embedFonts` asks for the `embed` font mode when the caller names none. A table cell (and `cellDefaults`) takes `spacing: { before, after }`, overriding the theme's tableCell style, and a cell's `content` may be an array of strings and paragraphs, one paragraph each, a paragraph item stating its own spacing, alignment, line spacing and keep-with-next.
- **Cells of several paragraphs.** A table cell with several paragraphs comes back as an array, one item per paragraph with its own spacing, instead of one paragraph joined with line breaks.
- **List spacing.** A list's `spacing` takes `itemBefore`, so each item can carry the space before and after the source gave it; the import writes those values instead of their sum, which readers that keep the larger of two neighbouring spaces laid out too loose.
- **Cell tabs and section rules.** A paragraph in a table cell brings its `tabStops`, and the import keeps the stops a cell's tab goes to (a footer's page number at the right margin). An empty paragraph that ends a section but draws a border is a rule on the page and is no longer dropped.
- **Breaks and floated pictures.** A paragraph that ends in a line break gives its mark the formatting of the text before the break, which sets the height of its empty last line. A picture floated at the top of a paragraph whose break clears it (a cover logo) comes back inline, followed by the cleared line.
- **Rules.** An empty paragraph that draws a bottom border becomes a `divider` only when its line is a hairline; one with a line of real height stays an empty bordered paragraph, so the text after it no longer moves up.
- **Table cells and floating boxes.** A cell whose paragraph style sets its own spacing keeps it (as the cell's `spacing`), and a floating text box or picture anchored in a paragraph of text no longer adds a line.
- **Embedded fonts.** A file that embeds its fonts comes back with each face as a `data` source in the document's `fontRegistry` and `embedFonts: true`, so the regenerated file embeds them again and its text measures as the source's did. Only faces that de-obfuscate to TrueType or OpenType are kept, at most 16 faces, 5 MiB each and 24 MiB in all; Office's own fonts are left out; every face left out is reported.
- **Import fidelity.** Measured on a corpus of real reports, the import now applies what Word applies and no prop states: contextual spacing, the paragraph mark's size, theme fonts named beside a fallback, consecutive paragraphs sharing one border, table style paragraph, run and conditional formatting (header row, first column, bands), keep-together on tables, and a paragraph's own border (through a copy of its style).
- **Corrections.** `proposeCorrections(source, editedBytes)` (and `jto docx corrections <source> <edited>`) turns the edits a reviewer made in Word into proposed patches against the JSON the file was generated from, along with the edits it cannot place. Tracked changes are read directly, with author and date. `applyCorrections` applies an accepted set.
- **Visual comparison.** `compareDocx` in `@json-to-office/jto-ops` (and `jto docx compare <a> <b>`) renders two `.docx` files with the same renderer and fonts and scores how alike they look, with an optional PNG of each differing page.
- **Inline spans.** Text props accept `[text]{attributes}` for local run formatting: `{.name}` applies a character style from the theme's new `characterStyles`, and `{key=value}` sets `color`, `highlight`, `shade`, `size`, `font`, `underline`, `strike`, `script`, `caps`, `spacing`, `scale`, `lang` or `noproof` directly. An unknown key or style name is a validation error.

Imported files are treated as untrusted: external entities are not resolved, archive size and compression ratio are capped, external relationship targets are never fetched, and macro-enabled packages are refused.

**Behaviour change:** `pageBreak` on a `heading` or `paragraph` now writes `w:pageBreakBefore` on the paragraph, as Word does, instead of starting a new section; the page breaks in the same place, the document keeps one section. An empty `paragraph` with `pageBreak` is written as Word's manual page break (a `w:br w:type="page"` run), and the import keeps a paragraph holding only a page break as one, so a break that overflowed onto a page of its own still does. `section.pageBreak` and `toc.pageBreak` still start a new section.

**Behaviour change:** a floating `image` or `text-box` placed vertically against the page or margin is anchored in the paragraph before it instead of an empty paragraph of its own, so it no longer pushes the text after it down a line.

**Behaviour change:** text that already contains a literal `[x]{.y}` or `[x]{a=b}` is now read as a span. Escape the brackets (`\\[x\\]{.y}` in JSON) to keep it literal.
