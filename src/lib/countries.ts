export interface CountryOption {
  code: string;
  name: string;
  flag: string;
  pinned?: boolean;
}

/**
 * Convert an ISO 3166-1 alpha-2 country code (e.g. "TO", "NZ") into its flag emoji.
 */
export function countryCodeToFlag(code: string | null | undefined): string {
  const clean = (code ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean)) return '';
  const A = 0x1f1e6;
  return String.fromCodePoint(
    A + (clean.charCodeAt(0) - 65),
    A + (clean.charCodeAt(1) - 65),
  );
}

const PINNED_CODES = [
  'TO', // Tonga
  'WS', // Samoa
  'NZ', // Aotearoa New Zealand
  'AU', // Australia
  'FJ', // Fiji
  'US', // United States
  'AS', // American Samoa
  'NU', // Niue
  'CK', // Cook Islands
  'PF', // French Polynesia
  'VU', // Vanuatu
  'SB', // Solomon Islands
  'PG', // Papua New Guinea
  'KI', // Kiribati
  'TV', // Tuvalu
] as const;

const RAW_COUNTRIES: ReadonlyArray<readonly [string, string]> = [
  // Pasifika & core community pinned first
  ['TO', 'Tonga'],
  ['WS', 'Samoa'],
  ['NZ', 'New Zealand'],
  ['AU', 'Australia'],
  ['FJ', 'Fiji'],
  ['US', 'United States'],
  ['AS', 'American Samoa'],
  ['NU', 'Niue'],
  ['CK', 'Cook Islands'],
  ['PF', 'French Polynesia'],
  ['VU', 'Vanuatu'],
  ['SB', 'Solomon Islands'],
  ['PG', 'Papua New Guinea'],
  ['KI', 'Kiribati'],
  ['TV', 'Tuvalu'],
  // Rest of the world (alphabetical)
  ['AF', 'Afghanistan'],
  ['AL', 'Albania'],
  ['DZ', 'Algeria'],
  ['AD', 'Andorra'],
  ['AO', 'Angola'],
  ['AG', 'Antigua & Barbuda'],
  ['AR', 'Argentina'],
  ['AM', 'Armenia'],
  ['AT', 'Austria'],
  ['AZ', 'Azerbaijan'],
  ['BS', 'Bahamas'],
  ['BH', 'Bahrain'],
  ['BD', 'Bangladesh'],
  ['BB', 'Barbados'],
  ['BY', 'Belarus'],
  ['BE', 'Belgium'],
  ['BZ', 'Belize'],
  ['BJ', 'Benin'],
  ['BT', 'Bhutan'],
  ['BO', 'Bolivia'],
  ['BA', 'Bosnia & Herzegovina'],
  ['BW', 'Botswana'],
  ['BR', 'Brazil'],
  ['BN', 'Brunei'],
  ['BG', 'Bulgaria'],
  ['BF', 'Burkina Faso'],
  ['BI', 'Burundi'],
  ['KH', 'Cambodia'],
  ['CM', 'Cameroon'],
  ['CA', 'Canada'],
  ['CV', 'Cape Verde'],
  ['CF', 'Central African Republic'],
  ['TD', 'Chad'],
  ['CL', 'Chile'],
  ['CN', 'China'],
  ['CO', 'Colombia'],
  ['KM', 'Comoros'],
  ['CG', 'Congo'],
  ['CR', 'Costa Rica'],
  ['HR', 'Croatia'],
  ['CU', 'Cuba'],
  ['CY', 'Cyprus'],
  ['CZ', 'Czechia'],
  ['DK', 'Denmark'],
  ['DJ', 'Djibouti'],
  ['DM', 'Dominica'],
  ['DO', 'Dominican Republic'],
  ['EC', 'Ecuador'],
  ['EG', 'Egypt'],
  ['SV', 'El Salvador'],
  ['GQ', 'Equatorial Guinea'],
  ['ER', 'Eritrea'],
  ['EE', 'Estonia'],
  ['SZ', 'Eswatini'],
  ['ET', 'Ethiopia'],
  ['FI', 'Finland'],
  ['FR', 'France'],
  ['GA', 'Gabon'],
  ['GM', 'Gambia'],
  ['GE', 'Georgia'],
  ['DE', 'Germany'],
  ['GH', 'Ghana'],
  ['GR', 'Greece'],
  ['GD', 'Grenada'],
  ['GU', 'Guam'],
  ['GT', 'Guatemala'],
  ['GN', 'Guinea'],
  ['GW', 'Guinea-Bissau'],
  ['GY', 'Guyana'],
  ['HT', 'Haiti'],
  ['HN', 'Honduras'],
  ['HK', 'Hong Kong'],
  ['HU', 'Hungary'],
  ['IS', 'Iceland'],
  ['IN', 'India'],
  ['ID', 'Indonesia'],
  ['IR', 'Iran'],
  ['IQ', 'Iraq'],
  ['IE', 'Ireland'],
  ['IL', 'Israel'],
  ['IT', 'Italy'],
  ['JM', 'Jamaica'],
  ['JP', 'Japan'],
  ['JO', 'Jordan'],
  ['KZ', 'Kazakhstan'],
  ['KE', 'Kenya'],
  ['KW', 'Kuwait'],
  ['KG', 'Kyrgyzstan'],
  ['LA', 'Laos'],
  ['LV', 'Latvia'],
  ['LB', 'Lebanon'],
  ['LS', 'Lesotho'],
  ['LR', 'Liberia'],
  ['LY', 'Libya'],
  ['LI', 'Liechtenstein'],
  ['LT', 'Lithuania'],
  ['LU', 'Luxembourg'],
  ['MO', 'Macau'],
  ['MG', 'Madagascar'],
  ['MW', 'Malawi'],
  ['MY', 'Malaysia'],
  ['MV', 'Maldives'],
  ['ML', 'Mali'],
  ['MT', 'Malta'],
  ['MH', 'Marshall Islands'],
  ['MR', 'Mauritania'],
  ['MU', 'Mauritius'],
  ['MX', 'Mexico'],
  ['FM', 'Micronesia'],
  ['MD', 'Moldova'],
  ['MC', 'Monaco'],
  ['MN', 'Mongolia'],
  ['ME', 'Montenegro'],
  ['MA', 'Morocco'],
  ['MZ', 'Mozambique'],
  ['MM', 'Myanmar'],
  ['NA', 'Namibia'],
  ['NR', 'Nauru'],
  ['NP', 'Nepal'],
  ['NL', 'Netherlands'],
  ['NC', 'New Caledonia'],
  ['NI', 'Nicaragua'],
  ['NE', 'Niger'],
  ['NG', 'Nigeria'],
  ['MK', 'North Macedonia'],
  ['NO', 'Norway'],
  ['OM', 'Oman'],
  ['PK', 'Pakistan'],
  ['PW', 'Palau'],
  ['PA', 'Panama'],
  ['PY', 'Paraguay'],
  ['PE', 'Peru'],
  ['PH', 'Philippines'],
  ['PL', 'Poland'],
  ['PT', 'Portugal'],
  ['PR', 'Puerto Rico'],
  ['QA', 'Qatar'],
  ['RO', 'Romania'],
  ['RU', 'Russia'],
  ['RW', 'Rwanda'],
  ['KN', 'Saint Kitts & Nevis'],
  ['LC', 'Saint Lucia'],
  ['VC', 'Saint Vincent & the Grenadines'],
  ['SM', 'San Marino'],
  ['SA', 'Saudi Arabia'],
  ['SN', 'Senegal'],
  ['RS', 'Serbia'],
  ['SC', 'Seychelles'],
  ['SL', 'Sierra Leone'],
  ['SG', 'Singapore'],
  ['SK', 'Slovakia'],
  ['SI', 'Slovenia'],
  ['SO', 'Somalia'],
  ['ZA', 'South Africa'],
  ['KR', 'South Korea'],
  ['SS', 'South Sudan'],
  ['ES', 'Spain'],
  ['LK', 'Sri Lanka'],
  ['SD', 'Sudan'],
  ['SR', 'Suriname'],
  ['SE', 'Sweden'],
  ['CH', 'Switzerland'],
  ['SY', 'Syria'],
  ['TW', 'Taiwan'],
  ['TJ', 'Tajikistan'],
  ['TZ', 'Tanzania'],
  ['TH', 'Thailand'],
  ['TL', 'Timor-Leste'],
  ['TG', 'Togo'],
  ['TK', 'Tokelau'],
  ['TT', 'Trinidad & Tobago'],
  ['TN', 'Tunisia'],
  ['TR', 'Turkey'],
  ['TM', 'Turkmenistan'],
  ['UG', 'Uganda'],
  ['UA', 'Ukraine'],
  ['AE', 'United Arab Emirates'],
  ['GB', 'United Kingdom'],
  ['UY', 'Uruguay'],
  ['UZ', 'Uzbekistan'],
  ['VE', 'Venezuela'],
  ['VN', 'Vietnam'],
  ['WF', 'Wallis & Futuna'],
  ['YE', 'Yemen'],
  ['ZM', 'Zambia'],
  ['ZW', 'Zimbabwe'],
];

const PINNED_SET = new Set<string>(PINNED_CODES);

export const COUNTRY_OPTIONS: CountryOption[] = RAW_COUNTRIES.map(([code, name]) => ({
  code,
  name,
  flag: countryCodeToFlag(code),
  pinned: PINNED_SET.has(code),
}));

const COUNTRY_BY_CODE = new Map<string, CountryOption>(
  COUNTRY_OPTIONS.map((c) => [c.code, c]),
);

export function normalizeCountryCode(raw: string | null | undefined): string | null {
  const clean = (raw ?? '').trim().toUpperCase();
  if (!clean || !/^[A-Z]{2}$/.test(clean)) return null;
  return COUNTRY_BY_CODE.has(clean) ? clean : null;
}

export function getCountryByCode(code: string | null | undefined): CountryOption | null {
  const normalized = normalizeCountryCode(code);
  return normalized ? COUNTRY_BY_CODE.get(normalized) ?? null : null;
}

export function searchCountries(query: string): CountryOption[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return COUNTRY_OPTIONS;
  return COUNTRY_OPTIONS.filter(
    (c) =>
      c.name.toLowerCase().includes(clean) ||
      c.code.toLowerCase().includes(clean),
  );
}
