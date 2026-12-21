import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { fmt, metrics, type Annual, type Table } from "./bilanAnnuel";
export async function exportAnnual(b: Annual, format: string, closed: string) {
  const file = "Aquaponie-" + b.year;
  const title =
    "La Ferme de Bernard · Aquaponie " + b.year + " · Clôture " + closed;
  const history = b.history.filter((t) => t.rows.length);
  if (format === "Excel") {
    const book = new ExcelJS.Workbook();
    function add(name: string, tables: Table[]) {
      const sheet = book.addWorksheet(name);
      sheet.addRow([title]);
      for (const t of tables) {
        sheet.addRow([t.title]).font = {
          bold: true,
          color: { argb: "FF0D9488" },
        };
        const h = sheet.addRow(t.head);
        h.font = { bold: true, color: { argb: "FFFFFFFF" } };
        h.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF0D766E" },
        };
        sheet.addRows(t.rows);
        sheet.addRow([]);
      }
      sheet.columns.forEach((c) => (c.width = 26));
    }
    add("Synthèse annuelle", b.summary);
    history.forEach((t) => add(t.title, [t]));
    const url = URL.createObjectURL(
      new Blob([await book.xlsx.writeBuffer()], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = file + ".xlsx";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return;
  }
  const doc = new jsPDF("landscape");
  let y = 25;
  function heading() {
    doc.setFontSize(14);
    doc.setTextColor("#193447");
    doc.text(title, 14, 14);
  }
  function table(t: Table) {
    if (y > 167) {
      doc.addPage();
      y = 25;
    }
    doc.setTextColor("#09766d");
    doc.setFontSize(11);
    doc.text(t.title, 14, y);
    autoTable(doc, {
      startY: y + 3,
      margin: { top: 21 },
      head: [t.head],
      body: t.rows.map((row) =>
        Array.from(row, (v) => String(fmt(v)).replaceAll("\u202f", " ")),
      ),
      styles: { fontSize: 8 },
      headStyles: { fillColor: "#0d9488" },
      didDrawPage: heading,
    });
    y =
      (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY + 10;
  }
  b.summary.filter((t) => t.rows.length).forEach(table);
  for (const key of [...b.keys, "volume"] as const) {
    const series =
      key === "volume"
        ? [
            {
              name: "Volume (L)",
              color: "#0284c7",
              values: b.monthly.map((m) => m.volume),
            },
          ]
        : b.points
            .map((p, i) => ({
              ...p,
              values: b.monthly.map((m) => m.readings[i][key]?.mean),
            }))
            .filter((s) => s.values.some((v) => v != null));
    const values = series
      .flatMap((s) => s.values)
      .filter((v): v is number => v != null);
    if (!values.length) continue;
    doc.addPage();
    heading();
    doc.text(
      key === "volume"
        ? "Évolution des ajouts d’eau (L)"
        : metrics[key] + " · Moyennes mensuelles",
      14,
      30,
    );
    const min = Math.min(...values),
      max = Math.max(...values);
    doc.setFontSize(9);
    b.monthly.forEach((m, i) => doc.text(m.month, 35 + i * 21, 107));
    for (const v of new Set([min, max]))
      doc.text(String(fmt(v)), 12, 99 - (55 * (v - min)) / (max - min || 1));
    series.forEach((s) => {
      doc.setDrawColor(s.color);
      doc.setFillColor(s.color);
      let prev: number | undefined;
      s.values.forEach((v, i) => {
        if (v == null) {
          prev = undefined;
          return;
        }
        const x = 38 + i * 21,
          yy = 98 - (55 * (v - min)) / (max - min || 1);
        if (prev != null) doc.line(x - 21, prev, x, yy);
        doc.circle(x, yy, 1, "F");
        prev = yy;
      });
    });
    y = 117;
    table({
      title: "Valeurs mensuelles",
      head: ["Point", ...b.monthly.map((m) => m.month)],
      rows: series.map((s) => [s.name, ...s.values.map((v) => v ?? null)]),
    });
  }
  history.forEach(table);
  doc.save(file + ".pdf");
}
