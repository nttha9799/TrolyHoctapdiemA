import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const candidates = [
  path.join(root, "node_modules", "react-pdf", "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs"),
  path.join(root, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs"),
  path.join(root, "node_modules", "react-pdf", "node_modules", "pdfjs-dist", "legacy", "build", "pdf.worker.min.mjs"),
  path.join(root, "node_modules", "pdfjs-dist", "legacy", "build", "pdf.worker.min.mjs"),
];

const target = path.join(root, "public", "pdf.worker.min.mjs");
fs.mkdirSync(path.dirname(target), { recursive: true });

const found = candidates.find((p) => fs.existsSync(p));
if (found) {
  fs.copyFileSync(found, target);
  console.log(`[copy-pdf-worker] Copied ${path.relative(root, found)} -> public/pdf.worker.min.mjs`);
} else {
  console.warn("[copy-pdf-worker] pdfjs-dist worker not found yet (skipping until install finishes).");
}
