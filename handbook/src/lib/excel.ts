import 'server-only';
import ExcelJS from 'exceljs';

export async function readTable(buf: ArrayBuffer): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  const out: string[][] = [];
  ws?.eachRow({ includeEmpty: true }, (row, n) => {
    if (n > 1100) return;
    const cells: string[] = [];
    for (let i = 1; i <= Math.min(row.cellCount, 60); i++) {
      const c = row.getCell(i), v = c.value;
      cells.push(v instanceof Date ? v.toISOString().slice(0, 10) : String(c.text ?? ''));
    }
    out.push(cells);
  });
  return out;
}
export async function writeTable(sheet: string, header: string[], rows: string[][]) {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(sheet);
  ws.addRow(header).font = { bold: true };
  rows.forEach((r) => ws.addRow(r)); // 모두 글자 칸이라 수식으로 실행되지 않는다
  ws.columns.forEach((c) => { c.width = 18; c.numFmt = '@'; });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export const xlsxResponse = (b: Buffer, name: string) => new Response(new Uint8Array(b), {
  headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'no-store' },
});
