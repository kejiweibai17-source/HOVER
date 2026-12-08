import "server-only";

import { createHmac, timingSafeEqual } from "crypto";

/**
 * 商品前台預覽（草稿／待審／排程商品）
 *
 * WordPress 後台（hover-product-preview.php）用同一把密鑰簽出連結：
 *   /product-preview/<id>?exp=<unix 秒>&scope=<view|publish>&sig=<hex>
 *   sig = HMAC-SHA256( "product-preview|<id>|<exp>|<scope>", PRODUCT_PREVIEW_SECRET )
 *
 * - scope=publish：後台編輯者用，預覽列會出現「發布上架」（預設 2 小時有效）
 * - scope=view   ：唯讀分享連結（給主管／客戶確認用，預設 7 天有效）
 *
 * 環境變數：PRODUCT_PREVIEW_SECRET（Vercel 與 wp-config.php 的 HOVER_PREVIEW_SECRET 必須相同）
 */

export type PreviewScope = "view" | "publish";

export type PreviewToken = {
  id: number;
  exp: number;
  scope: PreviewScope;
  sig: string;
};

export type PreviewVerifyResult =
  | { ok: true; token: PreviewToken }
  | { ok: false; reason: "missing-secret" | "invalid" | "expired" };

function getSecret(): string {
  return String(process.env.PRODUCT_PREVIEW_SECRET || "").trim();
}

function sign(id: number, exp: number, scope: PreviewScope, secret: string) {
  return createHmac("sha256", secret)
    .update(`product-preview|${id}|${exp}|${scope}`)
    .digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || !/^[0-9a-f]+$/i.test(a)) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

export function verifyPreviewToken(input: {
  id: unknown;
  exp: unknown;
  scope: unknown;
  sig: unknown;
}): PreviewVerifyResult {
  const secret = getSecret();
  if (!secret) return { ok: false, reason: "missing-secret" };

  const id = Number(input.id);
  const exp = Number(input.exp);
  const scope = input.scope === "publish" ? "publish" : input.scope === "view" ? "view" : null;
  const sig = String(input.sig || "").toLowerCase();

  if (!Number.isInteger(id) || id <= 0) return { ok: false, reason: "invalid" };
  if (!Number.isInteger(exp) || exp <= 0) return { ok: false, reason: "invalid" };
  if (!scope || !sig) return { ok: false, reason: "invalid" };

  if (!safeEqualHex(sig, sign(id, exp, scope, secret))) {
    return { ok: false, reason: "invalid" };
  }
  if (exp * 1000 < Date.now()) return { ok: false, reason: "expired" };

  return { ok: true, token: { id, exp, scope, sig } };
}
