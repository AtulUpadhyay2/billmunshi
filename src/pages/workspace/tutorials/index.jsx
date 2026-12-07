import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Icon from "@/components/ui/Icon";
import { getApiUrl } from "@/config/api";

/**
 * Correction 33: Tutorials.
 *
 * Every word on this page is written in the Django admin — tiles,
 * answers and the getting-started steps — so the support team can
 * change them without a deploy. Nothing here is hard-coded except the
 * shape.
 *
 * A section with nothing in it is not rendered at all. An empty page
 * with three headings over three blank boxes would say the feature is
 * broken, when the truth is only that nobody has written the content
 * yet, and that is what the empty state says instead.
 */
const TILE_ICONS = {
  help_docs: "heroicons:document-text",
  faqs: "heroicons:question-mark-circle",
  video: "heroicons:play-circle",
  request_feature: "heroicons:light-bulb",
  support_email: "heroicons:envelope",
  whats_new: "heroicons:sparkles",
  download: "heroicons:arrow-down-tray",
};

const CARD =
  "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl";
const STEP_LINK =
  "mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline";
const CARD_TITLE =
  "text-[11px] font-bold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-300";

const Tutorials = () => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(getApiUrl("/site/tutorials/"));
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        if (!cancelled) setData(body);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const articles = data?.articles || [];
  const resources = data?.resources || [];
  const steps = data?.steps || [];

  // Matched on the title, the body and whatever extra words the writer
  // added — somebody searching "connector" should find an article that
  // only ever says "TCP".
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return articles;
    return articles.filter((a) =>
      `${a.title} ${a.body} ${a.keywords || ""} ${a.category || ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [articles, query]);

  const byCategory = useMemo(() => {
    const groups = new Map();
    matches.forEach((a) => {
      const key = a.category || "General";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(a);
    });
    return [...groups.entries()];
  }, [matches]);

  return (
    <div className="space-y-3">
      <div className="min-w-0">
        <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          Tutorials
        </h1>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          How to set Billmunshi up, and answers to the questions that come up
          most.
        </p>
      </div>

      {failed && (
        <div className={`${CARD} p-3.5 text-xs text-slate-600 dark:text-slate-400`}>
          Could not load the tutorials just now. Refresh the page to try again.
        </div>
      )}

      {steps.length > 0 && (
        <div className={CARD}>
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800">
            <span className={CARD_TITLE}>Getting started</span>
          </div>
          <ol className="p-3.5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {steps.map((step, i) => (
              <li
                key={step.title}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-3"
              >
                <div className="flex items-center gap-2">
                  <span className="shrink-0 w-6 h-6 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                    {i + 1}
                  </span>
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    {step.title}
                  </span>
                </div>
                {step.description && (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                    {step.description}
                  </p>
                )}
                {step.link &&
                  (/^https?:|^mailto:/i.test(step.link) ? (
                    <a
                      href={step.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={STEP_LINK}
                    >
                      {step.link_label || "Open"}
                      <Icon icon="heroicons:arrow-up-right" className="text-[11px]" />
                    </a>
                  ) : (
                    <Link to={step.link} className={STEP_LINK}>
                      {step.link_label || "Open"}
                      <Icon icon="heroicons:arrow-right" className="text-[11px]" />
                    </Link>
                  ))}
              </li>
            ))}
          </ol>
        </div>
      )}

      {resources.length > 0 && (
        <div className={CARD}>
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800">
            <span className={CARD_TITLE}>Help &amp; resources</span>
          </div>
          <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
            {resources.map((r) => (
              <a
                key={r.kind}
                href={r.url}
                target={r.url.startsWith("mailto:") ? undefined : "_blank"}
                rel="noopener noreferrer"
                title={r.description || r.label}
                className="flex flex-col items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 px-2 py-3 hover:border-blue-300 dark:hover:border-blue-800 hover:bg-blue-50/50 dark:hover:bg-blue-950/20 transition-colors"
              >
                <Icon
                  icon={TILE_ICONS[r.kind] || "heroicons:book-open"}
                  className="text-xl text-blue-600 dark:text-blue-400"
                />
                <span className="text-[11px] font-semibold text-center text-slate-800 dark:text-slate-200 leading-tight">
                  {r.label}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}

      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800">
          <span className={CARD_TITLE}>Questions</span>
          <div className="relative w-full sm:w-72">
            <Icon
              icon="heroicons:magnifying-glass"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the answers…"
              aria-label="Search the answers"
              className="w-full h-8 pl-8 pr-2.5 text-xs text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
        </div>

        <div className="p-3.5">
          {articles.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No answers have been written yet. They are added under
              Tutorial Articles in the admin and appear here straight away.
            </p>
          ) : matches.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nothing matches “{query}”. Try a different word, or write to
              support.
            </p>
          ) : (
            <div className="space-y-3">
              {byCategory.map(([category, items]) => (
                <div key={category}>
                  <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400 dark:text-slate-500 mb-1">
                    {category}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {items.map((a) => {
                      const open = openId === a.id;
                      return (
                        <div key={a.id}>
                          <button
                            type="button"
                            onClick={() => setOpenId(open ? null : a.id)}
                            aria-expanded={open}
                            className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                          >
                            <span className="text-xs font-medium text-slate-900 dark:text-white">
                              {a.title}
                            </span>
                            <Icon
                              icon={
                                open
                                  ? "heroicons:chevron-up"
                                  : "heroicons:chevron-down"
                              }
                              className="text-xs text-slate-400 shrink-0"
                            />
                          </button>
                          {open && (
                            <div className="px-3 pb-3 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                              {a.body}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Tutorials;
