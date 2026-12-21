"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BookOpen, Download, ExternalLink, FileJson, FileText, Search } from "lucide-react";
import { cn, formatDateTime } from "@/lib/utils";
import { useApi } from "@/lib/hooks";
import { copyText } from "@/lib/api";
import { useI18n } from "@/i18n/I18nProvider";
import { useToast } from "@/components/providers";
import { AppShell } from "@/components/shell/AppShell";
import { Button, EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel } from "@/components/ui";

interface DocMeta {
  slug: string;
  title: string;
  category: string;
  description: string;
  available: boolean;
}

interface DocContent extends DocMeta {
  content: string;
  updated_at: string;
}

function DocsContent() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const slug = searchParams.get("slug") || "ai-implementation";
  const [search, setSearch] = useState("");

  const list = useApi<{ items: DocMeta[] }>("/docs");
  const doc = useApi<DocContent>(`/docs/${encodeURIComponent(slug)}`);
  const items = list.data?.items ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((d) => d.title.toLowerCase().includes(q) || d.description.toLowerCase().includes(q) || d.category.toLowerCase().includes(q));
  }, [items, search]);

  const groups = useMemo(() => {
    const map = new Map<string, DocMeta[]>();
    filtered.forEach((d) => {
      const arr = map.get(d.category) ?? [];
      arr.push(d);
      map.set(d.category, arr);
    });
    return Array.from(map.entries());
  }, [filtered]);

  const openDoc = (nextSlug: string) => {
    router.push(`/owner/docs/?slug=${encodeURIComponent(nextSlug)}`);
  };

  const download = () => {
    if (!doc.data) return;
    const blob = new Blob([doc.data.content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${doc.data.slug}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const copy = async () => {
    if (!doc.data) return;
    if (await copyText(doc.data.content)) toast.success(t("common.copied"));
    else toast.error(t("error.copyFailed"));
  };

  return (
    <AppShell>
      <PageHeader
        title={t("docs.title")}
        subtitle={t("docs.subtitle")}
        actions={
          <a href="/api/v1/openapi.yaml" target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
            <FileJson size={14} /> {t("docs.openApi")} <ExternalLink size={12} />
          </a>
        }
      />

      <div className="mb-4 rounded-xl border border-line bg-white/[0.02] px-4 py-3 text-[0.7rem] leading-6 text-muted">
        <BookOpen size={14} className="me-1.5 inline text-accent" /> {t("docs.note")}
      </div>

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <aside className="panel h-fit overflow-hidden lg:sticky lg:top-20">
          <div className="border-b border-line p-3.5">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-faint" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("docs.searchPlaceholder")} className="input h-9! ps-8! text-xs" />
            </div>
          </div>
          <div className="scroll-thin max-h-[300px] overflow-y-auto p-2 lg:max-h-[calc(100vh-14rem)]">
            {list.loading && !list.data ? (
              <LoadingBlock />
            ) : groups.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-muted">{t("docs.noResults")}</p>
            ) : (
              groups.map(([category, docs]) => (
                <div key={category} className="mb-3">
                  <div className="px-2.5 pb-1 pt-1.5 text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-faint">{category}</div>
                  <div className="space-y-0.5">
                    {docs.map((d) => (
                      <button
                        key={d.slug}
                        type="button"
                        onClick={() => openDoc(d.slug)}
                        className={cn(
                          "flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition",
                          d.slug === slug ? "bg-accent/20 text-fg" : "text-muted hover:bg-white/5 hover:text-fg",
                        )}
                      >
                        <FileText size={13} className={cn("mt-0.5 shrink-0", d.slug === slug ? "text-accent" : "text-faint")} />
                        <span className="min-w-0">
                          <span className="block font-medium leading-5">{d.title}</span>
                          <span className="mt-0.5 line-clamp-2 block text-[0.64rem] leading-4 text-faint">{d.description}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>

        <div className="min-w-0">
          {doc.loading && !doc.data ? (
            <div className="panel"><LoadingBlock label={t("docs.loading")} /></div>
          ) : doc.error ? (
            <div className="panel">
              <EmptyState
                icon={BookOpen}
                title={doc.error.status === 404 ? t("docs.notFound") : t("error.loadFailed")}
                description={doc.error.message}
                action={<Button variant="secondary" onClick={() => openDoc("ai-implementation")}>{t("docs.aiGuide")}</Button>}
              />
            </div>
          ) : doc.data ? (
            <Panel
              title={
                <span className="flex flex-wrap items-center gap-2">
                  {doc.data.title}
                  <span className="rounded-md border border-line bg-white/[0.03] px-1.5 py-0.5 text-[0.62rem] font-normal text-muted">{doc.data.category}</span>
                </span>
              }
              description={`${doc.data.description} · ${formatDateTime(doc.data.updated_at, lang)}`}
              actions={
                <>
                  <Button size="sm" variant="secondary" icon={Download} onClick={download}>{t("docs.downloadMarkdown")}</Button>
                  <Button size="sm" variant="secondary" onClick={() => void copy()}>{t("docs.copyMarkdown")}</Button>
                </>
              }
            >
              <div dir="ltr" className="prose-arion scroll-thin max-h-[calc(100vh-15rem)] overflow-y-auto pe-2 text-start">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{doc.data.content}</ReactMarkdown>
              </div>
            </Panel>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}

export default function DocsPage() {
  return (
    <Suspense fallback={<AppShell><LoadingBlock /></AppShell>}>
      <DocsContent />
    </Suspense>
  );
}
