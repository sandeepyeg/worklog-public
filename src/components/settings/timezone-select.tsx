"use client";

import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

// Canadian IANA zones, including regions with distinct daylight-saving rules.
const CANADIAN_ZONES = [
  ["America/Edmonton", "Edmonton / Calgary (Alberta)"],
  ["America/Vancouver", "Vancouver (British Columbia)"],
  ["America/Toronto", "Toronto / Ottawa / Montréal (Eastern)"],
  ["America/Winnipeg", "Winnipeg (Manitoba)"],
  ["America/Regina", "Regina / Saskatoon (Saskatchewan)"],
  ["America/Halifax", "Halifax (Nova Scotia) / Charlottetown (PEI)"],
  ["America/Moncton", "Moncton (New Brunswick)"],
  ["America/St_Johns", "St. John’s (Newfoundland)"],
  ["America/Whitehorse", "Whitehorse (Yukon)"],
  ["America/Inuvik", "Inuvik / Yellowknife (Northwest Territories)"],
  ["America/Iqaluit", "Iqaluit (Nunavut)"],
  ["America/Rankin_Inlet", "Rankin Inlet (Nunavut)"],
  ["America/Cambridge_Bay", "Cambridge Bay (Nunavut)"],
  ["America/Resolute", "Resolute (Nunavut)"],
  ["America/Goose_Bay", "Goose Bay (Labrador)"],
  ["America/Glace_Bay", "Glace Bay (Nova Scotia)"],
  ["America/Blanc-Sablon", "Blanc-Sablon (Québec)"],
  ["America/Atikokan", "Atikokan (Ontario)"],
  ["America/Swift_Current", "Swift Current (Saskatchewan)"],
  ["America/Creston", "Creston (British Columbia)"],
  ["America/Dawson_Creek", "Dawson Creek (British Columbia)"],
  ["America/Fort_Nelson", "Fort Nelson (British Columbia)"],
  ["America/Dawson", "Dawson (Yukon)"],
] as const;

export function TimezoneSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (zone: string) => void;
}) {
  const hasSelection = CANADIAN_ZONES.some(([zone]) => zone === value);
  return (
    <NativeSelect
      id={id}
      aria-label="Time zone"
      className="w-full"
      value={hasSelection ? value : ""}
      onChange={(event) => onChange(event.target.value)}
    >
      {!hasSelection ? (
        <NativeSelectOption value="" disabled>
          Select a Canadian time zone
        </NativeSelectOption>
      ) : null}
      {CANADIAN_ZONES.map(([zone, label]) => (
        <NativeSelectOption key={zone} value={zone}>
          {label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
