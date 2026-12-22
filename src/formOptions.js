import { getCountries, getCountryCallingCode } from "libphonenumber-js";
import { EDUCATOR_QUALIFICATION_OPTIONS, EDUCATOR_SPECIALIZATION_OPTIONS, SUBJECT_OPTIONS } from "./educatorOptions";

const PRIORITY_COUNTRIES = ["IN", "US", "GB", "CA", "AU", "AE", "SG", "NZ", "SA", "QA", "KW", "OM", "BH", "DE", "FR", "IE", "ZA", "JP", "CN", "MY"];

let regionNames = null;
try {
  regionNames = typeof Intl !== "undefined" && Intl.DisplayNames ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
} catch (error) {
  regionNames = null;
}

export function flagForCountry(iso) {
  const code = String(iso || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) {
    return "🌐";
  }
  return String.fromCodePoint(...[...code].map((letter) => 0x1f1a5 + letter.charCodeAt(0)));
}

function nameForCountry(iso) {
  try {
    return regionNames?.of(iso) || iso;
  } catch (error) {
    return iso;
  }
}

const priorityIndex = new Map(PRIORITY_COUNTRIES.map((code, index) => [code, index]));

export const PHONE_COUNTRIES = getCountries()
  .map((iso) => ({
    value: iso,
    iso,
    dial: `+${getCountryCallingCode(iso)}`,
    name: nameForCountry(iso),
    flag: flagForCountry(iso),
    search: `${nameForCountry(iso)} ${iso} +${getCountryCallingCode(iso)}`.toLowerCase()
  }))
  .sort((left, right) => {
    const leftPriority = priorityIndex.has(left.iso) ? priorityIndex.get(left.iso) : 999;
    const rightPriority = priorityIndex.has(right.iso) ? priorityIndex.get(right.iso) : 999;
    if (leftPriority !== rightPriority) {
      return leftPriority - rightPriority;
    }
    return left.name.localeCompare(right.name);
  })
  .map((country) => ({
    ...country,
    label: `${country.flag} ${country.iso} ${country.dial}`
  }));

export const PHONE_COUNTRY_BY_ISO = new Map(PHONE_COUNTRIES.map((country) => [country.iso, country]));

export const ADDRESS_COUNTRY_OPTIONS = PHONE_COUNTRIES.map((country) => ({
  value: country.iso,
  label: `${country.name} (${country.iso})`,
  flagIso: country.iso,
  search: country.search
}));

export const STATE_OPTIONS_BY_COUNTRY = {
  IN: [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
    "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
    "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
    "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"
  ],
  US: [
    "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "District of Columbia",
    "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine",
    "Maryland", "Massachusetts", "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada",
    "New Hampshire", "New Jersey", "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon",
    "Pennsylvania", "Rhode Island", "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia",
    "Washington", "West Virginia", "Wisconsin", "Wyoming"
  ],
  CA: ["Alberta", "British Columbia", "Manitoba", "New Brunswick", "Newfoundland and Labrador", "Northwest Territories", "Nova Scotia", "Nunavut", "Ontario", "Prince Edward Island", "Quebec", "Saskatchewan", "Yukon"],
  AU: ["Australian Capital Territory", "New South Wales", "Northern Territory", "Queensland", "South Australia", "Tasmania", "Victoria", "Western Australia"],
  GB: ["England", "Northern Ireland", "Scotland", "Wales"],
  AE: ["Abu Dhabi", "Ajman", "Dubai", "Fujairah", "Ras Al Khaimah", "Sharjah", "Umm Al Quwain"],
  SA: ["Al Bahah", "Al Jawf", "Al Madinah", "Al Qassim", "Asir", "Eastern Province", "Ha'il", "Jazan", "Makkah", "Najran", "Northern Borders", "Riyadh", "Tabuk"],
  QA: ["Al Daayen", "Al Khor", "Al Rayyan", "Al Shahaniya", "Al Wakrah", "Doha", "Umm Salal"],
  KW: ["Al Ahmadi", "Al Farwaniyah", "Al Jahra", "Capital", "Hawalli", "Mubarak Al-Kabeer"],
  OM: ["Ad Dakhiliyah", "Ad Dhahirah", "Al Batinah North", "Al Batinah South", "Al Buraimi", "Al Wusta", "Ash Sharqiyah North", "Ash Sharqiyah South", "Dhofar", "Muscat"],
  BH: ["Capital", "Central", "Muharraq", "Northern", "Southern"],
  NZ: ["Auckland", "Bay of Plenty", "Canterbury", "Gisborne", "Hawke's Bay", "Manawatu-Whanganui", "Marlborough", "Nelson", "Northland", "Otago", "Southland", "Taranaki", "Tasman", "Waikato", "Wellington", "West Coast"]
};

export const CITY_OPTIONS_BY_STATE = {
  "IN:Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem", "Tirunelveli", "Erode", "Vellore", "Thoothukudi", "Thanjavur", "Hosur", "Nagercoil"],
  "IN:Karnataka": ["Bengaluru", "Mysuru", "Mangaluru", "Hubballi", "Belagavi", "Shivamogga", "Davanagere", "Ballari"],
  "IN:Maharashtra": ["Mumbai", "Pune", "Nagpur", "Nashik", "Thane", "Chhatrapati Sambhajinagar", "Solapur", "Kolhapur"],
  "IN:Delhi": ["New Delhi", "Delhi", "Dwarka", "Rohini", "Saket"],
  "IN:Telangana": ["Hyderabad", "Warangal", "Nizamabad", "Karimnagar", "Khammam"],
  "IN:Kerala": ["Thiruvananthapuram", "Kochi", "Kozhikode", "Thrissur", "Kollam", "Kannur"],
  "IN:West Bengal": ["Kolkata", "Howrah", "Durgapur", "Siliguri", "Asansol"],
  "IN:Gujarat": ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Gandhinagar"],
  "IN:Rajasthan": ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Ajmer"],
  "IN:Uttar Pradesh": ["Lucknow", "Noida", "Ghaziabad", "Kanpur", "Agra", "Varanasi", "Prayagraj"],
  "IN:Madhya Pradesh": ["Bhopal", "Indore", "Gwalior", "Jabalpur"],
  "IN:Punjab": ["Ludhiana", "Amritsar", "Jalandhar", "Patiala", "Mohali"],
  "IN:Haryana": ["Gurugram", "Faridabad", "Panipat", "Ambala", "Karnal"],
  "IN:Andhra Pradesh": ["Visakhapatnam", "Vijayawada", "Guntur", "Tirupati", "Nellore"],
  "IN:Odisha": ["Bhubaneswar", "Cuttack", "Rourkela", "Puri"],
  "IN:Bihar": ["Patna", "Gaya", "Bhagalpur", "Muzaffarpur"],
  "IN:Assam": ["Guwahati", "Dibrugarh", "Silchar", "Jorhat"]
};

export const CITY_OPTIONS_BY_COUNTRY = {
  IN: ["Chennai", "Coimbatore", "Madurai", "Bengaluru", "Hyderabad", "Mumbai", "Pune", "New Delhi", "Kolkata", "Ahmedabad"],
  US: ["New York", "Los Angeles", "Chicago", "Houston", "Phoenix", "San Francisco", "Seattle", "Boston", "Austin", "Dallas"],
  GB: ["London", "Manchester", "Birmingham", "Leeds", "Glasgow", "Liverpool", "Bristol", "Edinburgh"],
  CA: ["Toronto", "Vancouver", "Montreal", "Calgary", "Ottawa", "Edmonton"],
  AU: ["Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide", "Canberra"],
  AE: ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Ras Al Khaimah"],
  SG: ["Singapore"],
  NZ: ["Auckland", "Wellington", "Christchurch", "Hamilton", "Dunedin"],
  SA: ["Riyadh", "Jeddah", "Dammam", "Makkah", "Madinah"]
};

export const GRADE_OPTIONS = [
  "LKG", "UKG", "Class 1", "Class 2", "Class 3", "Class 4", "Class 5", "Class 6",
  "Class 7", "Class 8", "Class 9", "Class 10", "Class 11", "Class 12",
  "College / Undergraduate", "Postgraduate", "Other"
].map((grade) => ({ value: grade, label: grade }));

export const GENDER_OPTIONS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" }
];

export const QUALIFICATION_OPTIONS = EDUCATOR_QUALIFICATION_OPTIONS.map((value) => ({ value, label: value }));
export const SPECIALIZATION_OPTIONS = EDUCATOR_SPECIALIZATION_OPTIONS.map((value) => ({ value, label: value }));
export const SUBJECT_OPTION_VALUES = SUBJECT_OPTIONS;

export function stateOptionsFor(country) {
  return (STATE_OPTIONS_BY_COUNTRY[String(country || "").toUpperCase()] || []).map((value) => ({ value, label: value }));
}

export function cityOptionsFor(country, state) {
  const iso = String(country || "").toUpperCase();
  const stateKey = `${iso}:${String(state || "").trim()}`;
  const fromState = CITY_OPTIONS_BY_STATE[stateKey];
  if (fromState?.length) {
    return fromState.map((value) => ({ value, label: value }));
  }
  return (CITY_OPTIONS_BY_COUNTRY[iso] || []).map((value) => ({ value, label: value }));
}
