---
'@json-to-office/core-docx': minor
'@json-to-office/shared-docx': minor
'@json-to-office/mcp-server': minor
---

A new `signature-line` component draws Word's line for a digital signature: an X, the line, and the signer's name and title under it. It takes `signer`, `signerTitle`, `signerEmail`, `showSignDate`, `allowComments`, `alignment` and `spacing`, and the document is written unsigned, to be signed in Word for Windows. Only the default `docxjs` renderer draws it; `office-open` refuses it by name.
