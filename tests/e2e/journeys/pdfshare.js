/* t-pdf-share: on phone a PDF in the viewer shows its cover, 「新标签打开 PDF」 and a 「分享」 button that hands the prefetched PDF File to
 * navigator.share (home-screen app: the new tab has no Safari toolbar, so it can't share or go back). Headless has no share sheet, so
 * navigator.share / canShare are stubbed (window.__ps.mode: "ok" | "refuse" | "nopdf") and the journey checks what share() received.
 * Checks (phone, en + zh): button shows with the right label; share() gets exactly one File, application/pdf, the PDF's name and byte size;
 * a refused share falls back to the plain download (.lb-dl download click); canShare refusing PDFs hides the button; desk keeps the iframe, no button.
 *   node tests/e2e/drive.js run tests/e2e/journeys/pdfshare.js --out work/t-pdf-share/verify/<run> --engines chromium,webkit
 */
const fs = require("fs"), path = require("path");
const ID = "fx-pdfshare";
/* a one-page PDF with valid xref offsets */
function pdf() {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    null, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const txt = "BT /F1 24 Tf 40 340 Td (PDF share test) Tj ET";
  objs[3] = `<< /Length ${txt.length} >>\nstream\n${txt}\nendstream`;
  let out = "%PDF-1.4\n"; const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map(n => String(n).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
const STUB = () => {
  window.__ps = { mode: "ok", calls: [] };
  const ok = d => !!(d && d.files && d.files.length && d.files.every(f => f.type === "image/png" || (f.type === "application/pdf" && window.__ps.mode !== "nopdf")));
  try { Object.defineProperty(Navigator.prototype, "canShare", { configurable: true, value: d => ok(d) }); } catch (_) { }
  try {
    Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: d => {
      window.__ps.calls.push((d.files || []).map(f => ({ name: f.name, type: f.type, size: f.size, isFile: f instanceof File })));
      return window.__ps.mode === "refuse" ? Promise.reject(new DOMException("refused", "NotAllowedError")) : Promise.resolve();
    } });
  } catch (_) { }
};
module.exports = {
  views: ["desk", "phone"],
  hash: () => "",
  async run(c) {
    const p = c.p, errs = [], dls = [];
    p.on("pageerror", e => errs.push(String(e).split("\n")[0]));
    p.on("download", d => dls.push(d.suggestedFilename()));
    await p.addInitScript(STUB);
    const dir = path.join(c.SCRATCH, "work", ID), buf = pdf();
    if (!(await c.state()).items.some(i => i.id === ID)) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "brief.pdf"), buf);
      await c.su("upsert-item", "--id", ID, "--title", "pdf share fixture", "--who", "smith", "--owner", "smith", "--category", "side",
        "--kind", "deliverable", "--stage", "review", "--draft", "Fixture card for the PDF share button.", "--label", "v1");
      await c.su("reply", ID, "smith", "PDF 附件 · a PDF", "--attach", `work/${ID}/brief.pdf`);
    }
    const lb = () => p.evaluate(() => {
      const r = document.getElementById("lb"), sh = r && r.querySelector(".lb-pdfsh"), go = r && r.querySelector(".lb-pdfc a.lb-pdfgo");
      return { on: !!r && r.classList.contains("on") && r.classList.contains("is-pdf"), iframe: !!(r && r.querySelector("iframe.lb-pdf")),
        go: go ? go.textContent.trim() : "", sh: sh ? sh.textContent.trim() : null, shVis: !!(sh && sh.getClientRects().length),
        wait: !!(sh && sh.classList.contains("wait")), calls: window.__ps.calls };
    });
    const openPdf = async () => {
      const sel = '#drawer .atts a[href$="/brief.pdf"]';
      await c.until(() => p.locator(sel).count(), 8000);
      await p.locator(sel).last().scrollIntoViewIfNeeded();
      await c.tap(sel);
      return c.until(async () => { const s = await lb(); return s.on && s; }, 8000);
    };
    const closeLb = async () => {
      if (c.view === "desk") await p.keyboard.press("Escape"); else await c.tap("#lb .lb-x");
      return c.until(() => p.evaluate(() => { const r = document.getElementById("lb"); return !r || !r.classList.contains("on"); }), 3000);
    };
    for (const lang of ["en", "zh"]) {
      const zh = lang === "zh";
      await p.evaluate(l => localStorage.setItem("rt.lang", JSON.stringify(l)), lang);
      await p.goto(c.BASE + "/", { waitUntil: "load" });
      await p.waitForFunction(() => window.App && App.ST && App.ST.meta && !document.getElementById("ut-splash"), null, { timeout: 20000 });
      await c.sleep(800);
      await p.evaluate(id => App.openItem(id), ID);
      const s = await openPdf();
      c.check(`${lang}: viewer opens on the PDF`, !!s, s);
      if (c.view === "desk") {
        c.check(`${lang} desk: iframe, no share button (unchanged)`, !!s && s.iframe && s.sh === null, s);
        await c.shot(`${lang}-desk-pdf`);
        await closeLb();
        continue;
      }
      const ready = await c.until(async () => { const x = await lb(); return x.sh && !x.wait && x; }, 8000);
      c.check(`${lang} phone: 「${zh ? "分享" : "Share"}」 beside 「${zh ? "新标签打开 PDF" : "Open PDF in new tab"}」`,
        !!ready && ready.shVis && ready.sh === (zh ? "分享" : "Share") && ready.go === (zh ? "新标签打开 PDF" : "Open PDF in new tab"), ready);
      await c.sleep(400); await c.shot(`${lang}-phone-pdf`);
      await c.tap("#lb .lb-pdfsh");
      const call = await c.until(async () => { const x = await lb(); return x.calls.length && x.calls[x.calls.length - 1]; }, 3000);
      c.check(`${lang} phone: share() gets one PDF File (type, name, size)`, !!call && call.length === 1 && call[0].isFile && call[0].type === "application/pdf"
        && call[0].name === "brief.pdf" && call[0].size === buf.length, { call, size: buf.length });
      c.check(`${lang} phone: viewer stays open after share`, (await lb()).on);

      await p.evaluate(() => { window.__ps.mode = "refuse"; });
      const n0 = dls.length;
      await c.tap("#lb .lb-pdfsh");
      const fell = await c.until(async () => dls.length > n0, 5000);
      c.check(`${lang} phone: refused share falls back to the download`, !!fell && (dls.length > n0), { dls: dls.slice(n0) });
      await closeLb();

      await p.evaluate(() => { window.__ps.mode = "nopdf"; });
      const s2 = await openPdf();
      c.check(`${lang} phone: no PDF file sharing -> no share button, new-tab link stays`, !!s2 && s2.sh === null && !!s2.go, s2);
      await closeLb();
      await p.evaluate(() => { window.__ps.mode = "ok"; window.__ps.calls = []; });
    }
    c.check("no page errors", !errs.length, errs);
  },
};
