"use client";

import { BookmarkSimple, GearSix, Plus, House } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { useId } from "react";

import { BrandMark } from "@/components/BrandMark";
import { Count } from "@/components/Count";
import { useI18n } from "@/components/I18nProvider";
import { InterestIcon } from "@/components/InterestIcon";
import type { FeedFilter, Interest } from "@/lib/api-types";
import { BRAND } from "@/lib/brand";

export type ShellActive = FeedFilter | "settings";

export type ShellProps = {
  active: ShellActive;
  interests: Interest[];
  unread: Record<string, number>;
  email: string;
  /** Client-side filter switch on /feed; elsewhere the rows are plain links. */
  onNavigate?: (filter: FeedFilter) => void;
  /** Opens the add-interest dialog on /feed; elsewhere "+" links to the settings editor. */
  onAddInterest?: () => void;
  /** Extra buttons in the mobile top bar (the feed's refresh). */
  topbarActions?: React.ReactNode;
  children: React.ReactNode;
};

export function feedHref(filter: FeedFilter): string {
  return filter === "all" ? "/feed" : `/feed?i=${filter}`;
}

function isPlainClick(event: React.MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

type Row = { filter: FeedFilter; label: string; icon: React.ReactNode; count: number };

function useRows(interests: Interest[], unread: Record<string, number>) {
  const { t } = useI18n();
  const fixed: Row[] = [
    {
      filter: "all",
      label: t("feed.forYou"),
      icon: <House size={16} weight="fill" />,
      count: unread.all ?? 0,
    },
    { filter: "saved", label: t("feed.saved"), icon: <BookmarkSimple size={16} weight="fill" />, count: 0 },
  ];
  const rows: Row[] = interests.map((interest) => ({
    filter: interest.id,
    label: interest.label,
    icon: <InterestIcon topicKey={interest.topic_key} label={interest.label} size={12} />,
    count: unread[String(interest.id)] ?? 0,
  }));
  return { fixed, rows };
}

type SidebarProps = Omit<ShellProps, "children" | "topbarActions"> & {
  className?: string;
  /** The landing page's framed copy: rows filter locally, everything that would leave the page is inert. */
  preview?: boolean;
};

export function Sidebar({ active, interests, unread, email, onNavigate, onAddInterest, className = "sidebar", preview = false }: SidebarProps) {
  const { t } = useI18n();
  const { fixed, rows } = useRows(interests, unread);
  const labelId = useId();

  const link = (row: Row) => (
    <li key={String(row.filter)}>
      <Link
        href={feedHref(row.filter)}
        className="side-row"
        aria-current={active === row.filter ? "page" : undefined}
        onClick={(event) => {
          if (onNavigate && isPlainClick(event)) {
            event.preventDefault();
            onNavigate(row.filter);
          }
        }}
      >
        <span className="side-icon">{row.icon}</span>
        <span className="side-row-label">{row.label}</span>
        <Count value={row.count} label={t("feed.unread", { n: row.count })} />
      </Link>
    </li>
  );

  const addContent = (
    <>
      <span className="side-icon">
        <Plus size={14} weight="bold" />
      </span>
      <span className="side-row-label">{t("feed.addInterest")}</span>
    </>
  );
  const addRow = preview ? (
    <span className="side-row side-row-static">{addContent}</span>
  ) : onAddInterest ? (
    <button type="button" className="side-row" onClick={onAddInterest}>
      {addContent}
    </button>
  ) : (
    <Link href="/settings#interests" className="side-row">
      {addContent}
    </Link>
  );

  const brand = (
    <>
      <BrandMark />
      <span aria-hidden="true">{BRAND}</span>
    </>
  );
  const settingsContent = (
    <>
      <span className="side-icon">
        <GearSix size={16} weight="fill" />
      </span>
      <span className="side-row-label">{t("feed.settings")}</span>
    </>
  );
  const accountContent = (
    <>
      <span className="side-icon">
        <span className="avatar" aria-hidden="true">
          {email.charAt(0)}
        </span>
      </span>
      <span className="side-row-label">{email}</span>
    </>
  );

  return (
    <nav className={className} aria-label={preview ? t("landing.preview.label") : BRAND}>
      <div className="sidebar-head">
        {preview ? (
          <span className="brand">{brand}</span>
        ) : (
          <Link href="/feed" className="brand" aria-label={`${BRAND}, ${t("feed.forYou")}`}>
            {brand}
          </Link>
        )}
      </div>
      <div className="sidebar-scroll">
        <ul className="side-group">{fixed.map((row) => link(row))}</ul>
        <div className="side-label" id={labelId}>
          {t("feed.interests")}
        </div>
        <ul className="side-group" aria-labelledby={labelId}>
          {rows.map((row) => link(row))}
          <li>{addRow}</li>
        </ul>
      </div>
      <div className="sidebar-foot">
        {preview ? (
          <>
            <span className="side-row side-row-static">{settingsContent}</span>
            <span className="side-row side-row-static">{accountContent}</span>
          </>
        ) : (
          <>
            <Link href="/settings" className="side-row" aria-current={active === "settings" ? "page" : undefined}>
              {settingsContent}
            </Link>
            <Link href="/settings#account" className="side-row" title={email}>
              {accountContent}
            </Link>
          </>
        )}
      </div>
    </nav>
  );
}

/** Below 640px: a compact header and a horizontal chip scroller replace the sidebar. */
function MobileChrome({ active, interests, unread, onNavigate, onAddInterest, topbarActions }: Omit<ShellProps, "children" | "email">) {
  const { t } = useI18n();
  const { fixed, rows } = useRows(interests, unread);
  const chips = [...fixed, ...rows];

  return (
    <>
      <header className="topbar">
        <Link href="/feed" className="brand" aria-label={`${BRAND}, ${t("feed.forYou")}`}>
          <BrandMark />
          <span aria-hidden="true">{BRAND}</span>
        </Link>
        <div className="topbar-actions">
          {topbarActions}
          <Link href="/settings" className="icon-btn icon-btn-lg" aria-label={t("feed.settings")} aria-current={active === "settings" ? "page" : undefined}>
            <GearSix size={18} weight="fill" />
          </Link>
        </div>
      </header>
      <nav className="chipbar" aria-label={t("feed.interests")}>
        {chips.map((row) => (
          <Link
            key={String(row.filter)}
            href={feedHref(row.filter)}
            className="chip"
            aria-current={active === row.filter ? "page" : undefined}
            onClick={(event) => {
              if (onNavigate && isPlainClick(event)) {
                event.preventDefault();
                onNavigate(row.filter);
              }
            }}
          >
            <span className="chip-icon">{row.icon}</span>
            {row.label}
            <Count value={row.count} label={t("feed.unread", { n: row.count })} />
          </Link>
        ))}
        {onAddInterest ? (
          <button type="button" className="chip" onClick={onAddInterest} aria-label={t("feed.addInterest")}>
            <span className="chip-icon">
              <Plus size={14} weight="bold" />
            </span>
          </button>
        ) : (
          <Link href="/settings#interests" className="chip" aria-label={t("feed.addInterest")}>
            <span className="chip-icon">
              <Plus size={14} weight="bold" />
            </span>
          </Link>
        )}
      </nav>
    </>
  );
}

/** The signed-in frame: library-style sidebar on desktop, chips on phones, the page in `main`. */
export function AppShell(props: ShellProps) {
  return (
    <div className="app">
      <Sidebar {...props} />
      <div className="app-body">
        <MobileChrome {...props} />
        <main id="main" className="main" tabIndex={-1}>
          {props.children}
        </main>
      </div>
    </div>
  );
}
