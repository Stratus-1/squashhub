import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from 'npm:pdf-lib@1.17.1';

export type CsirFormDetails = {
  fullNames: string;
  surname: string;
  cellphone: string;
  email: string;
  gender: 'M' | 'F';
  memberType: 'csir_employee' | 'non_csir';
  medicalAidName: string;
  medicalAidNumber: string;
  nextOfKinName: string;
  nextOfKinSurname: string;
  nextOfKinRelationship: string;
  nextOfKinPhone: string;
  nextOfKinEmail: string;
  rsaIdNumber: string;
  passportNumber: string;
  csirCardNumber: string;
  csirDepartment: string;
  startDate: string;
  signatureDate: string;
  guardianName: string;
};

const clean = (value: unknown) => String(value ?? '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();

function value(page: PDFPage, font: PDFFont, text: unknown, x: number, top: number, maxWidth = 320, size = 10) {
  let s = clean(text); if (!s) return;
  let fontSize = size;
  while (fontSize > 6 && font.widthOfTextAtSize(s, fontSize) > maxWidth) fontSize -= 0.5;
  if (font.widthOfTextAtSize(s, fontSize) > maxWidth) {
    while (s.length > 1 && font.widthOfTextAtSize(`${s}…`, fontSize) > maxWidth) s = s.slice(0, -1);
    s = `${s}…`;
  }
  page.drawText(s, { x, y: page.getHeight() - top - fontSize, size: fontSize, font, color: rgb(0.04, 0.08, 0.14) });
}

function dateValue(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]} / ${m[2]} / ${m[1]}` : clean(iso);
}

async function signatureImage(doc: PDFDocument, bytes: Uint8Array) {
  try { return await doc.embedPng(bytes); } catch { return await doc.embedJpg(bytes); }
}

function drawSignature(page: PDFPage, image: Awaited<ReturnType<typeof signatureImage>>, x: number, top: number, width: number, height: number) {
  const scale = Math.min(width / image.width, height / image.height);
  const w = image.width * scale, h = image.height * scale;
  page.drawImage(image, { x, y: page.getHeight() - top - h, width: w, height: h });
}

export async function buildCsirMembershipPdf(details: CsirFormDetails, signature: Uint8Array, guardianSignature?: Uint8Array, template?: Uint8Array) {
  const source = template ?? await Deno.readFile(new URL('./templates/membership-2027.pdf', import.meta.url));
  const doc = await PDFDocument.load(source);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const sig = await signatureImage(doc, signature);
  const [p1, p2, p3] = doc.getPages();

  value(p1, font, 'X', 344, 350.3, 12, 10); // Squash Club only
  value(p1, font, details.fullNames, 182, 392.6, 350);
  value(p1, font, details.surname, 182, 418.5, 350);
  value(p1, font, details.cellphone, 182, 444.5, 350);
  value(p1, font, details.email, 182, 470.5, 350, 9);
  value(p1, font, details.gender, 182, 496.4, 100);
  value(p1, font, 'X', details.memberType === 'csir_employee' ? 268 : 448, 522.4, 12, 10);
  value(p1, font, details.medicalAidName, 263, 560.4, 88, 9);
  value(p1, font, details.medicalAidNumber, 440, 560.4, 88, 9);
  value(p1, font, details.nextOfKinName, 210, 599.9, 320);
  value(p1, font, details.nextOfKinSurname, 210, 624.2, 320);
  value(p1, font, details.nextOfKinRelationship, 210, 648.6, 320);
  value(p1, font, details.nextOfKinPhone, 210, 672.9, 320);
  value(p1, font, details.nextOfKinEmail, 210, 697.2, 320, 9);

  value(p2, font, `${details.fullNames} ${details.surname}`, 162, 670.5, 220, 9);
  p2.drawRectangle({ x: 418, y: p2.getHeight() - 684, width: 116, height: 16, color: rgb(1, 1, 1) });
  value(p2, font, dateValue(details.signatureDate), 420, 670.5, 110, 9);
  drawSignature(p2, sig, 122, 686, 210, 36);

  if (guardianSignature?.length) {
    const guardian = await signatureImage(doc, guardianSignature);
    drawSignature(p3, guardian, 215, 69, 260, 29);
    value(p3, font, details.guardianName, 215, 91, 250, 7);
  }
  return await doc.save();
}

export async function buildCsirAccessPdf(details: CsirFormDetails, signature: Uint8Array, template?: Uint8Array) {
  const source = template ?? await Deno.readFile(new URL('./templates/access-card.pdf', import.meta.url));
  const doc = await PDFDocument.load(source);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const sig = await signatureImage(doc, signature);
  const page = doc.getPage(0);

  value(page, font, details.fullNames, 254, 257.2, 275);
  value(page, font, details.surname, 254, 271.5, 275);
  clean(details.rsaIdNumber).slice(0, 13).split('').forEach((digit, i) => {
    value(page, font, digit, 254 + i * 21.6, 285.7, 18, 10);
  });
  value(page, font, details.passportNumber, 254, 300, 275);
  value(page, font, details.csirCardNumber, 254, 314.3, 275);
  value(page, font, details.csirDepartment, 254, 339, 275, 9);
  value(page, font, dateValue(details.startDate), 254, 381, 275, 9);
  drawSignature(page, sig, 254, 420, 140, 26);
  page.drawRectangle({ x: 438, y: page.getHeight() - 439, width: 98, height: 17, color: rgb(1, 1, 1) });
  value(page, font, dateValue(details.signatureDate), 440, 422.7, 94, 8);
  // CSIR's host, access requirements and authorised signature are already on
  // the official form and are intentionally not completed by SquashHub.
  return await doc.save();
}

export async function blankCsirPdf(kind: 'membership' | 'access') {
  return await Deno.readFile(new URL(kind === 'membership' ? './templates/membership-2027.pdf' : './templates/access-card.pdf', import.meta.url));
}
