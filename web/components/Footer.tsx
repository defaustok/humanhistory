/** Colophon: the AI disclosure, the open-data credit that GDELT's and Wikipedia's terms require, and an optional donation link. */
export function Footer() {
  const donation = process.env.NEXT_PUBLIC_DONATION_URL;
  return (
    <footer className="colophon">
      <p>Written each night by an artificial intelligence, from the public record of the day.</p>
      <p>
        Built on open data from <a href="https://www.wikipedia.org/">Wikipedia</a> and the{" "}
        <a href="https://www.gdeltproject.org/">GDELT Project</a>.
      </p>
      {donation ? (
        <p>
          <a href={donation} target="_blank" rel="noopener noreferrer" data-umami-event="donate_click" className="donate">
            Support the chronicle
          </a>
        </p>
      ) : null}
    </footer>
  );
}
