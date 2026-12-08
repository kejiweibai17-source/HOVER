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
    hour12: false,
  });

type Props = {
  id: number;
  exp: number;
  scope: "view" | "publish";
  sig: string;
  status: string;
  slug: string;
  scheduledAtGmt: string | null;
  editUrl: string;
};

export default function PreviewBar(props: Props) {
  const { scope, editUrl, scheduledAtGmt } = props;
  const [status, setStatus] = useState(props.status);
  const [slug, setSlug] = useState(props.slug);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  const label = STATUS_LABEL[status] || { text: status, tone: "bg-neutral-400 text-black" };
  const isPublished = status === "publish";
  const canPublish = scope === "publish" && !isPublished;

  const handlePublish = () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await publishPreviewProduct({
        id: props.id,
        exp: props.exp,
        scope: props.scope,
        sig: props.sig,
      });
      setConfirming(false);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setStatus("publish");
      setSlug(res.slug);
    });
  };

  return (
    <>
      {/* 預留底部空間，避免蓋住頁尾內容 */}
      <div aria-hidden className="h-28 md:h-20" />

      <div
        role="region"
        aria-label="商品預覽列"
        className="fixed inset-x-0 bottom-0 z-[60] border-t border-white/10 bg-neutral-950/95 text-white backdrop-blur"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between md:px-10">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="rounded-sm bg-white px-2 py-0.5 text-xs font-semibold tracking-wider text-black">
              PREVIEW
            </span>
            <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${label.tone}`}>
              {label.text}
            </span>
            <span className="text-white/70">
              {isPublished
                ? "此商品已在前台上架"
                : status === "future" && scheduledAtGmt
                  ? `預定 ${taipeiFormat(scheduledAtGmt)} 自動上架，目前訪客看不到`
                  : "此畫面僅持有連結者可見，一般訪客看不到"}
            </span>
            {scope === "view" && !isPublished && (
              <span className="text-white/50">· 唯讀分享連結</span>
            )}
          </div>

          {error && (
            <p className="text-sm text-red-300 md:order-last md:basis-full">{error}</p>
          )}

          <div className="flex shrink-0 items-center gap-2">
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
            {canPublish && (
              <>
                {confirming && !pending && (
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="px-3 py-2 text-sm text-white/70 hover:text-white"
                  >
                    取消
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePublish}
                  disabled={pending}
                  className={`rounded-sm px-4 py-2 text-sm font-medium transition disabled:opacity-60 ${
                    confirming
                      ? "bg-emerald-400 text-black hover:bg-emerald-300"
                      : "bg-white text-black hover:bg-white/90"
                  }`}
                >
                  {pending ? "發布中…" : confirming ? "確定立即上架" : "發布上架"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
