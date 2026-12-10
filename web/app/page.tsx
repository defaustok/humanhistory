import { ArrowRight, BookmarkSimple, Brain, ChatText, EyeSlash, Sparkle, ThumbsDown, ThumbsUp, Timer } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Brand } from "@/components/BrandMark";
import { NextRows } from "@/components/feed/NextRows";
import { InterestIcon } from "@/components/InterestIcon";
import { AppPreview } from "@/components/landing/AppPreview";
import { BRAND } from "@/lib/brand";
import { translator } from "@/lib/i18n";
import { isSignupOpen } from "@/lib/invite";
import { buildPreview } from "@/lib/landing-preview";
import { getLocale, getRequestTime, getViewer, isOnboarded } from "@/lib/server-session";

const SOURCES = [
  { letter: "P", width: "72%" },
  { letter: "E", width: "58%" },
  { letter: "L", width: "66%" },
  { letter: "N", width: "48%" },
];

export default async function Home() {
  const viewer = await getViewer();
  if (viewer) redirect(isOnboarded(viewer.me) ? "/feed" : "/onboarding");

  const locale = await getLocale();
  const t = translator(locale);
  const now = getRequestTime();
  const preview = buildPreview(locale, now);
  // The three-step section explains the same story the preview opens.
  const example = preview.explainers[preview.openId]!;
  const year = new Date(now).getFullYear();
  // ALLOWED_EMAILS=* opens sign-up: the page stops talking about invites.
  const open = isSignupOpen(process.env.ALLOWED_EMAILS);

  return (
    <div className="lp">
      <header className="lp-nav">
        <Link href="/" className="brand" aria-label={BRAND}>
          <Brand />
        </Link>
        <nav className="lp-nav-links" aria-label={t("landing.nav.label")}>
          <a href="#understand">{t("landing.nav.understand")}</a>
          <a href="#how">{t("landing.nav.how")}</a>
          <a href="#learn">{t("landing.nav.learn")}</a>
        </nav>
        <div className="lp-nav-end">
          <Link href="/signin" className="btn btn-secondary btn-sm">
            {t("landing.signin")}
          </Link>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="lp-section lp-hero" aria-labelledby="hero-title">
          <span className="lp-pill">
            <span className="dot dot-green" aria-hidden="true" />
            {t(open ? "landing.pill.open" : "landing.pill")}
          </span>
          <h1 className="display" id="hero-title">
            {t("landing.title1")} <span className="tone-2">{t("landing.title2")}</span>
          </h1>
          <p className="lede">{t("landing.lede")}</p>
          <div className="lp-cta-row">
            <Link href="/signin" className="btn btn-primary">
              {t(open ? "landing.cta.open" : "landing.cta")}
            </Link>
            <a href="#understand" className="btn btn-secondary">
              {t("landing.secondary")}
            </a>
          </div>
          <ul className="lp-meta">
            <li>{t("landing.meta.1")}</li>
            <li>{t("landing.meta.2")}</li>
            <li>{t("landing.meta.3")}</li>
          </ul>
        </section>

        <div className="lp-section lp-frame-wrap">
          <AppPreview data={preview} />
          <p className="caption lp-frame-caption">{t("landing.preview.caption")}</p>
        </div>

        <section className="lp-section lp-block" id="understand" aria-labelledby="understand-title">
          <div className="lp-block-head">
            <h2 className="display display-sm" id="understand-title">
              {t("landing.understand.title1")} <span className="tone-2">{t("landing.understand.title2")}</span>
            </h2>
            <p className="lede">{t("landing.understand.lede")}</p>
          </div>
          <p className="understand-example">
            <span className="mono">{t("landing.understand.example")}</span>
            <span className="understand-headline">{example.headline}</span>
          </p>
          <ol className="understand">
            <li className="understand-step">
              <span className="learn-step mono">01</span>
              <h3 className="tile-title">{t("landing.understand.1")}</h3>
              <p className="understand-text">{example.what_happened}</p>
            </li>
            <li className="understand-step">
              <span className="understand-arrow" aria-hidden="true">
                <ArrowRight size={12} weight="bold" />
              </span>
              <span className="learn-step mono">02</span>
              <h3 className="tile-title">{t("landing.understand.2")}</h3>
              <p className="understand-text">{example.why_it_matters}</p>
            </li>
            <li className="understand-step">
              <span className="understand-arrow" aria-hidden="true">
                <ArrowRight size={12} weight="bold" />
              </span>
              <span className="learn-step mono">03</span>
              <h3 className="tile-title">{t("landing.understand.3")}</h3>
              <NextRows items={example.consequences.slice(0, 3)} />
            </li>
          </ol>
          <p className="caption understand-note">{t("landing.understand.note")}</p>
        </section>

        <section className="lp-section lp-block" id="how" aria-labelledby="how-title">
          <div className="lp-block-head">
            <h2 className="display display-sm" id="how-title">
              {t("landing.how.title1")} <span className="tone-2">{t("landing.how.title2")}</span>
            </h2>
            <p className="lede">{t("landing.how.lede")}</p>
          </div>
          <div className="tiles">
            <article className="tile">
              <div className="tile-art" aria-hidden="true">
                <div className="mini-card mini-stack">
                  {SOURCES.map((s) => (
                    <div className="mini-row" key={s.letter}>
                      <span className="favicon favicon-letter">{s.letter}</span>
                      <span className="mini-bar" style={{ width: s.width }} />
                    </div>
                  ))}
                </div>
              </div>
              <h3 className="tile-title">{t("landing.how.1.title")}</h3>
              <p className="tile-body">{t("landing.how.1.body")}</p>
            </article>
            <article className="tile">
              <div className="tile-art" aria-hidden="true">
                <div className="mini-chips">
                  {preview.interests.map((interest) => (
                    <span className="mini-chip" key={interest.id}>
                      <InterestIcon topicKey={interest.topic_key} label={interest.label} size={12} />
                      {interest.label}
                    </span>
                  ))}
                </div>
              </div>
              <h3 className="tile-title">{t("landing.how.2.title")}</h3>
              <p className="tile-body">{t("landing.how.2.body")}</p>
            </article>
            <article className="tile">
              <div className="tile-art" aria-hidden="true">
                <div className="mini-card mini-stack">
                  <div className="mini-row">
                    <InterestIcon topicKey="ai" size={12} />
                    <span className="mini-bar" style={{ width: "38%" }} />
                  </div>
                  <p className="mini-headline">{preview.items[0]?.headline}</p>
                  <span className="mini-bar" style={{ width: "94%" }} />
                  <span className="mini-bar" style={{ width: "70%" }} />
                  <div className="mini-row mini-focus">
                    <Sparkle size={12} weight="fill" color="var(--pink)" />
                    <span className="mini-bar" style={{ width: "80%" }} />
                  </div>
                  <div className="mini-row">
                    <span className="dot dot-likely" />
                    <span className="mini-bar" style={{ width: "72%" }} />
                  </div>
                  <div className="mini-row">
                    <span className="dot dot-possible" />
                    <span className="mini-bar" style={{ width: "56%" }} />
                  </div>
                </div>
              </div>
              <h3 className="tile-title">{t("landing.how.3.title")}</h3>
              <p className="tile-body">{t("landing.how.3.body")}</p>
            </article>
          </div>
        </section>

        <section className="lp-section lp-block" id="learn" aria-labelledby="learn-title">
          <div className="lp-block-head">
            <h2 className="display display-sm" id="learn-title">
              {t("landing.learn.title1")} <span className="tone-2">{t("landing.learn.title2")}</span>
            </h2>
            <p className="lede">{t("landing.learn.lede")}</p>
          </div>
          <ol className="learn">
            <li>
              <span className="learn-step mono">01</span>
              <span className="learn-icons" aria-hidden="true">
                <ThumbsUp size={14} weight="fill" />
                <ThumbsDown size={14} weight="fill" />
                <BookmarkSimple size={14} weight="fill" />
                <EyeSlash size={14} weight="fill" />
              </span>
              <h3 className="tile-title">{t("landing.learn.1.title")}</h3>
              <p className="tile-body">{t("landing.learn.1.body")}</p>
            </li>
            <li>
              <span className="learn-step mono">02</span>
              <span className="learn-icons" aria-hidden="true">
                <Timer size={14} weight="fill" />
              </span>
              <h3 className="tile-title">{t("landing.learn.2.title")}</h3>
              <p className="tile-body">{t("landing.learn.2.body")}</p>
            </li>
            <li>
              <span className="learn-step mono">03</span>
              <span className="learn-icons" aria-hidden="true">
                <ChatText size={14} weight="fill" />
              </span>
              <h3 className="tile-title">{t("landing.learn.3.title")}</h3>
              <p className="tile-body">{t("landing.learn.3.body")}</p>
            </li>
            <li>
              <span className="learn-step mono">04</span>
              <span className="learn-icons" aria-hidden="true">
                <Brain size={14} weight="fill" />
              </span>
              <h3 className="tile-title">{t("landing.learn.4.title")}</h3>
              <p className="tile-body">{t("landing.learn.4.body")}</p>
            </li>
          </ol>
          <figure className="learn-memo">
            <figcaption className="learn-memo-head">
              <span className="glyph glyph-pink" aria-hidden="true">
                <Sparkle size={12} weight="fill" />
              </span>
              <span className="tile-title">{t("settings.memo.title")}</span>
            </figcaption>
            <p lang="en">{t("landing.learn.memo")}</p>
            <p className="caption">{t("landing.learn.memoNote")}</p>
          </figure>
        </section>

        <section className="lp-section lp-final" aria-labelledby="final-title">
          <h2 className="display display-sm" id="final-title">
            {t("landing.final.title1")} <span className="tone-2">{t("landing.final.title2")}</span>
          </h2>
          <p className="lede lp-final-lede">{t(open ? "landing.final.lede.open" : "landing.final.lede")}</p>
          <div className="lp-cta-row">
            <Link href="/signin" className="btn btn-primary">
              {t(open ? "landing.cta.open" : "landing.cta")}
              <ArrowRight size={14} weight="bold" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-footer-grid">
          <div>
            <Brand />
            <p className="lp-footer-note">{t("landing.footer")}</p>
          </div>
          <div>
            <h2>{t("landing.footer.product")}</h2>
            <ul>
              <li>
                <a href="#how">{t("landing.nav.how")}</a>
              </li>
              <li>
                <a href="#learn">{t("landing.nav.learn")}</a>
              </li>
            </ul>
          </div>
          <div>
            <h2>{t("landing.footer.account")}</h2>
            <ul>
              <li>
                <Link href="/signin">{t("landing.signin")}</Link>
              </li>
              <li>
                <Link href="/feed">{t("landing.footer.feed")}</Link>
              </li>
              <li>
                <Link href="/settings">{t("landing.footer.settings")}</Link>
              </li>
            </ul>
          </div>
        </div>
        <p className="lp-footer-bottom">
          © {year} {BRAND}
        </p>
      </footer>
    </div>
  );
}
