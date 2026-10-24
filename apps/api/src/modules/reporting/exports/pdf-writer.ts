import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';
import type { ReportDocument, ReportTable } from './report-document.js';

const require = createRequire(import.meta.url);
/** Full Noto Sans: the subset fonts split Turkish letters across files. */
const FONT_REGULAR =
  require.resolve('@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf');
const FONT_BOLD =
  require.resolve('@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf');

const MARGIN = 54; // 1.905 cm, as in the RAD template
const ROW_PADDING = 4;
const GREY = '#6e6e73';
const RULE = '#d2d2d7';

/** Renders a report document as an A4 PDF with "Page X of Y" footers. */
export function writePdf(
  report: ReportDocument,
  pageLabel: (page: number, pages: number) => string,
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: { Title: report.title, Producer: 'PRUVISION', Creator: 'PRUVISION' },
  });
  doc.registerFont('regular', FONT_REGULAR);
  doc.registerFont('bold', FONT_BOLD);

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  doc.font('bold').fontSize(16).fillColor('black').text(report.title);
  doc.moveDown(0.5);
  for (const [label, value] of report.meta) {
    doc.font('bold').fontSize(9).text(`${label}: `, { continued: true });
    doc.font('regular').text(value);
  }
  for (const table of report.tables) drawTable(doc, table);

  doc.moveDown(1);
  doc.font('regular').fontSize(8).fillColor(GREY).text(report.note);

  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .font('regular')
      .fontSize(8)
      .fillColor(GREY)
      .text(pageLabel(i + 1, count), MARGIN, doc.page.height - MARGIN / 1.5, {
        width: doc.page.width - 2 * MARGIN,
        align: 'center',
      });
    doc.page.margins.bottom = bottom;
  }
  doc.end();
  return done;
}

function drawTable(doc: PDFKit.PDFDocument, table: ReportTable): void {
  const width = doc.page.width - 2 * MARGIN;
  const unit = width / table.widths.reduce((a, b) => a + b, 0);
  const columns = table.widths.map((w) => w * unit);
  const bottomLimit = () => doc.page.height - MARGIN - 12;

  doc.moveDown(1);
  doc.font('bold').fontSize(11).fillColor('black').text(table.title, MARGIN);
  doc.moveDown(0.3);

  const drawRow = (cells: string[], header: boolean) => {
    doc.font(header ? 'bold' : 'regular').fontSize(8);
    const height =
      Math.max(
        ...cells.map((c, i) =>
          doc.heightOfString(c, { width: columns[i] - ROW_PADDING }),
        ),
      ) +
      2 * ROW_PADDING;
    if (doc.y + height > bottomLimit()) {
      doc.addPage();
      if (!header) drawRow(table.headers, true);
      doc.font(header ? 'bold' : 'regular').fontSize(8);
    }
    const y = doc.y;
    let x = MARGIN;
    cells.forEach((c, i) => {
      doc
        .fillColor(header ? GREY : 'black')
        .text(c, x + ROW_PADDING / 2, y + ROW_PADDING, {
          width: columns[i] - ROW_PADDING,
        });
      x += columns[i];
    });
    doc
      .moveTo(MARGIN, y + height)
      .lineTo(MARGIN + width, y + height)
      .lineWidth(0.5)
      .strokeColor(RULE)
      .stroke();
    doc.x = MARGIN;
    doc.y = y + height;
  };

  drawRow(table.headers, true);
  for (const row of table.rows) {
    drawRow(
      row.map((c) => (c === null ? '' : String(c))),
      false,
    );
  }
}
