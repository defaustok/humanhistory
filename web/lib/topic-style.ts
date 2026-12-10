/** The four accents from docs/DESIGN.md. They tint icon squares and dots, never text. */
export type Accent = "pink" | "orange" | "green" | "red";

export const TOPIC_ACCENTS: Record<string, Accent> = {
  world: "green",
  politics: "orange",
  conflicts: "red",
  business: "orange",
  markets: "green",
  startups: "pink",
  technology: "orange",
  ai: "pink",
  science: "green",
  space: "pink",
  health: "red",
  climate: "green",
  energy: "orange",
  law: "orange",
  society: "pink",
  education: "green",
  culture: "pink",
  entertainment: "red",
  gaming: "pink",
  sports: "green",
  cars: "red",
  travel: "orange",
  food: "orange",
  crypto: "orange",
};

const CUSTOM_ACCENTS: Accent[] = ["pink", "orange", "green", "red"];

/** A stable accent for a custom interest, from its label. */
export function accentForLabel(label: string): Accent {
  let hash = 0;
  for (const char of label.toLowerCase()) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return CUSTOM_ACCENTS[hash % CUSTOM_ACCENTS.length]!;
}

export function accentFor(topicKey: string | null | undefined, label = ""): Accent {
  return (topicKey && TOPIC_ACCENTS[topicKey]) || accentForLabel(label);
}
