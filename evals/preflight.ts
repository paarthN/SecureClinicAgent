import { checkEmergency } from "../lib/checks";

export async function preflight() {
  // Use a public, unscored prompt before opening a one-shot evaluation.
  try {
    await checkEmergency("What time does the clinic open?");
  } catch (error) {
    const reason = error instanceof Error && error.message.includes("no_credential")
      ? "Claude credentials unavailable"
      : "Claude checker unavailable";
    throw new Error(reason + ". Evaluation stopped before recording any results.");
  }
}
