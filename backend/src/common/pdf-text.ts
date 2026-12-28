/**
 * A PDF's text layer (bond issue letters, relay attachments). `pdfjs-dist` is
 * published as ES modules only, so it is loaded with a dynamic `import()`, which
 * the compiler keeps native under `module: nodenext`. This is the one module that touches it. Jest cannot load an
 * ES module from `node_modules` in this project, so the unit tests of everything
 * else mock `extractPdfText`, and `pdf-text.spec.ts` reads a real saved PDF in a
 * child Node process with the same `PDF_OPEN_OPTIONS`.
 */

/**
 * pdf.js options (the document bytes are added by the caller): no system fonts,
 * no font-face injection, and no console noise. pdf.js 6 never evaluates
 * generated code, so there is no `isEvalSupported` switch to turn off.
 */
export const PDF_OPEN_OPTIONS = {
  useSystemFonts: false,
  disableFontFace: true,
  verbosity: 0,
} as const;

export interface PdfTextItem {
  readonly str?: string;
  readonly hasEOL?: boolean;
  /** pdf.js text matrix; [4] is x and [5] is y, from the bottom of the page. */
  readonly transform?: readonly number[];
  readonly width?: number;
}

/**
 * Items within this many points of each other vertically are one row: fund
 * statements set the label, code and amount columns a little off one another.
 */
const ROW_TOLERANCE = 4;

/** A gap smaller than this is one word or number split into two items. */
const JOIN_GAP = 1;

/**
 * The pages as visual rows: items grouped by height and ordered left to right,
 * so a table's label, code and amount cells read as one line.
 */
export function pagesToRows(
  pages: readonly (readonly PdfTextItem[])[],
): string[] {
  return pages.flatMap((items) => {
    const placed = items
      .filter((item) => item.str?.trim())
      .map((item) => ({
        text: item.str!.trim(),
        x: item.transform?.[4] ?? 0,
        y: item.transform?.[5] ?? 0,
        width: item.width ?? 0,
      }))
      .sort((a, b) => b.y - a.y);
    const rows: (typeof placed)[] = [];
    for (const item of placed) {
      const row = rows[rows.length - 1];
      if (row && row[0].y - item.y <= ROW_TOLERANCE) row.push(item);
      else rows.push([item]);
    }
    return rows.map((row) =>
      [...row]
        .sort((a, b) => a.x - b.x)
        .reduce((line, item, i, sorted) => {
          if (i === 0) return item.text;
          const before = sorted[i - 1];
          // Only on one baseline: a raised footnote mark is not part of it.
          const touching =
            Math.abs(item.y - before.y) < 0.5 &&
            before.width > 0 &&
            item.x - (before.x + before.width) < JOIN_GAP;
          return line + (touching ? "" : " ") + item.text;
        }, ""),
    );
  });
}

/** The text of the pages: each item's string, a newline where pdf.js ends a line. */
export function pagesToText(
  pages: readonly (readonly PdfTextItem[])[],
): string {
  let text = "";
  for (const items of pages) {
    for (const item of items)
      text += (item.str ?? "") + (item.hasEOL ? "\n" : "");
    text += "\n";
  }
  return text;
}

/**
 * Throws when the bytes are not a PDF, or when `maxPages` is given and the
 * document claims more. No `maxPages` means no cap (the relay's upload limit
 * bounds its size). Text is untrimmed; empty for an image-only PDF.
 */
export async function extractPdfText(
  bytes: Uint8Array,
  maxPages?: number,
): Promise<string> {
  return pagesToText(await readPdfPages(bytes, maxPages));
}

/** The document's visual rows (see `pagesToRows`); same limits and errors. */
export async function extractPdfRows(
  bytes: Uint8Array,
  maxPages?: number,
): Promise<string[]> {
  return pagesToRows(await readPdfPages(bytes, maxPages));
}

async function readPdfPages(
  bytes: Uint8Array,
  maxPages?: number,
): Promise<PdfTextItem[][]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // A copy: pdf.js transfers the buffer to its worker and detaches it.
  const task = pdfjs.getDocument({
    ...PDF_OPEN_OPTIONS,
    data: new Uint8Array(bytes),
  });
  try {
    const document = await task.promise;
    if (maxPages !== undefined && document.numPages > maxPages) {
      throw new Error(`PDF has ${document.numPages} pages`);
    }
    const pages: PdfTextItem[][] = [];
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      pages.push(content.items as PdfTextItem[]);
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
