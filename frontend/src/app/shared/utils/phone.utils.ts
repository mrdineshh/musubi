/**
 * Centralized International Phone Number Formatting & Validation Utilities for Econz CRM
 */

export interface CountryCallingCode {
  name: string;
  iso2: string;
  dialCode: string;
  flag: string;
  sampleLength: number; // typical national number digit length
}

export const COMMON_COUNTRIES: CountryCallingCode[] = [
  { name: 'India', iso2: 'IN', dialCode: '+91', flag: '🇮🇳', sampleLength: 10 },
  { name: 'United States', iso2: 'US', dialCode: '+1', flag: '🇺🇸', sampleLength: 10 },
  { name: 'United Kingdom', iso2: 'GB', dialCode: '+44', flag: '🇬🇧', sampleLength: 10 },
  { name: 'United Arab Emirates', iso2: 'AE', dialCode: '+971', flag: '🇦🇪', sampleLength: 9 },
  { name: 'Singapore', iso2: 'SG', dialCode: '+65', flag: '🇸🇬', sampleLength: 8 },
  { name: 'Australia', iso2: 'AU', dialCode: '+61', flag: '🇦🇺', sampleLength: 9 },
  { name: 'Canada', iso2: 'CA', dialCode: '+1', flag: '🇨🇦', sampleLength: 10 },
  { name: 'Germany', iso2: 'DE', dialCode: '+49', flag: '🇩🇪', sampleLength: 10 },
  { name: 'France', iso2: 'FR', dialCode: '+33', flag: '🇫🇷', sampleLength: 9 },
  { name: 'Saudi Arabia', iso2: 'SA', dialCode: '+966', flag: '🇸🇦', sampleLength: 9 },
  { name: 'Qatar', iso2: 'QA', dialCode: '+974', flag: '🇶🇦', sampleLength: 8 },
  { name: 'Japan', iso2: 'JP', dialCode: '+81', flag: '🇯🇵', sampleLength: 10 },
  { name: 'Malaysia', iso2: 'MY', dialCode: '+60', flag: '🇲🇾', sampleLength: 9 },
  { name: 'New Zealand', iso2: 'NZ', dialCode: '+64', flag: '🇳🇿', sampleLength: 9 },
  { name: 'South Africa', iso2: 'ZA', dialCode: '+27', flag: '🇿🇦', sampleLength: 9 },
  { name: 'Brazil', iso2: 'BR', dialCode: '+55', flag: '🇧🇷', sampleLength: 11 },
  { name: 'Mexico', iso2: 'MX', dialCode: '+52', flag: '🇲🇽', sampleLength: 10 },
  { name: 'Netherlands', iso2: 'NL', dialCode: '+31', flag: '🇳🇱', sampleLength: 9 },
  { name: 'Spain', iso2: 'ES', dialCode: '+34', flag: '🇪🇸', sampleLength: 9 },
  { name: 'Italy', iso2: 'IT', dialCode: '+39', flag: '🇮🇹', sampleLength: 10 },
  { name: 'Switzerland', iso2: 'CH', dialCode: '+41', flag: '🇨🇭', sampleLength: 9 },
  { name: 'Sweden', iso2: 'SE', dialCode: '+46', flag: '🇸🇪', sampleLength: 9 },
  { name: 'Hong Kong', iso2: 'HK', dialCode: '+852', flag: '🇭🇰', sampleLength: 8 },
  { name: 'Ireland', iso2: 'IE', dialCode: '+353', flag: '🇮🇪', sampleLength: 9 },
];

/**
 * Parses any phone string into dial code and national number.
 */
export function parsePhoneNumber(rawInput?: string | null, defaultDialCode = '+91'): {
  dialCode: string;
  nationalNumber: string;
  e164: string;
  formatted: string;
  isValid: boolean;
} {
  if (!rawInput || !rawInput.trim()) {
    return { dialCode: defaultDialCode, nationalNumber: '', e164: '', formatted: '', isValid: true };
  }

  let s = rawInput.trim();
  // Handle leading 00 as +
  if (s.startsWith('00')) {
    s = '+' + s.slice(2);
  }

  // Sort countries by dial code length descending so +971 matches before +97 etc.
  const sortedCountries = [...COMMON_COUNTRIES].sort((a, b) => b.dialCode.length - a.dialCode.length);

  let matchedCountry = sortedCountries.find(c => s.startsWith(c.dialCode));
  let dialCode = defaultDialCode;
  let nationalNumber = '';

  if (matchedCountry) {
    dialCode = matchedCountry.dialCode;
    nationalNumber = s.slice(matchedCountry.dialCode.length).replace(/[^\d]/g, '');
  } else if (s.startsWith('+')) {
    // Custom unknown dial code
    const digitsOnly = s.slice(1).replace(/[^\d]/g, '');
    // Try to take first 1 to 3 digits as dial code
    if (digitsOnly.length > 10) {
      const codeLen = digitsOnly.length - 10;
      dialCode = '+' + digitsOnly.slice(0, codeLen);
      nationalNumber = digitsOnly.slice(codeLen);
    } else {
      dialCode = defaultDialCode;
      nationalNumber = digitsOnly;
    }
  } else {
    // No + sign, assume default dial code (e.g. +91)
    dialCode = defaultDialCode;
    nationalNumber = s.replace(/[^\d]/g, '');
  }

  const e164 = nationalNumber ? `${dialCode}${nationalNumber}` : '';
  // Not formatPhoneDisplay(e164): that parses again, and the two called each other forever (page crash).
  const formatted = nationalNumber ? `${dialCode} ${groupNationalNumber(dialCode, nationalNumber)}` : '';
  const isValid = nationalNumber.length >= 7 && nationalNumber.length <= 15;

  return { dialCode, nationalNumber, e164, formatted, isValid };
}

/**
 * Formats a phone number for user-friendly display: e.g. "+91 90227 28543".
 */
export function formatPhoneDisplay(rawPhone?: string | null): string {
  if (!rawPhone || !rawPhone.trim()) return '—';
  const clean = rawPhone.trim();

  // If already contains spaced format or international format
  const parsed = parsePhoneNumber(clean);
  if (!parsed.nationalNumber) return clean;

  return `${parsed.dialCode} ${groupNationalNumber(parsed.dialCode, parsed.nationalNumber)}`;
}

/** Spaces a national number into readable groups, e.g. "90227 28543" for India or "555 123 4567". */
function groupNationalNumber(dialCode: string, nat: string): string {
  if (nat.length === 10) {
    return dialCode === '+91'
      ? `${nat.slice(0, 5)} ${nat.slice(5)}`
      : `${nat.slice(0, 3)} ${nat.slice(3, 6)} ${nat.slice(6)}`;
  }
  if (nat.length === 9) return `${nat.slice(0, 3)} ${nat.slice(3, 6)} ${nat.slice(6)}`;
  if (nat.length === 8) return `${nat.slice(0, 4)} ${nat.slice(4)}`;
  if (nat.length === 11) return `${nat.slice(0, 3)} ${nat.slice(3, 7)} ${nat.slice(7)}`;
  return nat;
}
