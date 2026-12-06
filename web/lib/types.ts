/** A published day, exactly as served by the Go API (see docs/API.md). */
export type Day = {
  date: string;
  title: string;
  summary: string;
  essay: string;
  tags: string[];
  significance: number;
  quiet_day: boolean;
  published_at: string;
  prev: string | null;
  next: string | null;
};

export type IndexEntry = { date: string; title: string };
