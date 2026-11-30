/**
 * Post-pack repair for drawing groups written by `docx/shapes`.
 *
 * Runs only for a package whose IR holds a drawing group. Two things
 * `docx/shapes` writes cannot be stated through its options, so they are put
 * right here:
 *
 * - **Rotation.** docx writes `rot` as degrees × 60000 without rounding, and
 *   `7.123456°` becomes `rot="427407.36"`, which `ST_Angle` (an int) forbids.
 *   It is rounded — and not wrapped into [0, 360°), exactly as office-open's
 *   `emitAngle` writes it, so `-30°` stays `rot="-1800000"`.
 * - **Markers** (see `drawingGroup.ts`): the `wp:docPr` description that stood
 *   for "no alt text" is dropped, and the `wps:cNvPr` title that stood for a
 *   text box becomes `wps:cNvSpPr txBox="1"`. A marker that survives means
 *   docx changed how it serialises one of them; that is a pipeline bug and
 *   throws, naming the part, rather than shipping a stray attribute.
 *
 * The ids need no repair: docx 9.16.2 numbers every drawing, and every shape
 * and picture in a group, within the document as it packs it.
 */

import AdmZip from 'adm-zip';
import type { DrawingGroupMarkers } from './drawingGroup';

/** The parts that can hold a drawing. */
const DRAWING_PART =
  /^word\/(document|header|footer|footnotes|endnotes|comments)(\d*)\.xml$/;

/**
 * One group, start to end. Groups never nest here: native text holds runs
 * only, and a nested group would be a `wpg:grpSp`, not another `wpg:wgp`.
 */
const GROUP = /<wpg:wgp\b[^>]*>[\s\S]*?<\/wpg:wgp>/g;
const ROTATION = /(<a:xfrm\b[^>]*?\s)rot="([^"]*)"/g;

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function repairDrawingGroupsInBuffer(
  buffer: Buffer,
  markers: DrawingGroupMarkers
): Buffer {
  const textBox = new RegExp(
    `(<wps:cNvPr\\b[^>]*?) title="${escapeRegExp(markers.textBox)}"(\\s*/>)<wps:cNvSpPr/>`,
    'g'
  );
  const noAltText = new RegExp(
    `(<wp:docPr\\b[^>]*?) descr="${escapeRegExp(markers.noAltText)}"`,
    'g'
  );

  const zip = new AdmZip(buffer);
  // The entries themselves (`filter` copies the list): rewriting one while
  // walking the rest is safe, and no lookup by name can miss a part.
  const parts = zip
    .getEntries()
    .filter((entry) => DRAWING_PART.test(entry.entryName));
  const texts = new Map(
    parts.map((entry) => [entry, entry.getData().toString('utf8')])
  );

  for (const [entry, xml] of texts) {
    if (!xml.includes('<wpg:wgp')) continue;
    const repaired = xml
      .replace(GROUP, (span) =>
        span
          // `Math.round(-0.3)` is -0, which a template literal writes as "0".
          .replace(
            ROTATION,
            (_match, head: string, value: string) =>
              `${head}rot="${Math.round(Number(value))}"`
          )
          .replace(textBox, '$1$2<wps:cNvSpPr txBox="1"/>')
      )
      .replace(noAltText, '$1');
    texts.set(entry, repaired);
    zip.updateFile(entry, Buffer.from(repaired, 'utf8'));
  }

  for (const [entry, xml] of texts) {
    if (xml.includes(markers.noAltText) || xml.includes(markers.textBox)) {
      throw new Error(
        `the drawing-group repair left a marker in ${entry.entryName}`
      );
    }
  }
  return zip.toBuffer();
}
