/**
 * Report Component Schema
 */

import { Type, Static, TSchema } from '@sinclair/typebox';
import {
  FontRegistrySchema,
  BlockDefinitionsSchema,
} from '@json-to-office/shared';
import { ComponentDefaultsSchema } from '../component-defaults';
import { NoProofWordsSchema } from '../font';
import { BUILT_IN_DOCX_THEME_NAMES, ThemeOverridesSchema } from '../theme';

// Create a function to generate ReportPropsSchema with recursive component reference
export const createReportPropsSchema = (_componentRef?: TSchema) =>
  Type.Object(
    {
      blocks: Type.Optional(BlockDefinitionsSchema),
      theme: Type.Optional(
        Type.String({
          description:
            'Theme name to apply (default: "consulting"). Built-ins: ' +
            `${BUILT_IN_DOCX_THEME_NAMES.join(', ')} ` +
            '(consulting is the house style).',
          examples: [...BUILT_IN_DOCX_THEME_NAMES],
          default: 'consulting',
        })
      ),
      themeOverrides: Type.Optional(ThemeOverridesSchema),
      qualityProfile: Type.Optional(
        Type.String({
          description:
            'The quality profile validation judges this document by when the caller names none — a blueprint scaffold writes its archetype’s profile here. A profile names required structure and content; the theme only paints. Built-ins: client-report, technical-report, executive-report, legal-appendix, general (the format default); an unknown name falls back to it.',
          examples: [
            'client-report',
            'technical-report',
            'executive-report',
            'legal-appendix',
            'general',
          ],
        })
      ),
      fontRegistry: Type.Optional(FontRegistrySchema),
      embedFonts: Type.Optional(
        Type.Boolean({
          description:
            'Embed the document\'s registered fonts in the file, as Word\'s "Embed fonts in the file" does: the same as the `embed` font export mode, used when the caller names no mode. A mode the caller names wins. Set on a document imported from a .docx that embeds its fonts',
        })
      ),
      componentDefaults: Type.Optional(ComponentDefaultsSchema),
      language: Type.Optional(
        Type.String({
          pattern: '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$',
          description:
            'Default document language (BCP-47 tag, e.g. "en-US"). Sets Word\'s default proofing/spell-check language; individual components can override it locally.',
          examples: ['en-US', 'fr-FR', 'de-DE', 'it-IT', 'es-ES'],
        })
      ),
      noProofWords: Type.Optional(NoProofWordsSchema),
      trackRevisions: Type.Optional(
        Type.Boolean({
          description:
            'Open the document in track-changes mode: Word marks any further edits as revisions. Set automatically on redline documents produced by the diff engine',
        })
      ),
      mirrorMargins: Type.Optional(
        Type.Boolean({
          description:
            "Mirror the margins on facing pages, for a document printed on both sides of the paper: a page's `left` margin is then its inside margin, next to the binding, and `right` its outside one, and the `gutter` is on the inside too. Odd pages are right-hand pages. Applies to the whole document",
        })
      ),
      compatibilityMode: Type.Optional(
        Type.Union(
          [
            Type.Literal(11),
            Type.Literal(12),
            Type.Literal(14),
            Type.Literal(15),
          ],
          {
            description:
              "Word's compatibility mode (11 Word 2003, 12 Word 2007, 14 Word 2010, 15 Word 2013 and later). It changes how lines break and how tables and spacing lay out, so a document imported from an older file keeps its look by keeping its mode. Defaults to 15",
          }
        )
      ),
      metadata: Type.Optional(
        Type.Object(
          {
            title: Type.Optional(
              Type.String({
                description: 'Document title',
                examples: ['Annual Report 2024', 'Technical Documentation'],
              })
            ),
            subtitle: Type.Optional(
              Type.String({
                description: 'Document subtitle',
              })
            ),
            description: Type.Optional(Type.String()),
            author: Type.Optional(Type.String()),
            company: Type.Optional(
              Type.String({
                description:
                  'Company name, written to docProps/custom.xml (Word has no core-property slot for it)',
              })
            ),
            date: Type.Optional(
              Type.String({
                description:
                  'Document date used by {DATE}/{DATETIME} placeholders (defaults to the generation timestamp)',
              })
            ),
            version: Type.Optional(
              Type.String({
                description: 'Document version, written to docProps/custom.xml',
                examples: ['1.0', '2024.3'],
              })
            ),
            tags: Type.Optional(Type.Array(Type.String())),
          },
          {
            description:
              'Document metadata (title, author, company, version, etc.). Package timestamps (dcterms:created/modified) are not part of this object: they come from the `generatedAt` generation option so repeated builds stay byte-identical.',
            additionalProperties: false,
          }
        )
      ),
    },
    {
      description: 'Report component props',
      additionalProperties: false,
    }
  );

export const ReportPropsSchema = createReportPropsSchema();

export type ReportProps = Static<typeof ReportPropsSchema>;
