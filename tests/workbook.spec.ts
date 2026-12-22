import { test, expect } from "@playwright/test";
import { Workbook } from "exceljs";
test("500-row XLSX preview quarantines formulas and a broken address", async ({
  page,
}) => {
  test.setTimeout(90000);
  const book = new Workbook();
  const sheet = book.addWorksheet("Contacts");
  sheet.addRow(["Company Name", "City", "HR", "tech_email", "notes"]);
  for (let i = 0; i < 500; i++)
    sheet.addRow([
      "Sample " + i,
      "Noida",
      "hr" + i + "@sample.example",
      i === 5 ? "bad" : "",
      i === 4 ? { formula: "2+2", result: 4 } : null,
    ]);
  await page.goto("/?page=Import");
  await page.locator("main:not([inert]) input[type=file]").setInputFiles({
    name: "contacts.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(await book.xlsx.writeBuffer()),
  });
  await expect(page.getByText(/500 new companies/)).toBeVisible({
    timeout: 35000,
  });
  await expect(page.getByText(/replace formula/)).toBeVisible();
  await expect(page.getByText(/Correct bad/)).toBeVisible();
});
