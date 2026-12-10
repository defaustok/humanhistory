"use client";

import { CaretUp, Clock } from "@phosphor-icons/react/dist/ssr";

import { useI18n } from "@/components/I18nProvider";
import type { Explainer as ExplainerData, FeedItem } from "@/lib/api-types";
import { paragraphs } from "@/lib/format";
import { useDeep } from "@/lib/feed/useDeep";

import { Favicon } from "./Favicon";
import { NextRows } from "./NextRows";

/** An explainer rarely changes within a session: reopening a card reuses it. */
const EXPLAINER_MAX_AGE_MS = 30 * 60_000;

type Props = {
  item: FeedItem;
  /** The disclosure region's id (the card's toggles point at it). */
  id: string;
  /** Section labels sit one level below the card headline. */
  headingLevel: 3 | 4;
  onSourceClick: (url: string) => void;
  onClose: () => void;
  /** A static explainer (the landing preview): nothing is fetched and sources aren't links. */
  data?: ExplainerData;
};

/** The full explanation, expanded inline in the card: GET /v1/feed/{id}/explainer, polled while it is written. */
export function Explainer({ data, ...props }: Props) {
  return (
    <div id={props.id} className="explainer">
      {data ? <ExplainerView explainer={data} sample {...props} /> : <ExplainerLoader {...props} />}
    </div>
  );
}

function ExplainerLoader(props: Omit<Props, "data">) {
  const { t } = useI18n();
  const { state, retry } = useDeep<ExplainerData>(`feed/${props.item.id}/explainer`, EXPLAINER_MAX_AGE_MS);

  // One polite announcement per state, so a screen reader hears "preparing" and then "ready".
  const announce =
    state.status === "preparing"
      ? t("explainer.preparing")
      : state.status === "deferred"
        ? t("explainer.deferred")
        : state.status === "ready"
          ? t("explainer.ready")
          : "";

  return (
    <>
      <p className="sr-only" role="status">
        {announce}
      </p>
      {state.status === "ready" ? (
        <ExplainerView explainer={state.data} {...props} />
      ) : state.status === "loading" ? (
        <div className="ex-skeleton" aria-hidden="true">
          <span className="sk" style={{ width: "28%" }} />
          <span className="sk" style={{ width: "96%" }} />
          <span className="sk" style={{ width: "88%" }} />
          <span className="sk" style={{ width: "64%" }} />
        </div>
      ) : state.status === "preparing" ? (
        <div className="ex-state" aria-hidden="true">
          <span className="ex-progress">
            <span />
          </span>
          <p className="ex-state-title">{t("explainer.preparing")}</p>
          <p className="ex-state-hint">{t("explainer.preparingHint")}</p>
        </div>
      ) : state.status === "deferred" ? (
        <div className="ex-state" aria-hidden="true">
          <p className="ex-state-title">
            <Clock size={14} weight="fill" className="ex-state-icon" />
            {t("explainer.deferred")}
          </p>
          <p className="ex-state-hint">{t("explainer.deferredHint")}</p>
        </div>
      ) : (
        <div className="ex-state" role="alert">
          <p className="ex-state-title">
            <span className="dot dot-red" aria-hidden="true" />
            {state.status === "error" && state.code === "timeout" ? t("explainer.slow") : t("explainer.error")}
          </p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
            {t("common.retry")}
          </button>
        </div>
      )}
    </>
  );
}

function Section({ label, level, children, className }: { label: string; level: 3 | 4; children: React.ReactNode; className?: string }) {
  const Heading = level === 4 ? "h4" : "h3";
  return (
    <section className={className ? `ex-section ${className}` : "ex-section"}>
      <Heading className="ex-label mono">{label}</Heading>
      {children}
    </section>
  );
}

function Prose({ text }: { text: string }) {
  return (
    <>
      {paragraphs(text).map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </>
  );
}

function ExplainerView({
  explainer: e,
  item,
  headingLevel: level,
  onSourceClick,
  onClose,
  sample,
}: Omit<Props, "data" | "id"> & { explainer: ExplainerData; sample?: boolean }) {
  const { t } = useI18n();
  // The update card already shows its "What changed" right above; don't repeat it word for word.
  const changed = e.what_changed && !(item.is_update && e.what_changed === item.what_changed) ? e.what_changed : null;
  return (
    <div className="ex-body">
      {changed ? (
        <Section label={t("explainer.whatChanged")} level={level} className="ex-changed">
          <Prose text={changed} />
        </Section>
      ) : null}
      {e.what_happened ? (
        <Section label={t("explainer.whatHappened")} level={level}>
          <Prose text={e.what_happened} />
        </Section>
      ) : null}
      {e.why_it_matters ? (
        <Section label={t("explainer.why")} level={level}>
          <Prose text={e.why_it_matters} />
        </Section>
      ) : null}
      {e.consequences.length ? (
        <Section label={t("explainer.next")} level={level}>
          <NextRows items={e.consequences} size="full" />
        </Section>
      ) : null}
      {e.context.length ? (
        <Section label={t("explainer.context")} level={level}>
          {e.context.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </Section>
      ) : null}
      {e.terms.length ? (
        <Section label={t("explainer.terms")} level={level}>
          <dl className="ex-terms">
            {e.terms.map((term) => (
              <div key={term.term}>
                <dt>{term.term}</dt>
                <dd>{term.plain}</dd>
              </div>
            ))}
          </dl>
        </Section>
      ) : null}
      {e.watch.length ? (
        <Section label={t("explainer.watch")} level={level}>
          <ul className="ex-list">
            {e.watch.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </Section>
      ) : null}
      {e.unclear.length ? (
        <Section label={t("explainer.unclear")} level={level}>
          <ul className="ex-list">
            {e.unclear.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </Section>
      ) : null}
      {e.sources.length ? (
        <Section label={t("explainer.sources")} level={level} className="ex-sources">
          <p className="ex-based mono">{t("explainer.basedOn", { n: e.source_count || e.sources.length })}</p>
          <ul className="sources">
            {e.sources.map((source, index) => (
              <li key={`${index}-${source.url}`}>
                {sample ? (
                  <span className="source">
                    <Favicon domain={source.domain} name={source.name} letter />
                    <span>{source.name}</span>
                  </span>
                ) : (
                  <a
                    className="source"
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={source.domain}
                    onClick={() => onSourceClick(source.url)}
                  >
                    <Favicon domain={source.domain} name={source.name} />
                    <span>{source.name || source.domain}</span>
                    <span className="sr-only">({t("card.opensNewTab")})</span>
                  </a>
                )}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <button type="button" className="btn btn-ghost btn-sm ex-close" onClick={onClose}>
        <CaretUp size={12} weight="bold" aria-hidden="true" />
        {t("explainer.close")}
      </button>
    </div>
  );
}
