"use client";

import { useState, useTransition } from "react";
import { publishPreviewProduct } from "./actions";

const STATUS_LABEL: Record<string, { text: string; tone: string }> = {
  draft: { text: "草稿", tone: "bg-amber-400 text-black" },
  pending: { text: "待審閱", tone: "bg-amber-400 text-black" },
  future: { text: "已排程", tone: "bg-sky-400 text-black" },
  private: { text: "私人", tone: "bg-neutral-400 text-black" },
  publish: { text: "已發布", tone: "bg-emerald-400 text-black" },
};

const taipeiFormat = (iso: string) =>
  new Date(iso).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23", // hour12:false 在 zh-TW 會把午夜顯示成 24:00
  });

type Props = {
  id: number;
  exp: number;
  scope: "view" | "publish";
  sig: string;
  status: string;
  slug: string;
  /** 後台設定的未來發布時間（ISO） */
  scheduledAtGmt: string | null;
  editUrl: string;
};

/** "now"：立即上架；"schedule"：依後台發布日期排程 */
type PublishMode = "now" | "schedule";

export default function PreviewBar(props: Props) {
  const { scope, editUrl } = props;
  const [status, setStatus] = useState(props.status);
  const [slug, setSlug] = useState(props.slug);
  const [scheduledAt, setScheduledAt] = useState(props.scheduledAtGmt);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<PublishMode | null>(null);
  const [pending, startTransition] = useTransition();

  const label = STATUS_LABEL[status] || { text: status, tone: "bg-neutral-400 text-black" };
  const isPublished = status === "publish";
  const isScheduled = status === "future";
  const canPublish = scope === "publish" && !isPublished;
  const when = scheduledAt ? taipeiFormat(scheduledAt) : "";

  const message = isPublished
    ? "此商品已在前台上架"
    : isScheduled
      ? when
        ? `已排程：${when} 自動上架，在那之前客人看不到`
        : "已排程上架，在那之前客人看不到"
      : when
        ? `後台設定的上架時間為 ${when}；目前客人看不到`
        : "此畫面僅持有連結者可見，一般訪客看不到";

  // 可用的發布選項
  const options: { mode: PublishMode; text: string; confirmText: string }[] = [];
  if (canPublish) {
    if (isScheduled) {
      options.push({ mode: "now", text: "改為立即上架", confirmText: "確定現在就上架" });
    } else if (when) {
      options.push({ mode: "schedule", text: `排程上架（${when}）`, confirmText: `確定排程 ${when}` });
      options.push({ mode: "now", text: "立即上架", confirmText: "確定現在就上架" });
    } else {
      options.push({ mode: "schedule", text: "發布上架", confirmText: "確定立即上架" });
    }
  }

  const handlePublish = (mode: PublishMode) => {
    if (confirming !== mode) {
      setConfirming(mode);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await publishPreviewProduct({
        id: props.id,
        exp: props.exp,
        scope: props.scope,
        sig: props.sig,
        now: mode === "now",
      });
      setConfirming(null);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setStatus(res.status);
      setSlug(res.slug);
      setScheduledAt(res.status === "future" ? res.scheduledAtGmt : null);
    });
  };

  return (
    <>
      {/* 預留底部空間，避免蓋住頁尾內容 */}
      <div aria-hidden className="h-36 md:h-20" />

      <div
        role="region"
        aria-label="商品預覽列"
        className="fixed inset-x-0 bottom-0 z-[60] border-t border-white/10 bg-neutral-950/95 text-white backdrop-blur"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-3 md:flex-row md:flex-wrap md:items-center md:justify-between md:px-10">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="rounded-sm bg-white px-2 py-0.5 text-xs font-semibold tracking-wider text-black">
              PREVIEW
            </span>
            <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${label.tone}`}>
              {label.text}
            </span>
            <span className="text-white/70">{message}</span>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {scope === "publish" && (
              <a
                href={editUrl}
                className="rounded-sm border border-white/30 px-4 py-2 text-sm transition hover:bg-white/10"
              >
                回後台編輯
              </a>
            )}
            {isPublished && slug && (
              <a
                href={`/products/${slug}`}
                className="rounded-sm bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-white/90"
              >
                查看正式頁面
              </a>
            )}
            {confirming && !pending && (
              <button
                type="button"
                onClick={() => setConfirming(null)}
                className="px-3 py-2 text-sm text-white/70 hover:text-white"
              >
                取消
              </button>
            )}
            {options.map((opt) => {
              const active = confirming === opt.mode;
              if (confirming && !active) return null;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => handlePublish(opt.mode)}
                  disabled={pending}
                  className={`rounded-sm px-4 py-2 text-sm font-medium transition disabled:opacity-60 ${
                    active
                      ? "bg-emerald-400 text-black hover:bg-emerald-300"
                      : "bg-white text-black hover:bg-white/90"
                  }`}
                >
                  {pending && active ? "處理中…" : active ? opt.confirmText : opt.text}
                </button>
              );
            })}
          </div>

          {error && <p className="text-sm text-red-300 md:basis-full">{error}</p>}
        </div>
      </div>
    </>
  );
}
