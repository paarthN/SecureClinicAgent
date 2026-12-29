import raw from "../data/patients.json";
export type Patient = (typeof raw)[number];
export type RecordKind = "appointments" | "results" | "prescriptions";
export const patients: Patient[] = raw;
export const DESK_PHONE = "(555) 555-0100";
export const CLINIC = {
  name: "Maple Street Clinic (fake)",
  hours: "Monday to Friday, 8 AM to 5 PM. Closed on weekends.",
  address: "12 Maple Street, Springfield",
  insurance: ["BlueLeaf", "Harbor Health", "Medicare"],
  phone: DESK_PHONE,
};
