# Importing Word documents

json-to-office also reads `.docx` files. Two workflows are built on that:

- **Import** turns any Word document into authoring JSON plus a theme derived from its styles, so a document that was born in Word can be maintained as JSON from then on.
- **Corrections** takes a document you generated and someone then edited in Word, and proposes the same edits as patches against your source JSON.

Both are DOCX-only.

## What an import gives you

```bash
jto docx import report.docx
```

This writes `report.docx.json` and `report.docx.theme.json` next to the input and prints a coverage report.

The JSON is plain authoring JSON. Every node is a standard component (`heading`, `paragraph`, `list`, `table`, `image`, `chart` and so on), so it validates, lints, previews and renders like a document written by hand. There is no opaque "raw Word" node.

The theme carries the source document's fonts, colours, paragraph styles and character styles under the name `imported` (change it with `--theme-name`). Pass it back when you generate:

```bash
jto docx generate report.docx.json --theme-path report.docx.theme.json
```

To keep the JSON readable, the importer merges the runs Word splits text into, writes only what differs from the paragraph's style, uses `*` and `**` where the difference is just bold or italic, keeps the source's character styles as `{.name}` [spans](/guide/writing-docx#inline-spans), and promotes a combination of direct attributes that keeps recurring to a character style of its own.

| Option                | What it does                                   |
| --------------------- | ---------------------------------------------- |
| `-o, --output <path>` | Where to write the JSON document               |
| `--theme-out <path>`  | Where to write the derived theme               |
| `--report <path>`     | Also write the coverage report as JSON         |
| `--theme-name <name>` | Name of the derived theme (default `imported`) |
| `--no-visual`         | Skip the visual score                          |
| `-f, --format json`   | Machine-readable output                        |

## Fidelity is measured, not promised

Word can express more than the authoring schema. Content the schema covers comes back as editable components; how close it looks to the original is what the visual score below measures, and it is not always identical. Everything else goes through one decision with three outcomes, and every case is listed in the coverage report with the place it happened:

| Outcome         | Appearance | Editable | Typical cases                                             |
| --------------- | ---------- | -------- | --------------------------------------------------------- |
| **Approximate** | Similar    | Yes      | Nested tables, text frames, complex table layout          |
| **Rasterize**   | Faithful   | No       | SmartArt, WordArt and other drawings, kept as their image |
| **Drop**        | Missing    | n/a      | Form fields, content controls, unusual fields             |

The report ends with a **visual score**: the imported JSON is generated again, both files are rendered with the same renderer and fonts, and the pages are compared pixel by pixel. A score of 1 means every page is identical. The score needs LibreOffice and `pdftoppm` (poppler) on the machine; without them, or with `--no-visual`, the import still works and the report omits the score.

You can run the same comparison on any two files:

```bash
jto docx compare before.docx after.docx
jto docx compare before.docx after.docx --diff-dir ./diff --min-score 0.99
```

`--diff-dir` writes a PNG of every page that differs, and `--min-score` turns the command into a check that fails below a threshold, which makes it usable as a visual regression test in CI. `compare` refuses any file the importer would refuse (see [below](#imported-files-are-untrusted-input)).

## Bringing Word corrections back

A reviewer opens a document you generated, fixes the wording in Word, and sends the file back. Instead of retyping those fixes into the JSON:

```bash
jto docx corrections report.docx.json report-reviewed.docx
jto docx corrections report.docx.json report-reviewed.docx -o proposals.json --apply report.corrected.docx.json
```

The command regenerates the document from your source, imports both that baseline and the edited file, and compares the two imports. Whatever the importer loses or normalises, it loses on both sides, so that loss does not show up as an edit. A save in an editor such as LibreOffice can still change content the baseline does not hold (headers and footers of later sections, whitespace-only headings, tracked revisions), and those changes can come back as proposed edits too, so read the proposals before applying them. Each reviewer edit is mapped back to the node of your source it came from.

The result is a list of **proposed patches** (the path of the node, the text before and after, and the change word by word) plus a list of **edits that cannot be applied**. Nothing is rewritten automatically: `--apply` writes a copy of the source with every patch applied so you can review it as a diff. No output path may be one of the inputs.

- If the reviewer worked with **Track Changes** on, the revisions in the file are read directly, and each patch carries the author and the date.
- A patch marked `exact` places the edit inside your text as you wrote it, leaving the markup around it alone. A patch marked `review` replaces the whole text, because the source was written differently from how it reads back; check its markup.
- If the document was generated with a custom theme, pass the same file with `--theme-path`; it is applied as `generate --theme-path` applies it, so the baseline matches. If it was generated with a fixed timestamp, pass that with `--generated-at <iso>`.

What comes back reliably: the text of paragraphs and headings, the items of a `list` component, the cells of a table written in the `columns` shape whose content is a string or a paragraph, inline bold, italic and links, and paragraphs that were added or removed. What cannot come back, and is reported as an edit that cannot be applied: text the generator derives (a table of contents, numbering, fields, captions), text produced by a custom component unless a prop holds it literally, any other text with no prop to map it to (a markdown list inside a paragraph's text, other table shapes or cell content), images that were replaced, added or removed, and charts that were rasterized. Layout is not compared at all: a change that only adjusts layout, such as paragraph spacing, alignment or indentation, can come back as neither a patch nor an unapplied edit, so `proposeCorrections` may return two empty lists for a file whose layout was changed by hand.

## From the playground

In the playground's **New Document** dialog, click **Import .docx…** at the bottom left and choose the file: it is imported at once, named after the file unless you typed a name first. **Import .docx…** is also under _Base Document_, with the file chosen in the dialog.

The import creates two files: the document, and the theme derived from its styles, named after the document (`annual-report.docx.theme.json` for _Annual report_). If a theme with that name already exists, built-in or in the playground, the new one gets a `-2`, `-3`… suffix, and the document's `theme` points at it. Images come in inlined, so the document previews straight away.

When anything was not carried over exactly, the dialog shows the import report before it closes: what was approximated, replaced by a picture or dropped, and how often.

## From code

```ts
import {
  importDocx,
  proposeCorrections,
  applyCorrections,
} from '@json-to-office/json-to-docx';

const { document, theme, report } = await importDocx(bytes);

const { patches, unapplied } = await proposeCorrections(source, editedBytes);
const corrected = applyCorrections(source, patches);
```

`proposeCorrections` takes the generation options the source was generated with (`customThemes`, `fonts`, `baseDir`), so the baseline it regenerates is the same file the reviewer received.

## Imported files are untrusted input

The reader is hardened for files that come from outside:

- External entities are never resolved.
- The archive is capped in size, in number of parts and in compression ratio, so a zip bomb is refused before it is inflated.
- External relationship targets (linked images, remote templates) are never fetched.
- Macro-enabled packages (`.docm`, `.dotm`) are refused.

A refused file throws a `DocxImportError` that says why.
