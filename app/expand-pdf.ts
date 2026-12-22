import { PDFDocument } from "pdf-lib";
self.onmessage = async ({ data }: { data: ArrayBuffer }) => {
  try {
    const doc = await PDFDocument.load(data, { updateMetadata: false });
    for (const page of doc.getPages()) {
      const { x, y, width, height } = page.getCropBox();
      // Some LaTeX tables extend beyond the right margin. Only widen the local copy.
      page.setMediaBox(x, y, width + 144, height);
      page.setCropBox(x, y, width + 144, height);
    }
    self.postMessage(await doc.save({ useObjectStreams: false }));
  } catch {
    self.postMessage(null);
  }
};
