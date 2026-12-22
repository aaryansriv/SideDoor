import { test, expect } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
test("reads text beyond PDF margins and preserves the next page", async ({
  page,
}) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const first = doc.addPage([300, 400]);
  first.drawText("Projects", { x: 14, y: 340, font, size: 14 });
  first.drawText("Analytics dashboard | Power BI Sep 2025", {
    x: 155,
    y: 310,
    size: 11,
    font,
  });
  doc
    .addPage([300, 400])
    .drawText("Skills\nSQL and reporting", { x: 16, y: 315, font, size: 13 });
  await page.goto("/?page=Resume");
  await page.locator("main:not([inert]) input[type=file]").setInputFiles({
    name: "example.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  });
  await expect(page.getByLabel("Résumé text")).toHaveValue(
    /Power BI Sep 2025[\s\S]*SQL and reporting/,
    { timeout: 30000 },
  );
  await expect(page.getByText(/Recovered text beyond/)).toBeVisible();
});
test("reads LaTeX without sending requests for includes", async ({ page }) => {
  await page.goto("/?page=Resume");
  const source = String.raw`\documentclass{article}
 \begin{document}
 \section{Experience}
 \resumeSubheading{Example Labs}{2025}{Developer}{Remote}
 \resumeItem{Built \textbf{indexing} for search \& retrieval.}
 \input{other}
 \end{document}`;
  await page.locator("main:not([inert]) input[type=file]").setInputFiles({
    name: "example.tex",
    mimeType: "text/plain",
    buffer: Buffer.from(source),
  });
  await expect(page.getByLabel("Résumé text")).toHaveValue(
    /Example Labs.*Developer[\s\S]*Built indexing for search & retrieval./,
  );
  await expect(page.getByText(/External TeX/)).toBeVisible();
});
