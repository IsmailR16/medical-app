export interface VoiceFragment {
  role: "user" | "assistant";
  text: string;
  start: number;
  end: number;
}

export interface VoiceTurn {
  id: string;
  role: VoiceFragment["role"];
  content: string;
  offsetMs: number;
}

// Live streams timestamped fragments independently for each speaker. A short
// acknowledgment by the other speaker should not split the student's sentence.
export function groupVoiceTurns(fragments: readonly VoiceFragment[], playedThrough: number): VoiceTurn[] {
  const turns: (VoiceTurn & { end: number })[] = [];
  const recent = new Map<VoiceFragment["role"], (typeof turns)[number]>();
  const ordered = [...fragments].sort((a, b) => a.start - b.start);
  for (const fragment of ordered) {
    if (fragment.role === "assistant" && fragment.end > playedThrough) continue;
    const previous = recent.get(fragment.role);
    if (previous && fragment.start - previous.end < 1200 && previous.content.length + fragment.text.length <= 2000) {
      previous.content += fragment.text;
      previous.end = Math.max(previous.end, fragment.end);
    } else {
      const turn = { id: fragment.role + "-" + fragment.start + "-" + turns.length, role: fragment.role,
        content: fragment.text, offsetMs: fragment.start, end: fragment.end };
      turns.push(turn);
      recent.set(fragment.role, turn);
    }
  }
  return turns.filter((turn) => turn.content.trim().length > 0);
}
