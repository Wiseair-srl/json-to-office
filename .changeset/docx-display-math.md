---
'@json-to-office/core-docx': patch
'@json-to-office/shared-docx': patch
---

An `equation` is written as display math (`m:oMathPara`, docx's `MathParagraph`) with its alignment stated on it, so LibreOffice and other readers set it on a line of its own as Word does, rather than at the left in inline size.
