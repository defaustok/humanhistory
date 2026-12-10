import {
  AirplaneTilt,
  Atom,
  Bank,
  Briefcase,
  Car,
  ChartLineUp,
  Cpu,
  CurrencyBtc,
  FilmSlate,
  ForkKnife,
  GameController,
  GlobeHemisphereWest,
  GraduationCap,
  Hash,
  Heartbeat,
  Leaf,
  Lightning,
  PaintBrush,
  Planet,
  RocketLaunch,
  Scales,
  ShieldWarning,
  SoccerBall,
  Sparkle,
  UsersThree,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import { accentFor } from "@/lib/topic-style";

const TOPIC_ICONS: Record<string, Icon> = {
  world: GlobeHemisphereWest,
  politics: Bank,
  conflicts: ShieldWarning,
  business: Briefcase,
  markets: ChartLineUp,
  startups: RocketLaunch,
  technology: Cpu,
  ai: Sparkle,
  science: Atom,
  space: Planet,
  health: Heartbeat,
  climate: Leaf,
  energy: Lightning,
  law: Scales,
  society: UsersThree,
  education: GraduationCap,
  culture: PaintBrush,
  entertainment: FilmSlate,
  gaming: GameController,
  sports: SoccerBall,
  cars: Car,
  travel: AirplaneTilt,
  food: ForkKnife,
  crypto: CurrencyBtc,
};

/** An interest's filled icon on a 20px square tinted with its accent (docs/DESIGN.md). Decorative. */
export function InterestIcon({ topicKey, label = "", size = 13 }: { topicKey: string | null | undefined; label?: string; size?: number }) {
  const IconComponent = (topicKey && TOPIC_ICONS[topicKey]) || Hash;
  return (
    <span className={`glyph glyph-${accentFor(topicKey, label)}`} aria-hidden="true">
      <IconComponent size={size} weight="fill" />
    </span>
  );
}
