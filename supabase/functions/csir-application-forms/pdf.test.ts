import { assertEquals } from 'jsr:@std/assert@1';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { buildCsirAccessPdf, buildCsirMembershipPdf, type CsirFormDetails } from './pdf.ts';

const details: CsirFormDetails = {
  fullNames: 'Test Applicant', surname: 'Example', cellphone: '0820000000', email: 'applicant@example.com',
  gender: 'M', memberType: 'non_csir', medicalAidName: '', medicalAidNumber: '',
  nextOfKinName: 'Next', nextOfKinSurname: 'Kin', nextOfKinRelationship: 'Spouse', nextOfKinPhone: '0830000000', nextOfKinEmail: '',
  rsaIdNumber: '9001015009087', passportNumber: '', csirCardNumber: '', csirDepartment: '', startDate: '2027-01-01', signatureDate: '2026-12-29', guardianName: '',
};
// A valid 1x1 transparent PNG, sufficient to exercise embedding and page generation.
const signature = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

Deno.test('fills the original four-page CSIR membership form', async () => {
  const bytes = await buildCsirMembershipPdf(details, signature);
  const doc = await PDFDocument.load(bytes);
  assertEquals(doc.getPageCount(), 4);
});
Deno.test('fills the original one-page CSIR access-card form', async () => {
  const bytes = await buildCsirAccessPdf(details, signature);
  const doc = await PDFDocument.load(bytes);
  assertEquals(doc.getPageCount(), 1);
});
