/**
 * A minimal, safe essay parser. It produces paragraphs of inline runs and
 * supports only *italic*, _italic_ and **bold**. HTML is never interpreted.
 */

export type Inline = { text: string; em?: boolean; strong?: boolean };
export type Paragraph = Inline[];

const INLINE_RE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;

export function parseEssay(md: string): Paragraph[] {
  return md
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((block) => block.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .map(parseInline);
}

function parseInline(text: string): Paragraph {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ text: text.slice(last, i) });
    const tok = m[0];
    if (tok.startsWith("**")) out.push({ text: tok.slice(2, -2), strong: true });
    else out.push({ text: tok.slice(1, -1), em: true });
    last = i + tok.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export function wordCount(md: string): number {
  return md.split(/\s+/).filter(Boolean).length;
}
