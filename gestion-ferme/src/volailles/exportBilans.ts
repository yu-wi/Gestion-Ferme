import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { afficher, type Rapport } from './bilansAnnuels.ts';

export async function exporter(r: Rapport, format: 'PDF' | 'Excel') {
  if (format === 'PDF') {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setTextColor('#183247').setFontSize(16).text(r.titre, 14, 16);
    doc.setFontSize(10).text(r.note, 14, 24, { maxWidth: 265 });
    let y = 42;
    for (const t of r.tableaux) {
      if (y > 180) {
        doc.addPage();
        y = 15;
      }
      doc.setFontSize(12).text(t.titre, 14, y);
      autoTable(doc, {
        startY: y + 3,
        head: [t.colonnes],
        body: t.lignes.map((row) => row.map(afficher)),
        headStyles: { fillColor: '#2563eb' },
        styles: { fontSize: 8, cellPadding: 2 },
        rowPageBreak: 'avoid',
        didParseCell: ({ cell }) => {
          if (typeof cell.raw === 'number') cell.styles.halign = 'right';
        },
        didDrawPage: ({ cursor }) => {
          y = (cursor?.y ?? 180) + 10;
        },
      });
    }
    return doc.output('blob');
  }
  const book = new ExcelJS.Workbook();
  r.tableaux.forEach((t, i) => {
    const sheet = book.addWorksheet(['Synthèse', 'Analyse', 'Lots'][i], {
      views: [{ state: 'frozen', ySplit: 4 }],
    });
    for (const label of [r.titre, t.titre, r.note]) {
      const row = sheet.addRow([label]);
      sheet.mergeCells(row.number, 1, row.number, t.colonnes.length);
      row.height = row.number === 3 ? 42 : 21;
      row.getCell(1).alignment = { wrapText: true, vertical: 'middle' };
    }
    const head = sheet.addRow(t.colonnes);
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    sheet.columns.forEach((c) => {
      c.width = 19;
    });
    for (const ligne of t.lignes) {
      sheet.addRow(ligne.map((v) => v ?? '—')).eachCell((c) => {
        if (typeof c.value === 'number' && !Number.isInteger(c.value)) c.numFmt = '#,##0.00';
      });
    }
  });
  return new Blob([await book.xlsx.writeBuffer()], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
