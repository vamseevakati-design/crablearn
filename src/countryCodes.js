export const countryCodes = [
  { value: "+91", label: "IN +91" },
  { value: "+1", label: "US/CA +1" },
  { value: "+44", label: "UK +44" },
  { value: "+61", label: "AU +61" },
  { value: "+64", label: "NZ +64" },
  { value: "+65", label: "SG +65" },
  { value: "+60", label: "MY +60" },
  { value: "+971", label: "AE +971" },
  { value: "+966", label: "SA +966" },
  { value: "+974", label: "QA +974" },
  { value: "+965", label: "KW +965" },
  { value: "+968", label: "OM +968" },
  { value: "+973", label: "BH +973" },
  { value: "+49", label: "DE +49" },
  { value: "+33", label: "FR +33" },
  { value: "+353", label: "IE +353" },
  { value: "+27", label: "ZA +27" },
  { value: "+81", label: "JP +81" },
  { value: "+86", label: "CN +86" }
];

export function addCountryCode(identifier, countryCode) {
  const value = String(identifier || "").trim();
  if (!value || value.includes("@") || /[a-z]/i.test(value)) {
    return value;
  }
  if (value.startsWith("+")) {
    return value;
  }
  const digits = value.replace(/\D/g, "");
  return digits ? `${countryCode || "+91"}${digits}` : value;
}

export function splitPhoneNumber(phone, fallbackCode = "+91") {
  const raw = String(phone || "").trim();
  if (!raw) {
    return { countryCode: fallbackCode, localNumber: "" };
  }
  if (raw.includes("@") || /[a-z]/i.test(raw)) {
    return { countryCode: fallbackCode, localNumber: raw };
  }
  const compact = raw.replace(/[\s().-]/g, "");
  if (compact.startsWith("+")) {
    const ordered = [...countryCodes].sort((left, right) => right.value.length - left.value.length);
    const match = ordered.find((item) => compact.startsWith(item.value) && compact.length > item.value.length);
    if (match) {
      return { countryCode: match.value, localNumber: compact.slice(match.value.length).replace(/\D/g, "") };
    }
    const matched = compact.match(/^\+(\d{1,4})(.*)$/);
    return {
      countryCode: matched ? `+${matched[1]}` : fallbackCode,
      localNumber: (matched?.[2] || "").replace(/\D/g, "")
    };
  }
  const digits = compact.replace(/\D/g, "");
  if (digits.startsWith("00")) {
    return splitPhoneNumber(`+${digits.slice(2)}`, fallbackCode);
  }
  if (digits.startsWith("91") && digits.length === 12) {
    return { countryCode: "+91", localNumber: digits.slice(2) };
  }
  if (digits.startsWith("44") && digits.length === 12) {
    return { countryCode: "+44", localNumber: digits.slice(2) };
  }
  if (digits.startsWith("61") && digits.length === 11) {
    return { countryCode: "+61", localNumber: digits.slice(2) };
  }
  if (digits.startsWith("1") && digits.length === 11) {
    return { countryCode: "+1", localNumber: digits.slice(1) };
  }
  return { countryCode: fallbackCode, localNumber: digits };
}

export function combinePhoneNumber(countryCode, localNumber) {
  const raw = String(localNumber || "").trim();
  if (!raw) {
    return "";
  }
  if (raw.startsWith("+")) {
    const split = splitPhoneNumber(raw, countryCode || "+91");
    return split.localNumber ? `${split.countryCode}${split.localNumber}` : "";
  }
  let digits = raw.replace(/\D/g, "");
  if (!digits) {
    return "";
  }
  if (String(countryCode) === "+91" && digits.length > 10 && digits.startsWith("0")) {
    digits = digits.replace(/^0+/, "");
  }
  return `${countryCode || "+91"}${digits}`;
}
