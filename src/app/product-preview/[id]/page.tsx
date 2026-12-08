import type { Metadata } from "next";
import ProductClient from "@/app/products/[slug]/Client";
import { verifyPreviewToken } from "@/lib/productPreview";
import { fetchProductByIdForPreview } from "@/lib/woo";
import { toProductClientProps } from "@/lib/productClientProps";
import PreviewBar from "./PreviewBar";

/**
 * 商品前台預覽（WP 後台「預覽」按鈕導過來）
 * /product-preview/<id>?exp=…&scope=view|publish&sig=…
 * 簽章規則見 src/lib/productPreview.ts
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "商品預覽｜HOVER",
  robots: { index: false, follow: false, nocache: true },
};

type PageProps = {
  params: { id: string };
  searchParams: Record<string, string | string[] | undefined>;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function PreviewMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center px-6 py-24 text-center">
      <p className="mb-3 text-xs font-semibold tracking-[0.2em] text-neutral-400">PREVIEW</p>
      <h1 className="mb-3 text-xl font-medium text-neutral-900">{title}</h1>
      <p className="text-sm leading-relaxed text-neutral-500">{body}</p>
    </div>
  );
}

export default async function ProductPreviewPage({ params, searchParams }: PageProps) {
  const verified = verifyPreviewToken({
    id: params.id,
    exp: first(searchParams.exp),
    scope: first(searchParams.scope),
    sig: first(searchParams.sig),
  });

  if (!verified.ok) {
    const copy = {
      "missing-secret": {
        title: "預覽功能尚未設定",
        body: "前台缺少 PRODUCT_PREVIEW_SECRET 環境變數，請聯絡網站管理員。",
      },
      expired: {
        title: "預覽連結已過期",
        body: "請回到 WordPress 後台的商品編輯頁，重新按「前台預覽」取得新連結。",
      },
      invalid: {
        title: "預覽連結無效",
        body: "連結可能不完整或已被修改，請回到後台重新產生預覽連結。",
      },
    }[verified.reason];
    return <PreviewMessage {...copy} />;
  }

  const { token } = verified;
  const data = await fetchProductByIdForPreview(token.id).catch((error) => {
    console.error("[product-preview] 讀取失敗：", error);
    return null;
  });

  if (!data) {
    return (
      <PreviewMessage
        title="找不到這個商品"
        body="商品可能已被移到垃圾桶或刪除，或後台暫時無法連線，請稍後再試。"
      />
    );
  }

  return (
    <>
      <ProductClient preview product={toProductClientProps(data.product)} />
      <PreviewBar
        id={token.id}
        exp={token.exp}
        scope={token.scope}
        sig={token.sig}
        status={data.status}
        slug={data.product.slug || ""}
        scheduledAtGmt={data.scheduledAtGmt}
        editUrl={data.editUrl}
      />
    </>
  );
}
