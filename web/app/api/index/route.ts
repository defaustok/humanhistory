import { connection } from "next/server";

import { getIndex } from "@/lib/api";

/** Day index for the dial (published days, ascending). The dial fetches it only when the layout was prerendered without data. */
export async function GET() {
  await connection();
  const days = await getIndex();
  return Response.json(
    { days },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=600" } },
  );
}
