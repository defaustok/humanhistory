import { Fragment } from "react";

import { parseEssay } from "@/lib/markdown";

import { Nib } from "./Nib";

/**
 * Renders an essay's limited markdown (paragraphs, *italic*, **bold**) as React
 * elements. No HTML is injected. The first paragraph opens with a drop cap and
 * the last one closes with the nib, the way a magazine piece ends on its mark.
 */
export function Essay({ text, endMark = false }: { text: string; endMark?: boolean }) {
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
          {endMark && i === paragraphs.length - 1 ? (
            <>
              {" "}
              <Nib className="end-mark" />
            </>
          ) : null}
        </p>
      ))}
    </div>
  );
}
