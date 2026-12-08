import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const ROOT = process.cwd();
const ICONS_DIR = path.join(ROOT, "public", "icons");
const SAMPLE_PDF_PATH = path.join(ROOT, "public", "sample-textbook.pdf");

// ============================================================================
// Pure Node RGBA PNG Generator (zlib + CRC32, zero native dependencies)
// ============================================================================

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgbaPixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter type 0
    rgbaPixels.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Signed distance to a rounded rectangle centered at (cx, cy).
 */
function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - (halfW - radius);
  const qy = Math.abs(py - cy) - (halfH - radius);
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - radius;
}

function renderStudyOsIcon(size, maskable = true) {
  const buf = Buffer.alloc(size * size * 4);
  const center = size / 2;
  const bgHalf = maskable ? size * 0.5 : size * 0.46;
  const bgRadius = maskable ? size * 0.22 : size * 0.2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      // Background rounded square alpha
      const bgDist = sdRoundedBox(x + 0.5, y + 0.5, center, center, bgHalf, bgHalf, bgRadius);
      const bgAlpha = clamp01(0.5 - bgDist);

      if (bgAlpha <= 0) {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
        continue;
      }

      // Soft Blossom Rose gradient (#BE3463 -> #9D174D)
      const gradT = clamp01((nx + ny) * 0.5);
      let r = lerp(225, 175, gradT);
      let g = lerp(82, 42, gradT);
      let b = lerp(130, 92, gradT);

      // Subtle top-left highlight glow
      const glow = Math.max(0, 1 - Math.hypot(nx - 0.25, ny - 0.2) * 1.6);
      r = lerp(r, 251, glow * 0.35);
      g = lerp(g, 196, glow * 0.35);
      b = lerp(b, 214, glow * 0.35);

      // Stylized open book / bento card motif in white
      const leftPageDist = sdRoundedBox(
        nx,
        ny,
        0.37,
        0.51,
        0.135,
        0.18,
        0.03
      );
      const rightPageDist = sdRoundedBox(
        nx,
        ny,
        0.63,
        0.51,
        0.135,
        0.18,
        0.03
      );
      // Spine connector
      const spineDist = sdRoundedBox(nx, ny, 0.5, 0.52, 0.025, 0.16, 0.01);

      // Bookmark ribbon on top-right page
      const ribbonDist = sdRoundedBox(nx, ny, 0.65, 0.37, 0.028, 0.06, 0.008);

      // Lines on left page
      const line1 = sdRoundedBox(nx, ny, 0.37, 0.44, 0.08, 0.014, 0.007);
      const line2 = sdRoundedBox(nx, ny, 0.37, 0.50, 0.08, 0.014, 0.007);
      const line3 = sdRoundedBox(nx, ny, 0.35, 0.56, 0.06, 0.014, 0.007);

      // Lines on right page
      const rline1 = sdRoundedBox(nx, ny, 0.63, 0.47, 0.08, 0.014, 0.007);
      const rline2 = sdRoundedBox(nx, ny, 0.63, 0.53, 0.08, 0.014, 0.007);

      const pageUnion = Math.min(leftPageDist, rightPageDist, spineDist);
      const pageAlpha = clamp01(0.5 - pageUnion * size);

      if (pageAlpha > 0) {
        // White pages
        r = lerp(r, 255, pageAlpha * 0.96);
        g = lerp(g, 255, pageAlpha * 0.96);
        b = lerp(b, 255, pageAlpha * 0.96);

        // Rose lines inside pages
        const linesUnion = Math.min(line1, line2, line3, rline1, rline2);
        const lineAlpha = clamp01(0.5 - linesUnion * size);
        if (lineAlpha > 0) {
          r = lerp(r, 190, lineAlpha * 0.72);
          g = lerp(g, 52, lineAlpha * 0.72);
          b = lerp(b, 99, lineAlpha * 0.72);
        }

        // Amber accent bookmark (#F59E0B)
        const ribbonAlpha = clamp01(0.5 - ribbonDist * size);
        if (ribbonAlpha > 0) {
          r = lerp(r, 245, ribbonAlpha);
          g = lerp(g, 158, ribbonAlpha);
          b = lerp(b, 11, ribbonAlpha);
        }
      }

      buf[idx] = Math.round(r);
      buf[idx + 1] = Math.round(g);
      buf[idx + 2] = Math.round(b);
      buf[idx + 3] = Math.round(bgAlpha * 255);
    }
  }

  return encodePngRgba(size, size, buf);
}

// ============================================================================
// 6-Page Academic PDF Generator (pdf-lib, WinAnsi-safe selectable text)
// ============================================================================

const TEXTBOOK_PAGES = [
  {
    chapter: "CHUONG 1: GIAI PHAU & SINH LY HE TUAN HOAN",
    subtitle: "Bai 1.1 - Cau tao Tim & Chu chuyen Tim",
    blocks: [
      {
        heading: "1. Cau tao 4 buong tim & Van tim",
        lines: [
          "Tim gom 2 tam nhi (phai, trai) va 2 tam that (phai, trai).",
          "Van nhi-that: Van 3 la (phai) va Van 2 la / Van hai la (trai).",
          "Van to chim: Van dong mach phoi va Van dong mach chu.",
        ],
      },
      {
        heading: "2. Chi so Sinh ly Tuan hoan binh thuong",
        lines: [
          "Tan so tim nguoi truong thanh nghi ngoi: 60 - 100 lan/phut.",
          "Huyet ap dong mach binh thuong: Tam thu 90 - 139 mmHg; Tam truong 60 - 89 mmHg.",
          "Cung luong tim: CO = HR x SV (trung binh ~ 5 lit/phut).",
        ],
      },
      {
        heading: "3. Luu y khi kham lam sang",
        lines: [
          "Vi tri nghe mom tim: Khoang lien suon V duong trung don trai.",
          "Tieng T1: dong van nhi-that; Tieng T2: dong van dong mach chu va phoi.",
        ],
      },
    ],
  },
  {
    chapter: "CHUONG 1: SINH LY HO HAP & KHI MAU",
    subtitle: "Bai 1.2 - Trao doi khi & SpO2 lam sang",
    blocks: [
      {
        heading: "1. Chi so Ho hap & Oxy mau",
        lines: [
          "Nhip tho binh thuong o nguoi lon: 16 - 20 lan/phut.",
          "Do bao hoa Oxy mao mach (SpO2): 95% - 100% (khi troi).",
          "Can theo doi suy ho hap khi SpO2 < 92% hoac nhip tho > 24 lan/phut.",
        ],
      },
      {
        heading: "2. Nguyen tac Tho Oxy an toan",
        lines: [
          "Kiem tra y lenh bac si ve lieu luong (lit/phut) va dung cu tho (gong kinh, mat na).",
          "Voi benh nhan COPD: duy tri muc SpO2 muc tieu 88% - 92%, tranh tho oxy lieu cao.",
          "Lam am binh oxy va kiem tra da vung tai, mui moi 4 gio de tranh loet ty de.",
        ],
      },
    ],
  },
  {
    chapter: "CHUONG 2: DIEU DUONG CO BAN - DAU HIEU SINH TON",
    subtitle: "Bai 2.1 - Quy trinh Do 5 Dau hieu Sinh ton",
    blocks: [
      {
        heading: "1. Bon chi so co ban + Dau la dau hieu thu 5",
        lines: [
          "1) Than nhiet: 36.5 - 37.5 do C (mieng, nach, hau mon).",
          "2) Mach: 60 - 100 lan/phut (bat mach quay 1 phut day du neu loan nhip).",
          "3) Nhip tho: 16 - 20 lan/phut (dem kin dao khi benh nhan nghi ngoi).",
          "4) Huyet ap (HA): do sau khi benh nhan nghi it nhat 5 - 10 phut.",
        ],
      },
      {
        heading: "2. Quy tac Chong nhiem khuan & Ghi chep",
        lines: [
          "Rua tay thuong quy truoc va sau khi tiep xuc tung nguoi benh.",
          "Sat khuan qua bop/ong nghe va ve sinh nhiet ke dung quy trinh.",
          "Ghi chep trung thuc len bang theo doi ngay lap tuc sau khi do.",
        ],
      },
    ],
  },
  {
    chapter: "CHUONG 2: TINH LIEU THUOC & TOC DO TRUYEN DICH",
    subtitle: "Bai 2.2 - Cong thuc Tinh giot/phut & Pha thuoc an toan",
    blocks: [
      {
        heading: "1. Cong thuc Tinh Toc do Truyen dich Tinh mach",
        lines: [
          "Toc do (giot/phut) = (The tich dich (mL) x He so giot) / (Thoi gian (gio) x 60).",
          "Day truyen thuong: He so giot = 20 giot/mL. Day truyen nhi: 60 giot/mL.",
          "Vi du: Truyen 500 mL NaCl 0.9% trong 4 gio voi day 20 giot/mL:",
          "Toc do = (500 x 20) / (4 x 60) = 10000 / 240 = 41.6 -> 42 giot/phut.",
        ],
      },
      {
        heading: "2. Nguyen tac 5 Dung khi Dung thuoc",
        lines: [
          "1. Dung nguoi benh  2. Dung thuoc  3. Dung lieu",
          "4. Dung duong dung  5. Dung thoi gian (cong them Ghi chep & Theo doi phan ve).",
        ],
      },
    ],
  },
  {
    chapter: "CHUONG 3: QUY TRINH KY THUAT DIEU DUONG (OSCE)",
    subtitle: "Bai 3.1 - Tiem bap & Thay bang Vo khuan",
    blocks: [
      {
        heading: "1. Ky thuat Tiem bap An toan",
        lines: [
          "Goc dam kim tiem bap: 90 do so voi mat da.",
          "Vung co delta: duoi mom cung vai 3 khoat ngon tay (toi da 2 mL).",
          "Vung mong (1/4 tren ngoai): tranh day than kinh toa.",
          "Rut nong kiem tra xem co mau khong truoc khi bom thuoc cham.",
        ],
      },
      {
        heading: "2. Thay bang Vet thuong Vo khuan",
        lines: [
          "Dung 2 kep rieng biet: 1 kep ban thao bang cu, 1 kep vo khuan rua vet thuong.",
          "Nguyen tac rua: tu vung sach den vung ban, tu trong ra ngoai (vet mo sach).",
        ],
      },
    ],
  },
  {
    chapter: "CHUONG 3: BO CAU HOI ON TAP LAM SANG",
    subtitle: "Tong hop Kiem tra Thuc hanh & Ly thuyet",
    blocks: [
      {
        heading: "Tinh huong nhanh",
        lines: [
          "Ca 1. Tinh toc do truyen 1000 mL Ringer Lactat trong 8 gio (day 20 giot/mL).",
          "      -> Dap an: (1000 x 20) / (8 x 60) = 42 giot/phut.",
          "Ca 2. Benh nhan COPD dang kho tho, SpO2 86%: muc SpO2 muc tieu la bao nhieu?",
          "      -> Dap an: 88% - 92% (tranh uc che trung tam ho hap).",
          "Ca 3. Goc dam kim cua tiem bap vs tiem duoi da? -> Bap: 90 do; Duoi da: 45 do.",
        ],
      },
      {
        heading: "Meo hoc voi StudyOS",
        lines: [
          "Boi vang y chinh, boi hong do cho chua hieu de day vao Can hoi lai.",
          "Cat anh hinh/cong thuc dan thang vao Trang viet tay Apple Pencil!",
        ],
      },
    ],
  },
];

async function generateSamplePdf() {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle("Giao trinh mau Dieu duong - Giai phau & Dieu duong co ban");
  pdfDoc.setAuthor("StudyOS Nursing Library");
  pdfDoc.setSubject("Giai phau tuan hoan, ho hap, dau hieu sinh ton va truyen dich");

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginX = 54;

  const rose = rgb(0.75, 0.2, 0.39);
  const slate900 = rgb(0.17, 0.11, 0.13);
  const slate600 = rgb(0.43, 0.32, 0.37);
  const borderGray = rgb(0.95, 0.88, 0.91);
  const bgSoft = rgb(1.0, 0.97, 0.98);

  TEXTBOOK_PAGES.forEach((content, index) => {
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    const pageNum = index + 1;

    // Header bar
    page.drawText("StudyOS Thu vien Dieu duong  |  Giao trinh mau", {
      x: marginX,
      y: pageHeight - 42,
      size: 9,
      font: fontBold,
      color: rose,
    });

    page.drawLine({
      start: { x: marginX, y: pageHeight - 52 },
      end: { x: pageWidth - marginX, y: pageHeight - 52 },
      thickness: 0.75,
      color: borderGray,
    });

    // Chapter Title
    page.drawText(content.chapter, {
      x: marginX,
      y: pageHeight - 88,
      size: 15,
      font: fontBold,
      color: slate900,
    });

    page.drawText(content.subtitle, {
      x: marginX,
      y: pageHeight - 108,
      size: 11,
      font: fontRegular,
      color: rose,
    });

    let cursorY = pageHeight - 148;

    for (const block of content.blocks) {
      const boxHeight = 36 + block.lines.length * 18;
      page.drawRectangle({
        x: marginX,
        y: cursorY - boxHeight + 16,
        width: pageWidth - marginX * 2,
        height: boxHeight,
        color: bgSoft,
        borderColor: borderGray,
        borderWidth: 0.75,
      });

      page.drawText(block.heading, {
        x: marginX + 14,
        y: cursorY - 4,
        size: 11.5,
        font: fontBold,
        color: slate900,
      });

      let lineY = cursorY - 24;
      for (const line of block.lines) {
        const isFormula =
          line.includes("=") || line.includes("->") || line.includes("mmHg");
        page.drawText(line, {
          x: marginX + 14,
          y: lineY,
          size: isFormula ? 9.8 : 10.2,
          font: isFormula ? fontMono : fontRegular,
          color: slate600,
        });
        lineY -= 18;
      }

      cursorY -= boxHeight + 20;
    }

    // Footer
    page.drawLine({
      start: { x: marginX, y: 54 },
      end: { x: pageWidth - marginX, y: 54 },
      thickness: 0.75,
      color: borderGray,
    });

    page.drawText(
      `Trang ${pageNum} / ${TEXTBOOK_PAGES.length}  -  Tai lieu mau cho che do dung thu`,
      {
        x: marginX,
        y: 36,
        size: 9,
        font: fontRegular,
        color: slate600,
      }
    );
  });

  const pdfBytes = await pdfDoc.save();
  fs.mkdirSync(path.dirname(SAMPLE_PDF_PATH), { recursive: true });
  fs.writeFileSync(SAMPLE_PDF_PATH, Buffer.from(pdfBytes));
  console.log(`[generate-assets] Generated ${path.relative(ROOT, SAMPLE_PDF_PATH)} (${pdfBytes.length} bytes)`);
}

async function main() {
  fs.mkdirSync(ICONS_DIR, { recursive: true });

  const iconSpecs = [
    { filename: "icon-192x192.png", size: 192, maskable: true },
    { filename: "icon-512x512.png", size: 512, maskable: true },
    { filename: "apple-touch-icon.png", size: 180, maskable: true },
  ];

  const hasCustomLogo = fs.existsSync(path.join(ICONS_DIR, "logo-original.png"));
  if (!hasCustomLogo) {
    for (const spec of iconSpecs) {
      const pngBuffer = renderStudyOsIcon(spec.size, spec.maskable);
      const outPath = path.join(ICONS_DIR, spec.filename);
      fs.writeFileSync(outPath, pngBuffer);
      console.log(`[generate-assets] Generated ${path.relative(ROOT, outPath)} (${pngBuffer.length} bytes)`);
    }
  } else {
    console.log("[generate-assets] Keeping custom logo icons derived from public/icons/logo-original.png");
  }

  await generateSamplePdf();
}

main().catch((err) => {
  console.error("[generate-assets] Failed:", err);
  process.exit(1);
});
