type Umami = { track: (event: string, data?: Record<string, string | number>) => void };

/** Send a custom Umami event. Does nothing when analytics isn't configured or hasn't loaded yet. */
export function track(event: string, data?: Record<string, string | number>) {
  if (typeof window === "undefined") return;
  const umami = (window as unknown as { umami?: Umami }).umami;
  try {
    umami?.track(event, data);
  } catch {
    /* analytics must never break the page */
  }
}
