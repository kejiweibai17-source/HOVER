"use server";

import { revalidatePath } from "next/cache";
import { verifyPreviewToken } from "@/lib/productPreview";
import { publishProductById } from "@/lib/woo";

export type PublishResult =
  | { ok: true; slug: string }
  | { ok: false; message: string };

/** 預覽列「發布上架」：重新驗證簽章，僅 scope=publish 的連結可用 */
export async function publishPreviewProduct(input: {
  id: number;
  exp: number;
  scope: string;
  sig: string;
}): Promise<PublishResult> {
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
    return { ok: false, message: "這是唯讀分享連結，無法發布。" };
  }

  const result = await publishProductById(verified.token.id);
  if (!result.ok) return result;

  // 商品頁、列表、首頁都有 ISR，發布後立即刷新
  if (result.slug) revalidatePath(`/products/${result.slug}`);
  revalidatePath("/products");
  revalidatePath("/");
  return result;
}
