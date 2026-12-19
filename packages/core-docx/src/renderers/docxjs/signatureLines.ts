/**
 * Signature lines, through docx's own.
 *
 * docx's `SignatureLine` (`docx/signature-lines`, docx 9.18.0) writes the
 * whole of one: the VML shape, `o:signatureline` with the signer's details,
 * and the picture Word shows until the line is signed — an Enhanced Metafile
 * it draws as Word does, since Word keeps that picture in the document rather
 * than drawing it from the line's setup. Nothing here builds XML.
 *
 * `docx/signature-lines` is loaded when `render()` starts rather than with the
 * package: see `docxSubpath.ts`. Only types come from it statically.
 */

import type { ParagraphChild } from 'docx';
import type { DocxIrSignatureLineRun } from '../../ir/types';
import { docxSubpath } from './docxSubpath';

const signatureLines = docxSubpath(
  'docx/signature-lines',
  'signature-line',
  () => import('docx/signature-lines'),
  '9.18.0'
);

/**
 * Load `docx/signature-lines`, once per process. Never rejects: a docx without
 * the entry fails only a document that has a signature line, when it is
 * emitted. `render()` awaits it; a caller of `buildDocument` with one must too.
 */
export function loadDocxSignatureLines(): Promise<void> {
  return signatureLines.load();
}

/** One signature line, as docx's `SignatureLine`, which is a run. */
export function emitSignatureLine(run: DocxIrSignatureLineRun): ParagraphChild {
  const { SignatureLine } = signatureLines.get();
  return new SignatureLine({
    ...(run.signer !== undefined ? { signer: run.signer } : {}),
    ...(run.signerTitle !== undefined ? { signerTitle: run.signerTitle } : {}),
    ...(run.signerEmail !== undefined ? { signerEmail: run.signerEmail } : {}),
    ...(run.showSignDate !== undefined
      ? { showSignDate: run.showSignDate }
      : {}),
    ...(run.allowComments !== undefined
      ? { allowComments: run.allowComments }
      : {}),
  });
}
