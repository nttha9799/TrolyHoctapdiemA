import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcFonts = path.join(root, "node_modules", "mathlive", "fonts");
const destFonts = path.join(root, "public", "mathlive", "fonts");

if (fs.existsSync(srcFonts)) {
  fs.mkdirSync(destFonts, { recursive: true });
  for (const entry of fs.readdirSync(srcFonts)) {
    const srcFile = path.join(srcFonts, entry);
    const destFile = path.join(destFonts, entry);
    if (fs.statSync(srcFile).isFile()) {
      fs.copyFileSync(srcFile, destFile);
    }
  }
  console.log("[copy-mathlive-assets] Copied mathlive fonts -> public/mathlive/fonts");
} else {
  console.warn("[copy-mathlive-assets] mathlive fonts directory not found yet.");
}
