/**
 * Signature Line Component Schema
 *
 * A line for someone to sign the document on with a digital signature, the
 * object Word's Insert > Signature Line makes: an X, the line, and the name
 * and title of the person who is to sign under it. The document is written
 * unsigned; the signer signs it in Word for Windows with their own
 * certificate, and Word then draws their signature on the line.
 *
 * The props are the fields of Word's Signature Setup dialog, under the names
 * docx's `SignatureLine` gives them, plus where the line sits on the page.
 * Word draws every new line at one size, 192 by 96 points, so there is no
 * width or height to set.
 */

import { Type, Static } from '@sinclair/typebox';
import { SpacingSchema } from './common';

export const SignatureLinePropsSchema = Type.Object(
  {
    signer: Type.Optional(
      Type.String({
        description:
          'Name of the person who is to sign, shown under the line (Word\'s "Suggested signer").',
      })
    ),
    signerTitle: Type.Optional(
      Type.String({
        description:
          "The signer's title or role, shown under their name (Word's \"Suggested signer's title\").",
      })
    ),
    signerEmail: Type.Optional(
      Type.String({
        description:
          "The signer's email address. Word keeps it with the line and does not show it.",
      })
    ),
    showSignDate: Type.Optional(
      Type.Boolean({
        description:
          'Show the date of signing on the line once it is signed (default true).',
      })
    ),
    allowComments: Type.Optional(
      Type.Boolean({
        description:
          'Let the signer add a comment when they sign (default false).',
      })
    ),
    alignment: Type.Optional(
      Type.Union(
        [Type.Literal('left'), Type.Literal('center'), Type.Literal('right')],
        {
          description:
            'Where the line sits across the measure (default "left").',
        }
      )
    ),
    spacing: Type.Optional(SpacingSchema),
  },
  {
    description:
      "Signature line — Word's own line for a digital signature: an X, the line, and the signer's name and title under it, 192 by 96 points. Written unsigned, to be signed in Word for Windows.",
    additionalProperties: false,
  }
);

export type SignatureLineProps = Static<typeof SignatureLinePropsSchema>;
