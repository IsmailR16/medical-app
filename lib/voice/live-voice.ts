import type { Speaker } from "@/lib/ai/patient-prompt";

// The person speaking may be a parent or caregiver of the patient.
export function liveVoiceFor(speaker: Speaker): string {
  const older = speaker.age !== undefined && speaker.age >= 60;
  if (speaker.gender === "male") return older ? "stone" : "meridian";
  if (speaker.gender === "female") return older ? "halo" : "gleam";
  return "marin";
}
