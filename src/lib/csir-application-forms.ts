export type CsirFormFields = {
  fullNames: string;
  surname: string;
  cellphone: string;
  email: string;
  gender: "M" | "F" | "";
  memberType: "csir_employee" | "non_csir";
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
  guardianName: string;
  applicantUnder18: boolean;
  hasIdNumber?: boolean;
  idNumberMasked?: string;
};

export const emptyCsirFormFields: CsirFormFields = {
  fullNames: "", surname: "", cellphone: "", email: "", gender: "", memberType: "non_csir",
  medicalAidName: "", medicalAidNumber: "", nextOfKinName: "", nextOfKinSurname: "",
  nextOfKinRelationship: "", nextOfKinPhone: "", nextOfKinEmail: "", rsaIdNumber: "",
  passportNumber: "", csirCardNumber: "", csirDepartment: "", startDate: "", guardianName: "",
  applicantUnder18: false,
};

export function csirFormProblem(f: CsirFormFields, requiresGuardian: boolean, ageKnown: boolean): string | null {
  if (!f.fullNames.trim() || !f.surname.trim()) return "Enter your full names and surname.";
  if (!f.cellphone.trim()) return "Enter your cellphone number.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return "Enter a valid email address.";
  if (!f.gender) return "Choose M or F for the CSIR form.";
  if (f.memberType === "csir_employee" && !f.csirDepartment.trim()) return "Enter your CSIR cluster, portfolio or department.";
  if (!f.rsaIdNumber.trim() && !f.hasIdNumber && !f.passportNumber.trim()) return "Enter your full 13-digit SA ID number or your passport number.";
  if (f.rsaIdNumber.trim() && !/^\d{13}$/.test(f.rsaIdNumber.trim())) return "The SA ID number must contain exactly 13 digits.";
  if (!f.nextOfKinName.trim() || !f.nextOfKinSurname.trim() || !f.nextOfKinRelationship.trim() || !f.nextOfKinPhone.trim()) {
    return "Complete the next-of-kin name, surname, relationship and contact number.";
  }
  if (f.nextOfKinEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.nextOfKinEmail.trim())) return "Enter a valid next-of-kin email address or leave it blank.";
  if (!f.startDate) return "Choose the date of contract commencement.";
  const guardian = requiresGuardian || (!ageKnown && f.applicantUnder18);
  if (guardian && !f.guardianName.trim()) return "Enter the parent or guardian's name for an applicant under 18.";
  return null;
}

export function csirBlankFormUrl(kind: "membership" | "access") {
  return `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/csir-application-forms?action=blank&kind=${kind}`;
}

/** SignaturePad also accepts uploaded JPG/WebP images; pdf-lib receives PNG. */
export async function csirSignaturePng(dataUrl: string): Promise<string> {
  if (dataUrl.startsWith("data:image/png")) return dataUrl;
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The signature image could not be read."));
    img.src = dataUrl;
  });
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("The signature image could not be prepared.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0);
  return canvas.toDataURL("image/png");
}
