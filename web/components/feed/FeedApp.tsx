"use client";

import { ArrowClockwise, ArrowUp, BookmarkSimple, House } from "@phosphor-icons/react/dist/ssr";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";

import { useI18n } from "@/components/I18nProvider";
import { InterestIcon } from "@/components/InterestIcon";
import { AppShell, feedHref } from "@/components/shell/AppShell";
import { ToastProvider, useToast } from "@/components/Toast";
import { track } from "@/lib/analytics";
import { api, API_BASE, redirectToSignIn, reloadTo } from "@/lib/api-client";
import type { FeedCounts, FeedEvent, FeedFilter, FeedItem, FeedPage, Interest, Me, RefreshStatus, Topic } from "@/lib/api-types";
import { BRAND } from "@/lib/brand";
import { createDwellTracker, createEventBatcher, createImpressionTracker } from "@/lib/feed/events";
import { feedReducer, initialFeedState } from "@/lib/feed/reducer";
import { useReducedMotion } from "@/lib/useReducedMotion";

import { AddInterestDialog } from "./AddInterestDialog";
import { BriefingPanel } from "./BriefingPanel";
import { StoryCard, type StoryCardHandlers, storyAnchor } from "./StoryCard";
import { TuneBox } from "./TuneBox";

const PAGE_SIZE = 20;
const COUNTS_EVERY_MS = 45_000;
const REFRESH_WATCH_MS = 4_000;
const REFRESH_WATCH_LIMIT_MS = 180_000;
const EVENTS_EVERY_MS = 10_000;
/** How long a card a briefing link pointed at stays ringed. */
const FLASH_MS = 1_800;
/** An empty list polls from the epoch, so anything that appears in it counts as new. */
const EPOCH = new Date(0).toISOString();

export function parseFilter(raw: string | null, interests: Interest[]): FeedFilter {
  if (raw === "saved") return "saved";
  const id = Number(raw);
  if (raw && Number.isInteger(id) && interests.some((i) => i.id === id)) return id;
  return "all";
}

type Props = { me: Me; topics: Topic[]; initialUnread: Record<string, number> };

export function FeedApp(props: Props) {
  return (
    <ToastProvider>
      <Feed {...props} />
    </ToastProvider>
  );
}

function useNow(everyMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return now;
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** False while the browser is offline (the service worker then serves the last saved feed). */
function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/** Hidden items wait for the undo window before POST /hide: the API has no unhide. */
function postHide(id: number, keepalive = false) {
  void api("POST", `feed/${id}/hide`, undefined, { keepalive });
}

function Feed({ me, topics, initialUnread }: Props) {
  const { t } = useI18n();
  const toast = useToast();
  const reduced = useReducedMotion();
  const now = useNow();
  const online = useOnline();
  const searchParams = useSearchParams();
  const [interests, setInterests] = useState(me.interests);
  const filter = parseFilter(searchParams.get("i"), interests);
  const [state, dispatch] = useReducer(feedReducer, undefined, () => initialFeedState(filter, initialUnread));
  const [addOpen, setAddOpen] = useState(false);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  // ───────────── loading ─────────────

  const loadAbort = useRef<AbortController | null>(null);
  const load = useCallback(async (target: FeedFilter) => {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    dispatch({ type: "reset", filter: target });
    const result = await api<FeedPage>("GET", `feed?interest=${target}&limit=${PAGE_SIZE}`, undefined, { signal: controller.signal });
    if (controller.signal.aborted) return;
    if (result.ok) {
      dispatch({ type: "loaded", page: result.data, now: EPOCH });
    } else if (result.error === "unauthorized") {
      redirectToSignIn();
    } else if (result.error === "onboarding_required") {
      reloadTo("/onboarding");
    } else if (result.error !== "aborted") {
      dispatch({ type: "loadFailed" });
    }
  }, []);

  useEffect(() => {
    void load(filter);
    return () => loadAbort.current?.abort();
  }, [filter, load]);

  const loadMore = useCallback(async () => {
    const current = stateRef.current;
    if (!current.cursor || current.loadingMore || current.status !== "ready") return;
    dispatch({ type: "loadingMore" });
    const result = await api<FeedPage>(
      "GET",
      `feed?interest=${current.filter}&before=${encodeURIComponent(current.cursor)}&limit=${PAGE_SIZE}`,
    );
    if (stateRef.current.filter !== current.filter) return;
    if (result.ok) dispatch({ type: "appended", page: result.data });
    else dispatch({ type: "appendFailed" });
  }, []);

  // Infinite scroll: fetch the next page well before the end.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadMore();
    }, { rootMargin: "800px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore, state.status, state.cursor]);

  // ───────────── new stories: the head poll, counts and the pill ─────────────

  const pending = useRef<{ filter: FeedFilter; items: FeedItem[]; page: FeedPage; gap: boolean } | null>(null);
  /** A hidden story waiting out its undo window (POST /hide is deferred: the API has no unhide). */
  const pendingHide = useRef<number | null>(null);
  const [limitNote, setLimitNote] = useState(false);

  /** Stories in `page` that aren't on screen and are newer than the newest one that is. */
  const freshIn = useCallback((page: FeedPage) => {
    const current = stateRef.current;
    const known = new Set(current.items.map((i) => i.id));
    if (current.undo) known.add(current.undo.item.id);
    if (pendingHide.current !== null) known.add(pendingHide.current);
    const after = Date.parse(current.since ?? EPOCH);
    const items = page.items.filter((i) => !known.has(i.id) && Date.parse(i.created_at) > after);
    return { items, gap: items.length === page.items.length && page.next_cursor !== null };
  }, []);

  /** Holds new stories for the pill, or (at the top of the page) slides them straight in. */
  const offer = useCallback(
    (filter: FeedFilter, page: FeedPage, liveInsert: boolean) => {
      const current = stateRef.current;
      if (current.filter !== filter || current.status !== "ready") return;
      if (current.items.length === 0) {
        if (page.items.length) dispatch({ type: "loaded", page, now: EPOCH });
        return;
      }
      const { items, gap } = freshIn(page);
      if (!items.length) return;
      if (liveInsert && !gap && window.scrollY < 120) {
        pending.current = null;
        dispatch({ type: "prepend", items });
        return;
      }
      pending.current = { filter, items, page, gap };
      dispatch({ type: "counts", counts: { new: items.length, unread: current.unread } });
    },
    [freshIn],
  );

  /**
   * GET /v1/feed?interest=all with no cursor: the call that lets the API start a curation run
   * (on open, on tab focus, after profile changes) and reports `refreshing` while it works.
   */
  const pollHead = useCallback(async () => {
    const result = await api<FeedPage>("GET", `feed?interest=all&limit=${PAGE_SIZE}`);
    if (!result.ok) {
      if (result.error === "unauthorized") redirectToSignIn();
      else if (result.error === "onboarding_required") reloadTo("/onboarding");
      return;
    }
    offer("all", result.data, true);
    dispatch({ type: "refreshing", value: result.data.refreshing });
  }, [offer]);

  /** The 45 s poll: unread counts for the rail, and new stories for this view's pill. */
  const checkNew = useCallback(async () => {
    const current = stateRef.current;
    if (current.status !== "ready") return;
    const counts = await api<FeedCounts>("GET", `feed/counts?since=${encodeURIComponent(current.since ?? EPOCH)}`);
    if (!counts.ok) {
      if (counts.error === "unauthorized") redirectToSignIn();
      return;
    }
    dispatch({ type: "counts", counts: { new: stateRef.current.newCount, unread: counts.data.unread } });
    // `new` is account-wide, so this view's first page decides what is actually new here.
    if (counts.data.new > 0 && current.filter !== "saved") {
      const page = await api<FeedPage>("GET", `feed?interest=${current.filter}&limit=${PAGE_SIZE}`);
      if (page.ok) offer(current.filter, page.data, false);
    }
  }, [offer]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void checkNew();
    }, COUNTS_EVERY_MS);
    let last = 0;
    const onVisible = () => {
      // visibilitychange and focus often fire together; one head poll is enough.
      if (document.visibilityState !== "visible" || Date.now() - last < 2000) return;
      last = Date.now();
      void pollHead().then(checkNew);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [checkNew, pollHead]);

  const listRef = useRef<HTMLUListElement>(null);
  const showNew = useCallback(() => {
    const next = pending.current;
    pending.current = null;
    if (!next || next.filter !== stateRef.current.filter) return;
    if (next.gap) dispatch({ type: "loaded", page: next.page, now: EPOCH });
    else dispatch({ type: "prepend", items: next.items });
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLButtonElement>(".card-headline button")?.focus({ preventScroll: true }));
    track("new_stories");
  }, [reduced]);

  // ───────────── refresh ("curating…") ─────────────

  // While a curation run is queued or running, poll the head every 4 s; cards land as it writes them.
  useEffect(() => {
    if (!state.refreshing) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - started > REFRESH_WATCH_LIMIT_MS) {
        dispatch({ type: "refreshing", value: false });
        return;
      }
      void pollHead();
    }, REFRESH_WATCH_MS);
    return () => {
      window.clearInterval(timer);
      // The run finished: fresh unread counts for the rail, and other views pick up their share.
      void checkNew();
    };
  }, [state.refreshing, pollHead, checkNew]);

  const refresh = useCallback(async () => {
    if (stateRef.current.refreshing) return;
    dispatch({ type: "refreshing", value: true });
    track("refresh");
    const result = await api<{ status: RefreshStatus }>("POST", "feed/refresh");
    if (result.ok && result.data.status !== "fresh") return; // queued or running: the head poll takes over
    dispatch({ type: "refreshing", value: false });
    if (result.ok) {
      toast({ message: t("feed.upToDate") });
      void checkNew();
    } else if (result.error === "limit") {
      // The daily AI budget is spent: a quiet note, not an error.
      setLimitNote(true);
    } else if (result.error === "unauthorized") {
      redirectToSignIn();
    } else {
      toast({ message: t("common.error") });
    }
  }, [checkNew, t, toast]);

  // ───────────── reading events ─────────────

  const batcher = useMemo(
    () =>
      createEventBatcher({
        send: async (events: FeedEvent[]) => {
          const result = await api("POST", "feed/events", { events });
          if (!result.ok && result.status !== 400) throw new Error(result.error);
        },
        beacon: (events: FeedEvent[]) =>
          typeof navigator.sendBeacon === "function" &&
          navigator.sendBeacon(`${API_BASE}/feed/events`, new Blob([JSON.stringify({ events })], { type: "application/json" })),
      }),
    [],
  );
  const dwell = useMemo(() => createDwellTracker(), []);
  const opened = useRef(new Set<number>());

  const impressions = useMemo(
    () =>
      createImpressionTracker((id) => {
        batcher.push({ item_id: id, kind: "impression" });
        dispatch({ type: "seen", id });
      }),
    [batcher],
  );

  useEffect(() => {
    const timer = window.setInterval(() => void batcher.flush(), EVENTS_EVERY_MS);
    const leave = () => {
      for (const { id, ms } of dwell.closeAll()) if (ms > 0) batcher.push({ item_id: id, kind: "dwell", value_ms: ms });
      batcher.flushBeacon();
      if (pendingHide.current !== null) {
        postHide(pendingHide.current, true);
        pendingHide.current = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") leave();
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", onVisibility);
      leave();
      impressions.dispose();
    };
  }, [batcher, dwell, impressions]);

  // One observer for every card: ≥60% visible for 1 s is an impression. A card taller than the
  // viewport counts by how much of the viewport it fills.
  const observer = useRef<IntersectionObserver | null>(null);
  const observed = useRef(new Set<HTMLElement>());
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = Number((entry.target as HTMLElement).dataset.id);
          if (stateRef.current.items.find((i) => i.id === id)?.seen) impressions.markReported(id);
          const viewport = entry.rootBounds?.height || window.innerHeight;
          const ratio = Math.max(entry.intersectionRatio, entry.intersectionRect.height / viewport);
          impressions.visibility(id, ratio);
        }
      },
      { threshold: [0, 0.3, 0.6, 0.8, 1] },
    );
    observer.current = io;
    for (const el of observed.current) io.observe(el);
    return () => {
      io.disconnect();
      observer.current = null;
    };
  }, [impressions]);

  const observeCard = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    observed.current.add(el);
    observer.current?.observe(el);
    return () => {
      observed.current.delete(el);
      observer.current?.unobserve(el);
    };
  }, []);

  // ───────────── card actions ─────────────

  const failed = useCallback(
    (error: string) => {
      if (error === "unauthorized") redirectToSignIn();
      else toast({ message: t("common.error") });
    },
    [t, toast],
  );

  const commitHide = useCallback((id: number) => {
    if (pendingHide.current !== id) return;
    pendingHide.current = null;
    postHide(id);
    dispatch({ type: "commitHide" });
  }, []);

  const handlers = useMemo<StoryCardHandlers>(
    () => ({
      onReact: async (item, reaction, reason) => {
        const previous = item.reaction;
        dispatch({ type: "react", id: item.id, reaction });
        const body = reaction === "dislike" && reason ? { reaction, reason } : { reaction };
        const result = await api("POST", `feed/${item.id}/feedback`, body);
        if (!result.ok) {
          dispatch({ type: "react", id: item.id, reaction: previous });
          failed(result.error);
          return;
        }
        if (reaction === "dislike") toast({ message: t("toast.disliked") });
        track("reaction", { kind: reaction ?? "clear" });
      },
      onSave: async (item, saved) => {
        dispatch({ type: "save", id: item.id, saved });
        const result = await api("POST", `feed/${item.id}/save`, { saved });
        if (!result.ok) {
          dispatch({ type: "save", id: item.id, saved: !saved });
          failed(result.error);
          return;
        }
        if (saved) toast({ message: t("toast.saved") });
      },
      onHide: (item) => {
        // A hide still waiting on its undo window is final once another one starts.
        if (pendingHide.current !== null) {
          postHide(pendingHide.current);
          pendingHide.current = null;
        }
        pendingHide.current = item.id;
        dispatch({ type: "hide", id: item.id });
        toast({
          message: t("toast.hidden"),
          action: {
            label: t("toast.undo"),
            onAction: () => {
              if (pendingHide.current === item.id) pendingHide.current = null;
              dispatch({ type: "undoHide" });
            },
          },
          onClose: (reason) => {
            if (reason !== "action") commitHide(item.id);
          },
        });
        track("hide");
      },
      onExpand: (item, expanded) => {
        if (expanded) {
          dwell.open(item.id);
          if (!opened.current.has(item.id)) {
            opened.current.add(item.id);
            batcher.push({ item_id: item.id, kind: "open" });
          }
        } else {
          const ms = dwell.close(item.id);
          if (ms) batcher.push({ item_id: item.id, kind: "dwell", value_ms: ms });
        }
      },
      onSourceClick: (item, url) => {
        batcher.push({ item_id: item.id, kind: "click", url });
        void batcher.flush();
        track("source_click");
      },
    }),
    [batcher, commitHide, dwell, failed, t, toast],
  );

  // ───────────── navigation ─────────────

  const navigate = useCallback((next: FeedFilter) => {
    // pushState integrates with the App Router: useSearchParams picks it up, Back works.
    window.history.pushState(null, "", feedHref(next));
    window.scrollTo({ top: 0 });
  }, []);

  // A briefing's story link: scroll to the card, ring it briefly and move focus to its headline.
  const [flash, setFlash] = useState<number | null>(null);
  const flashTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  const showStory = useCallback(
    (id: number) => {
      const card = document.getElementById(storyAnchor(id));
      if (!card) return;
      card.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      card.querySelector<HTMLElement>(".card-headline button")?.focus({ preventScroll: true });
      // Off, then on: a second click on the same story replays the ring.
      setFlash(null);
      requestAnimationFrame(() => setFlash(id));
      window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => setFlash(null), FLASH_MS);
    },
    [reduced],
  );
  const cardIds = useMemo(() => new Set(state.items.map((i) => i.id)), [state.items]);

  const topicOf = useMemo(() => {
    const map = new Map<number, string | null>();
    for (const interest of interests) map.set(interest.id, interest.topic_key);
    return map;
  }, [interests]);

  const current = typeof filter === "number" ? interests.find((i) => i.id === filter) : undefined;
  const title = filter === "all" ? t("feed.forYou") : filter === "saved" ? t("feed.saved") : (current?.label ?? t("feed.forYou"));
  const unread = filter === "all" ? (state.unread.all ?? 0) : typeof filter === "number" ? (state.unread[String(filter)] ?? 0) : 0;

  useEffect(() => {
    document.title = `${title} · ${BRAND}`;
  }, [title]);

  const refreshButton = (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      onClick={refresh}
      disabled={state.refreshing}
    >
      {state.refreshing ? <span className="spinner" aria-hidden="true" /> : <ArrowClockwise size={14} weight="bold" aria-hidden="true" />}
      {state.refreshing ? t("feed.curating") : t("feed.refresh")}
    </button>
  );

  const titleIcon =
    filter === "all" ? (
      <span className="glyph glyph-ink" aria-hidden="true">
        <House size={13} weight="fill" />
      </span>
    ) : filter === "saved" ? (
      <span className="glyph glyph-ink" aria-hidden="true">
        <BookmarkSimple size={13} weight="fill" />
      </span>
    ) : (
      <InterestIcon topicKey={current?.topic_key} label={current?.label} />
    );

  // Curation in progress with nothing (or not much) to show yet: skeleton cards, not an empty state.
  const curatingEmpty = state.status === "ready" && state.items.length === 0 && state.refreshing && filter !== "saved";
  const curatingMore = state.status === "ready" && state.items.length > 0 && state.refreshing && filter !== "saved";

  return (
    <AppShell
      active={filter}
      interests={interests}
      unread={state.unread}
      email={me.user.email}
      onNavigate={navigate}
      onAddInterest={() => setAddOpen(true)}
      topbarActions={
        <button
          type="button"
          className="icon-btn icon-btn-lg"
          onClick={refresh}
          disabled={state.refreshing}
          aria-label={state.refreshing ? t("feed.curating") : t("feed.refresh")}
        >
          {state.refreshing ? <span className="spinner" aria-hidden="true" /> : <ArrowClockwise size={18} weight="bold" />}
        </button>
      }
    >
      <div className="feed-col">
        <header className="feed-head">
          <div className="feed-title">
            {titleIcon}
            <div>
              <h1>{title}</h1>
              {unread > 0 ? <div className="feed-sub">{t("feed.unread", { n: unread })}</div> : null}
            </div>
          </div>
          {filter === "saved" ? null : <div className="feed-head-actions">{refreshButton}</div>}
        </header>

        {!online ? (
          <p className="quiet-note" role="status">
            <span className="dot dot-orange" aria-hidden="true" />
            {t("common.offline")}
          </p>
        ) : null}
        {limitNote ? (
          <p className="quiet-note" role="status">
            <span className="dot dot-green" aria-hidden="true" />
            {t("feed.limit")}
          </p>
        ) : null}

        {filter === "all" && state.status === "ready" && !curatingEmpty ? <TuneBox /> : null}

        {current ? <BriefingPanel key={current.id} interest={current} now={now} cardIds={cardIds} onStory={showStory} /> : null}

        <div className="pill-slot">
          {state.newCount > 0 ? (
            <button type="button" className="new-pill" onClick={showNew}>
              <ArrowUp size={14} weight="bold" aria-hidden="true" />
              {t("feed.newStories", { n: state.newCount })}
            </button>
          ) : null}
        </div>

        {state.status === "loading" || curatingEmpty ? (
          <div className="feed-list" aria-busy="true" aria-label={t("feed.label")}>
            {curatingEmpty ? (
              <div className="curating" role="status">
                <span className="reading-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                <div>
                  <h2>{t("feed.firstRun.title")}</h2>
                  <p>{t("feed.firstRun.body")}</p>
                </div>
              </div>
            ) : (
              <span className="sr-only" role="status">
                {t("feed.loading")}
              </span>
            )}
            {[0, 1, 2].map((i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : state.status === "error" ? (
          <div className="state" role="alert">
            <span className="dot dot-red" aria-hidden="true" />
            <h2>{t("feed.loadError")}</h2>
            <p>{online ? t("common.error") : t("common.offline")}</p>
            <button type="button" className="btn btn-primary" onClick={() => void load(filter)}>
              {t("common.retry")}
            </button>
          </div>
        ) : state.items.length === 0 ? (
          <div className="state">
            <h2>{filter === "saved" ? t("feed.emptySaved.title") : t("feed.empty.title")}</h2>
            <p>{filter === "saved" ? t("feed.emptySaved.body") : t("feed.empty.body")}</p>
            {filter === "saved" ? (
              <button type="button" className="btn btn-secondary" onClick={() => navigate("all")}>
                {t("feed.forYou")}
              </button>
            ) : (
              refreshButton
            )}
          </div>
        ) : (
          <>
            {curatingMore ? (
              <div className="curating curating-row" role="status">
                <span className="spinner" aria-hidden="true" />
                <span>{t("feed.curatingMore")}</span>
              </div>
            ) : null}
            <ul className="feed-list" ref={listRef} aria-label={t("feed.label")}>
              {curatingMore ? (
                <li aria-hidden="true">
                  <SkeletonCard />
                </li>
              ) : null}
              {state.items.map((item) => (
                <li key={item.id}>
                  <StoryCard
                    item={item}
                    topicKey={item.interest_id !== null ? (topicOf.get(item.interest_id) ?? null) : null}
                    now={now}
                    handlers={handlers}
                    isNew={state.justAdded.includes(item.id)}
                    flash={flash === item.id}
                    articleRef={observeCard}
                  />
                </li>
              ))}
            </ul>
            <div ref={sentinel} aria-hidden="true" />
            {state.loadingMore ? (
              <div className="feed-end" role="status">
                <span className="spinner" aria-hidden="true" />
                <span className="sr-only">{t("feed.loading")}</span>
              </div>
            ) : state.cursor ? (
              <div className="feed-end">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void loadMore()}>
                  {t("feed.loadMore")}
                </button>
              </div>
            ) : (
              <div className="feed-end">
                <p>{filter === "saved" ? t("feed.endSaved") : t("feed.end")}</p>
                {filter === "saved" ? null : refreshButton}
              </div>
            )}
          </>
        )}
      </div>

      <AddInterestDialog
        open={addOpen}
        topics={topics}
        interests={interests}
        onClose={() => setAddOpen(false)}
        onAdded={(interest) => {
          setInterests((list) => (list.some((i) => i.id === interest.id) ? list : [...list, interest]));
          toast({ message: t("addInterest.added", { label: interest.label }) });
          track("interest_add");
        }}
      />
    </AppShell>
  );
}

function SkeletonCard() {
  return (
    <div className="skeleton" aria-hidden="true">
      <span className="sk" style={{ width: "34%" }} />
      <span className="sk sk-title" />
      <span className="sk" style={{ width: "92%" }} />
      <span className="sk" style={{ width: "76%" }} />
    </div>
  );
}
