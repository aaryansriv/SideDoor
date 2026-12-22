import Papa from "papaparse";
import { Unzip, UnzipInflate } from "fflate";
self.onmessage = async ({ data: { file, text, sheet } }) => {
  try {
    if (file?.size > 5242880 || text?.length > 5242880) throw Error();
    let rows: string[][] = [],
      names: string[] = [];
    if (file && /\.xlsx$/i.test(file.name)) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let expanded = 0;
      const zip = new Unzip((f) => {
        if (/vbaProject|encrypted/i.test(f.name)) throw Error();
        f.ondata = (err, b) => {
          expanded += b.length;
          if (err || expanded > 26214400) throw Error();
        };
        f.start();
      });
      zip.register(UnzipInflate);
      for (let i = 0; i < bytes.length; i += 8192)
        zip.push(bytes.subarray(i, i + 8192), i + 8192 >= bytes.length);
      const Excel = await import("exceljs");
      const book = new Excel.Workbook();
      await book.xlsx.load(bytes.buffer);
      names = book.worksheets.map((w) => w.name);
      const w = book.worksheets[sheet];
      if (w.rowCount > 2100 || w.columnCount > 50) throw Error();
      w.eachRow((r, n) => {
        const row: string[] = [];
        r.eachCell((c, i) => {
          row[i - 1] = c.type === 6 ? "⚠ Formula" : c.text;
        });
        rows[n - 1] = row;
      });
      rows = Array.from(rows, (r) => r || []);
    } else {
      if (file && !/\.(csv|tsv)$/i.test(file.name)) throw Error();
      const result = Papa.parse<string[]>(file ? await file.text() : text, {
        preview: 2102,
      });
      if (result.errors.some((e) => e.type === "Quotes")) throw Error();
      rows = result.data;
      if (rows.at(-1)?.length === 1 && !rows.at(-1)?.[0]) rows.pop();
    }
    if (
      rows.length > 2101 ||
      rows.some((r) => r.length > 50 || r.some((v) => v.length > 2000))
    )
      throw Error();
    self.postMessage({ rows, names });
  } catch {
    self.postMessage({
      error: "Unsupported or oversized file · use a smaller CSV or paste text",
    });
  }
};
