import { isLatex, latexText, normalizeResume } from "../lib/resume-text";
export async function readResume(file: File) {
  if (file.size > 5242880) throw Error("Choose a résumé under 5 MiB.");
  if (/\.(tex|latex|txt)$/i.test(file.name)) {
    const raw = await file.text();
    if (raw.length > 250000)
      throw Error("Source too large. Upload the compiled PDF.");
    if (isLatex(raw) || !file.name.toLowerCase().endsWith(".txt"))
      return { ...latexText(raw), label: "LaTeX" };
    return { body: normalizeResume(raw), label: "Text", warning: "" };
  }

  const first = await extract(await file.arrayBuffer());
  if (first.edge) {
    try {
      const wide = await extract(await widened(file));
      if (wide.body.length > first.body.length)
        return {
          ...wide,
          warning:
            "Recovered text beyond the right margin. Check it before saving. " +
            wide.warning,
        };
    } catch {
      return {
        ...first,
        warning:
          "Text may be clipped on the right. Check the preview or use the .tex source.",
      };
    }
  }
  return first;
}

function widened(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./expand-pdf.ts", import.meta.url));
    const stop = () => {
      worker.terminate();
      clearTimeout(timer);
      reject(Error("Unable to recover page margin"));
    };
    const timer = setTimeout(stop, 10000);
    worker.onmessage = ({ data }) => {
      if (!data) return stop();
      clearTimeout(timer);
      worker.terminate();
      resolve(data);
    };
    worker.onerror = stop;
    file
      .arrayBuffer()
      .then((buffer) => worker.postMessage(buffer, [buffer]))
      .catch(stop);
  });
}
async function extract(data: ArrayBuffer | Uint8Array) {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc =
    "/pdf.worker.min.mjs?compat=" + pdf.version;
  const task = pdf.getDocument({ data, useSystemFonts: true });
  let expired = false,
    edge = false;
  const timer = setTimeout(() => {
    expired = true;
    void task.destroy();
  }, 30000);
  try {
    const doc = await task.promise;
    if (doc.numPages > 20) throw Error("Choose a PDF with up to 20 pages.");
    const pages: string[] = [],
      empty: number[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      let result = "",
        right = 0,
        y = 0;
      for (const t of items) {
        if (!("str" in t)) continue;
        const left = t.transform[4],
          top = t.transform[5],
          height = Math.max(1, t.height);
        if (
          result &&
          !result.endsWith("\n") &&
          Math.abs(top - y) > height * 0.65
        )
          result += "\n";
        if (result && !/\s$/.test(result) && left - right > height * 0.12)
          result += " ";
        result += t.str + (t.hasEOL ? "\n" : "");
        right = left + t.width;
        y = top;
        if (t.str.trim() && right >= page.view[2] - 10) edge = true;
      }
      const cleaned = normalizeResume(result);
      if (!cleaned) empty.push(n);
      pages.push(cleaned);
      page.cleanup();
    }
    const body = pages.join("\n\n").trim();
    return {
      body,
      edge,
      label: doc.numPages + " page" + (doc.numPages === 1 ? "" : "s"),
      warning: empty.length
        ? "Missing text on page " + empty.join(", ") + ". Try the .tex source."
        : body.includes("\ufffd")
          ? "Some glyphs could not be decoded. Check the preview or upload the .tex source."
          : "",
    };
  } catch (err) {
    if (expired) throw Error("Reading took too long. Try the .tex source.");
    if (err instanceof Error && err.name === "PasswordException")
      throw Error(
        "This PDF needs a password. Upload an unlocked copy or .tex source.",
      );
    if (err instanceof Error && err.message.startsWith("Choose a PDF"))
      throw err;
    throw Error(
      "This PDF could not be decoded. Try the .tex source or paste the résumé text.",
    );
  } finally {
    clearTimeout(timer);
    await task.destroy().catch(() => {});
  }
}
