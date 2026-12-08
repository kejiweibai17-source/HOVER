"use server";

import { revalidatePath } from "next/cache";
import { verifyPreviewToken } from "@/lib/productPreview";
import { publishProductById, type PublishProductResult } from "@/lib/woo";

/**
 * 預覽列「發布」：重新驗證簽章，僅 scope=publish 的連結可用
 * now=true 立即上架；false 依後台發布日期（未來日期 → 排程）
 */
export async function publishPreviewProduct(input: {
  id: number;
  exp: number;
  scope: string;
  sig: string;
  now: boolean;
}): Promise<PublishProductResult> {
  const verified = verifyPreviewToken(input);
  if (!verified.ok) {
    return {
      ok: false,
      message:
        verified.reason === "expired"
          ? "預覽連結已過期，請回後台重新按「預覽」。"
          : "預覽連結無效，無法發布。",
    };
  }
  if (verified.token.scope !== "publish") {
    return { ok: false, message: "這是唯讀連結，無法發布。" };
  }

  const result = await publishProductById(verified.token.id, { now: input.now });

  // 已上架才需要刷新前台 ISR；排程商品到時間由 WP 轉為上架，前台 60 秒內同步
  if (result.ok && result.status === "publish") {
    if (result.slug) revalidatePath(`/products/${result.slug}`);
    revalidatePath("/products");
    revalidatePath("/");
  }
  return result;
}
