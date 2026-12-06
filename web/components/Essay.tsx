import { Fragment } from "react";

import { parseEssay } from "@/lib/markdown";

/** Renders an essay's limited markdown (paragraphs, *italic*, **bold**) as React elements. No HTML is injected. */
export function Essay({ text }: { text: string }) {
  const paragraphs = parseEssay(text);
  return (
    <div className="essay" data-anim>
      {paragraphs.map((runs, i) => (
        <p key={i}>
          {runs.map((r, j) =>
            r.strong ? (
              <strong key={j}>{r.text}</strong>
            ) : r.em ? (
              <em key={j}>{r.text}</em>
            ) : (
              <Fragment key={j}>{r.text}</Fragment>
            ),
          )}
        </p>
      ))}
    </div>
  );
}
