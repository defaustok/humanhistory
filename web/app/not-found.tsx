import { DayView } from "@/components/DayView";

export const metadata = { title: "An unwritten day", robots: { index: false } };

export default function NotFound() {
  return <DayView day={null} />;
}
