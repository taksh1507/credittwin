// Renders the short submission summary, with real screenshots, to docs/CreditTwin_Summary.pdf.
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const image = (name) => `data:image/png;base64,${readFileSync(`docs/screenshots/${name}.png`).toString("base64")}`;
const figure = (name, caption) => `<figure><img src="${image(name)}"><figcaption>${caption}</figcaption></figure>`;
const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const inline = (s) => escape(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>");

// SUBMISSION.md is the single source of the text.
const body = readFileSync("SUBMISSION.md", "utf8")
  .split(/\r?\n\r?\n/)
  .map((block) => {
    const lines = block.trim().split(/\r?\n/);
    if (lines[0].startsWith("# ")) return `<h1>${inline(lines[0].slice(2))}</h1>`;
    if (lines[0].startsWith("## ")) return `<h2>${inline(lines[0].slice(3))}</h2>`;
    if (/^\d\. /.test(lines[0])) return `<ol>${lines.map((l) => `<li>${inline(l.slice(3))}</li>`).join("")}</ol>`;
    return `<p>${lines.map((l) => inline(l.trim())).join("<br>")}</p>`;
  })
  .join("\n");

const html = `<!doctype html><meta charset="utf-8"><style>
  body { font: 10.5pt/1.45 "Segoe UI", sans-serif; color: #14233b; }
  h1 { font-size: 18pt; margin: 0 0 6pt; } h2 { font-size: 12pt; margin: 12pt 0 4pt; } p, ol { margin: 0 0 6pt; }
  figure { margin: 0 0 14pt; break-inside: avoid; } img { width: 100%; border: 1px solid #d8d2c4; }
  figcaption { font-size: 9pt; color: #56657d; margin-top: 3pt; } .shots { break-before: page; }
</style>${body}<section class="shots"><h2>Screens from the tested build</h2>
${figure("desktop-02-same-total-different-result", "Both splits show 55%; only one survives a late salary.")}
${figure("desktop-06-shock-repair", "Late salary plus an emergency: the app offers a different total and says why.")}
${figure("desktop-13-saved-evidence", "A saved forecast checked against later observations.")}
</section>`;

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.pdf({ path: "docs/CreditTwin_Summary.pdf", format: "A4", margin: { top: "16mm", bottom: "16mm", left: "16mm", right: "16mm" } });
await browser.close();
console.log("Wrote docs/CreditTwin_Summary.pdf");
