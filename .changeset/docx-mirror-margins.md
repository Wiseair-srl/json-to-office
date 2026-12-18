---
'@json-to-office/core-docx': minor
'@json-to-office/shared-docx': minor
---

`mirrorMargins` on the `docx` root mirrors the margins of facing pages, for a document printed on both sides: `left` becomes the inside margin, `right` the outside one, and the `gutter` moves to the inside of each sheet. Both renderers write it.
