---
'@json-to-office/core-docx': minor
'@json-to-office/shared-docx': minor
---

An endnote takes a `table` under its text, for the figures behind a claim: the props of the `table` component, with cells of text only. Both renderers write it. Footnotes keep to text, because LibreOffice, which draws the preview and the PDF, cannot lay a table out in one.
