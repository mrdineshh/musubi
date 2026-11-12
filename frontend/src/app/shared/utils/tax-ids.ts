/**
 * Checks for the Indian tax numbers on a company: the PAN (10 characters) and the GST number (15 characters). A GST number is a
 * state code, the holder's PAN, an entity number, the letter Z and a check character, so they can be checked against each other.
 * The same rules run on the server when the company is saved. They catch typing mistakes and numbers that cannot exist; they do
 * not ask the tax portal.
 */
const PAN_FORMAT = /^[A-Z]{5}\d{4}[A-Z]$/;
const GST_FORMAT = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Upper case with no spaces or dashes. */
export function normalizeTaxId(raw: string | null | undefined): string {
  return (raw ?? '').replace(/[\s-]/g, '').toUpperCase();
}

/** What is wrong with this PAN, or '' when it is fine or empty. */
export function panProblem(raw: string | null | undefined): string {
  const v = normalizeTaxId(raw);
  if (!v) return '';
  return PAN_FORMAT.test(v) ? '' : 'A PAN has 10 characters: five letters, four digits and a letter, for example ABCDE1234F.';
}

/** What is wrong with this GST number, or '' when it is fine or empty. */
export function gstProblem(raw: string | null | undefined): string {
  const v = normalizeTaxId(raw);
  if (!v) return '';
  if (!GST_FORMAT.test(v)) return 'A GST number has 15 characters, for example 27AAPFU0939F1ZV.';
  const state = Number(v.slice(0, 2));
  if (!((state >= 1 && state <= 38) || state === 97 || state === 99)) return 'The first two digits of the GST number are not a state code.';
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const n = CHARS.indexOf(v[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(n / 36) + (n % 36);
  }
  if (CHARS[(36 - (sum % 36)) % 36] !== v[14]) return 'The last character of this GST number does not match the rest of it, so it is probably mistyped.';
  return '';
}

/** The PAN inside a GST number has to be the company's PAN. */
export function taxMismatch(gstRaw: string | null | undefined, panRaw: string | null | undefined): string {
  const gst = normalizeTaxId(gstRaw);
  const pan = normalizeTaxId(panRaw);
  if (gst.length !== 15 || !pan) return '';
  return gst.slice(2, 12) === pan ? '' : `The PAN inside the GST number (${gst.slice(2, 12)}) is not the PAN entered (${pan}).`;
}
