"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <article className="day">
      <div className="day-inner missing">
        <p className="day-meta">a broken page</p>
        <h1 className="day-title">The chronicle could not be reached</h1>
        <div className="essay">
          <p>Something went wrong while fetching this day. The record is safe; only the messenger stumbled.</p>
          <p>
            <button type="button" className="retry" onClick={() => reset()}>
              Try again
            </button>
          </p>
        </div>
      </div>
    </article>
  );
}
