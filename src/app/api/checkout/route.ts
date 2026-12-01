// app/api/checkout/route.ts
import { NextResponse } from "next/server";
import crypto from "crypto";
import { signLinePayConfirm } from "@/lib/linepaySign";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth-options";
import {
  calcMemberDiscountAmount,
  computeMembership,
  mapWcOrdersToLite,
} from "@/lib/membership";
import {
  buildMasterCouponUsedMeta,
  fetchCustomerMembership,
  isMasterCouponCode,
  validateMasterCouponForMeta,
} from "@/lib/masterCoupons";
import { checkCartStock } from "@/lib/validateCartStock";
import { resolveWooPrices } from "@/lib/productPricing";
import {
  cartQualifiesForProductFreeShipping,
  fetchShippingSettings,
  shippingFeeFor,
} from "@/lib/shippingDefaults";
import { generateCheckMacValue, getEcpayDate } from "@/lib/ecpay";
import {
  assertEcpayPaymentConfigured,
  getEcpayPaymentCheckoutUrl,
  getEcpayPaymentCredentials,
} from "@/lib/ecpayEnv";
import {
  evaluatePromotions,
  findPromotionVariant,
  isPoolVariantInStock,
  pickRandomGiftVariation,
  promotionLinePrice,
  promotionPool,
  promotionProductBaseName,
  type EvaluatedPromotion,
} from "@/lib/promotions";
import {
  invoiceMetaEntries,
  validateInvoicePreference,
  type InvoicePreference,
} from "@/lib/ecpay-invoice";
import { getMemberSession } from "@/lib/memberSession";
import { readRefFromCookieHeader } from "@/lib/affiliate";

export const runtime = "nodejs";

const BASE = process.env.WC_API_BASE!;
const CK = process.env.WC_CONSUMER_KEY!;
const CS = process.env.WC_CONSUMER_SECRET!;

const {
  merchantId: MERCHANT_ID,
  hashKey: HASH_KEY,
  hashIv: HASH_IV,
} = getEcpayPaymentCredentials();
const ECPAY_URL = getEcpayPaymentCheckoutUrl(); 

const LINEPAY_CHANNEL_ID = process.env.LINEPAY_CHANNEL_ID!;
const LINEPAY_CHANNEL_SECRET = process.env.LINEPAY_CHANNEL_SECRET!;
const LINEPAY_BASE_URL = process.env.LINEPAY_BASE_URL || "https://api-pay.line.me"; 

interface CartItem {
  wcProductId: number;
  wcVariationId?: number;
  qty: number;
  price: number;
  title: string;
  name?: string;
  id?: string | number;
  onSale?: boolean;
  /** 購物袋規格（例：{ 顏色: "酒紅", 尺寸: "M" }），寫入訂單 meta 供信件顯示 */
  options?: Record<string, string>;
}
interface ContactInfo { email: string; }
interface AddressInfo { firstName: string; lastName: string; line1: string; phone: string; storeId?: string; storeName?: string; storeAddr?: string; }
interface RequestBody {
  items: CartItem[];
  contact: ContactInfo;
  addr: AddressInfo;
  total: number;
  shipMethod: string;
  payMethod?: string;
  coupon?: { code: string; amount: number } | string | null;
  memberDiscount?: number;
  invoice?: InvoicePreference | null;
  promotions?: Array<{
    id: string;
    qty?: number;
    productId?: number;
    variationId?: number;
  }>;
}

type PromotionOrderLine = {
  promotion: EvaluatedPromotion;
  qty: number;
  price: number;
  wcProductId: number;
  wcVariationId?: number;
  title: string;
  name?: string;
  sku?: string;
  sizeLabel?: string;
  colorLabel?: string;
};

type LineSpec = { size: string; color: string };

function pickOptionValue(
  options: Record<string, string> | undefined,
  pattern: RegExp,
): string {
  if (!options || typeof options !== "object") return "";
  for (const [key, value] of Object.entries(options)) {
    const text = String(value || "").trim();
    if (text && pattern.test(String(key || ""))) return text;
  }
  return "";
}

/** 從品名尾段推測規格（例：「經典 T - M, 酒紅」） */
function parseSpecFromTitle(title: string): LineSpec {
  const raw = String(title || "").trim();
  const match = raw.match(/\s[-–—]\s*(.+)$/);
  if (!match) return { size: "", color: "" };
  const parts = match[1]
    .split(/[,，_／/|｜]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) return { size: parts[0], color: parts[1] };
  if (parts.length === 1) {
    if (/^(XXS|XS|S|M|L|XL|XXL|2XL|3XL|F|\d+)$/i.test(parts[0])) {
      return { size: parts[0], color: "" };
    }
    return { size: "", color: parts[0] };
  }
  return { size: "", color: "" };
}

function extractSpecFromWcProduct(product: any): LineSpec {
  let size = "";
  let color = "";
  const attrs = Array.isArray(product?.attributes) ? product.attributes : [];
  for (const attr of attrs) {
    const name = String(attr?.name || attr?.slug || "");
    const option = String(
      attr?.option ||
        (Array.isArray(attr?.options) ? attr.options[0] : "") ||
        "",
    ).trim();
    if (!option) continue;
    if (!size && /尺寸|size/i.test(name)) size = option;
    if (!color && /顏色|color|colour/i.test(name)) color = option;
  }
  const meta = Array.isArray(product?.meta_data) ? product.meta_data : [];
  if (!color) {
    const hoverColor = meta.find(
      (entry: any) => String(entry?.key || "") === "hover_product_color",
    )?.value;
    const text = String(hoverColor || "").trim();
    if (text) color = text;
  }
  return { size, color };
}

function looksLikeSizeToken(value: string): boolean {
  return /^(XXS|XS|S|M|L|XL|XXL|2XL|3XL|F)$/i.test(String(value || "").trim());
}

/** 拆開「F／白」「F / 11」這類混在 sizeLabel 的字串 */
function sanitizeLineSpec(sizeRaw: string, colorRaw: string): LineSpec {
  const tokens = `${sizeRaw}｜${colorRaw}`
    .split(/\s*[\/／|,，|｜]\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !/^顏色隨機出貨$/i.test(part));
  let size = "";
  let color = "";
  for (const token of tokens) {
    if (looksLikeSizeToken(token)) {
      if (!size) size = token.toUpperCase() === "F" ? "F" : token;
      continue;
    }
    if (!color) color = token;
  }
  if (!size) {
    const first = String(sizeRaw || "")
      .split(/\s*[\/／|,，|｜]\s*/)
      .map((part) => part.trim())
      .find(Boolean);
    if (first && first !== color) size = first;
  }
  return { size, color };
}

function resolveLineSpec(input: {
  options?: Record<string, string>;
  title?: string;
  wcSize?: string;
  wcColor?: string;
  sizeLabel?: string;
  colorLabel?: string;
}): LineSpec {
  const fromTitle = parseSpecFromTitle(String(input.title || ""));
  const size =
    pickOptionValue(input.options, /尺寸|size/i) ||
    String(input.sizeLabel || "").trim() ||
    String(input.wcSize || "").trim() ||
    fromTitle.size;
  const color =
    pickOptionValue(input.options, /顏色|color|colour/i) ||
    String(input.colorLabel || "").trim() ||
    String(input.wcColor || "").trim() ||
    fromTitle.color;
  return sanitizeLineSpec(size, color);
}

/** 訂單 line item 可見 meta（信件 hoet_item_options 讀 尺寸／顏色） */
function buildVariantDisplayMeta(
  spec: LineSpec,
  options?: { hideColor?: boolean },
): Array<{ key: string; value: string }> {
  const meta: Array<{ key: string; value: string }> = [];
  const cleaned = sanitizeLineSpec(spec.size, options?.hideColor ? "" : spec.color);
  if (cleaned.size) {
    meta.push({ key: "尺寸", value: cleaned.size });
    meta.push({ key: "_hover_size", value: cleaned.size });
  }
  if (!options?.hideColor && cleaned.color) {
    meta.push({ key: "顏色", value: cleaned.color });
    meta.push({ key: "_hover_color", value: cleaned.color });
  }
  return meta;
}

async function fetchProductPricing(
  auth: string,
  productId: number,
  variationId?: number,
): Promise<{
  price: number;
  regularPrice: number;
  onSale: boolean;
  size: string;
  color: string;
} | null> {
  try {
    const root = BASE.replace(/\/$/, "");
    const url =
      variationId && variationId > 0
        ? `${root}/wp-json/wc/v3/products/${productId}/variations/${variationId}`
        : `${root}/wp-json/wc/v3/products/${productId}`;
    const res = await fetch(url, {
      headers: { Authorization: auth },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const product = await res.json();
    // 與前台同一套價格判斷（促銷日期優先、過期特價一律還原原價）
    const resolved = resolveWooPrices(product);
    const price = resolved.price;
    if (!Number.isFinite(price) || price < 0) return null;
    const spec = extractSpecFromWcProduct(product);
    // 變體常只有尺寸屬性；顏色在父商品 hover_product_color
    if (!spec.color && variationId && variationId > 0) {
      try {
        const parentRes = await fetch(
          `${root}/wp-json/wc/v3/products/${productId}`,
          { headers: { Authorization: auth }, cache: "no-store" },
        );
        if (parentRes.ok) {
          const parent = await parentRes.json();
          const parentSpec = extractSpecFromWcProduct(parent);
          if (parentSpec.color) spec.color = parentSpec.color;
        }
      } catch {
        // ignore parent lookup failures
      }
    }
    const regularPrice =
      resolved.regularPrice > price ? resolved.regularPrice : price;
    return {
      price,
      regularPrice,
      onSale: resolved.salePrice != null,
      size: spec.size,
      color: spec.color,
    };
  } catch {
    return null;
  }
}

/** 折扣碼用量 +1（訂單以 fee_line 套用精確折抵，不走 WC coupon_lines 重算） */
async function bumpCouponUsage(auth: string, code: string, email: string) {
  try {
    const res = await fetch(
      `${BASE.replace(/\/$/, "")}/wp-json/wc/v3/coupons?code=${encodeURIComponent(code)}`,
      { headers: { Authorization: auth }, cache: "no-store" },
    );
    if (!res.ok) return;
    const arr = await res.json();
    if (!Array.isArray(arr) || !arr[0]?.id) return;
    const coupon = arr[0];
    const usedBy = Array.isArray(coupon.used_by) ? [...coupon.used_by] : [];
    const emailLc = email.trim().toLowerCase();
    if (emailLc && !usedBy.map((e: string) => String(e).toLowerCase()).includes(emailLc)) {
      usedBy.push(emailLc);
    }
    await fetch(`${BASE.replace(/\/$/, "")}/wp-json/wc/v3/coupons/${coupon.id}`, {
      method: "PUT",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        usage_count: (Number(coupon.usage_count) || 0) + 1,
        used_by: usedBy,
      }),
    });
  } catch (e) {
    console.error("bumpCouponUsage failed:", e);
  }
}

async function markMasterCouponUsed(
  auth: string,
  customerId: number,
  code: string,
) {
  if (!customerId || !isMasterCouponCode(code)) return;
  try {
    const updates = buildMasterCouponUsedMeta(code);
    if (!updates.length) return;
    await fetch(`${BASE.replace(/\/$/, "")}/wp-json/wc/v3/customers/${customerId}`, {
      method: "PUT",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({ meta_data: updates }),
    });
  } catch (e) {
    console.error("markMasterCouponUsed failed:", e);
  }
}

function isPartnerCouponOnServer(coupon: any): boolean {
  if (!coupon || !Array.isArray(coupon.meta_data)) return false;
  for (const m of coupon.meta_data) {
    const key = String(m?.key || "");
    const val = String(m?.value ?? "").trim().toLowerCase();
    if (key === "hover_coupon_kind" && val === "kol") return true;
    if (key === "hover_kol_code" && val !== "") return true;
  }
  return false;
}

async function validateCouponOnServer(
  auth: string,
  code: string,
  email: string,
  subtotalAfterMember: number,
  hasSaleItems = false,
  customerId = 0,
  originalSubtotal?: number,
  saleSubtotal?: number,
): Promise<{ amount: number; code: string; isPartner: boolean; basis?: "original" | "sale" } | null> {
  const res = await fetch(
    `${BASE.replace(/\/$/, "")}/wp-json/wc/v3/coupons?code=${encodeURIComponent(code)}`,
    { headers: { Authorization: auth }, cache: "no-store" },
  );
  if (!res.ok) return null;
  const arr = await res.json();
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const coupon = arr[0];

  if (isMasterCouponCode(code)) {
    if (!customerId) return null;
    const { meta, membership } = await fetchCustomerMembership(
      BASE,
      auth,
      customerId,
    );
    const eligibility = validateMasterCouponForMeta(code, meta, membership, {
      loggedIn: true,
    });
    if (!eligibility.valid) return null;
    // 會員折扣可與 1 張優惠券併用

    const minAmount = Number(coupon.minimum_amount || 0);
    if (minAmount > 0 && subtotalAfterMember < minAmount) return null;

    const type = String(coupon.discount_type || "fixed_cart");
    const amount = Number(coupon.amount || 0);
    let discount = 0;
    if (type === "percent") discount = Math.round(subtotalAfterMember * (amount / 100));
    else if (type === "fixed_cart" || type === "fixed_product") {
      discount = Math.min(amount, subtotalAfterMember);
    }
    if (discount <= 0) return null;
    return { amount: discount, code: String(coupon.code || code), isPartner: false };
  }

  const partner = isPartnerCouponOnServer(coupon);
  // 合作夥伴專屬優惠以商品原價計算（不與官網活動價疊加），不受 exclude_sale_items 阻擋
  if (!partner && coupon.exclude_sale_items && hasSaleItems) return null;
  if (coupon.date_expires && new Date(coupon.date_expires).getTime() < Date.now()) return null;

  const usageLimit = Number(coupon.usage_limit || 0);
  const usageCount = Number(coupon.usage_count || 0);
  if (usageLimit > 0 && usageCount >= usageLimit) return null;

  const minAmount = Number(coupon.minimum_amount || 0);
  if (minAmount > 0 && subtotalAfterMember < minAmount) return null;

  const emails: string[] = Array.isArray(coupon.email_restrictions)
    ? coupon.email_restrictions.map((e: string) => String(e).toLowerCase())
    : [];
  if (emails.length > 0 && !emails.includes(email.trim().toLowerCase())) return null;

  const type = String(coupon.discount_type || "fixed_cart");
  const amount = Number(coupon.amount || 0);
  if (partner) {
    // 方案 B：與 validate-coupon 相同規則（以商品原價為基準）
    const safeSale = Math.max(0, saleSubtotal ?? subtotalAfterMember);
    const safeOrig = Math.max(safeSale, originalSubtotal ?? safeSale);
    const memberDisc = Math.max(0, safeSale - subtotalAfterMember);
    const originalBase = Math.max(0, safeOrig - memberDisc);
    let rawDiscount = 0;
    if (type === "percent") rawDiscount = Math.round(originalBase * (amount / 100));
    else if (type === "fixed_cart" || type === "fixed_product") {
      rawDiscount = Math.min(amount, originalBase);
    }
    if (rawDiscount <= 0) return null;
    const storeDiscountDropped = Math.max(0, safeOrig - safeSale);
    const partnerBetter = rawDiscount > storeDiscountDropped;
    return {
      amount: partnerBetter ? Math.min(rawDiscount, originalBase) : 0,
      code: String(coupon.code || code).trim().toUpperCase(),
      isPartner: true,
      basis: partnerBetter ? "original" : "sale",
    };
  }

  let discount = 0;
  if (type === "percent") discount = Math.round(subtotalAfterMember * (amount / 100));
  else if (type === "fixed_cart" || type === "fixed_product") {
    discount = Math.min(amount, subtotalAfterMember);
  }
  if (discount <= 0) return null;
  return { amount: discount, code: String(coupon.code || code), isPartner: false };
}

function toTwdInt(value: unknown): number {
  const n = Math.round(Number(String(value ?? "").replace(/,/g, "").replace(/[^\d.-]/g, "")));
  return Number.isFinite(n) ? n : NaN;
}

/** 官網 payMethod → 綠界 ChoosePayment（禁止 ALL，避免付款頁帶入其他方式） */
function resolveEcpayChoosePayment(
  payMethod?: string,
): "Credit" | "ATM" | null {
  if (payMethod === "card") return "Credit";
  if (payMethod === "atm") return "ATM";
  return null;
}

/**
 * 指定 ChoosePayment 時，綠界仍可能連動顯示的項目（以 IgnorePayment 排除）。
 * - Credit：2025/4/1 起會同步顯示 Apple Pay → 帶 ApplePay
 * - 勿傳 DeviceSource=gwpay，避免導向綠界Pay APP 流程
 */
function buildEcpayIgnorePayment(
  choosePayment: "Credit" | "ATM",
): string | undefined {
  const hide: string[] = [];
  if (choosePayment === "Credit") {
    hide.push("ApplePay", "GooglePay");
  }
  return hide.length > 0 ? hide.join("#") : undefined;
}

function basicAuth(): string | undefined {
  if (!CK || !CS) return undefined;
  return "Basic " + Buffer.from(`${CK}:${CS}`).toString("base64");
}

function escapeHtmlAttr(v: string | number): string {
  return String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function generateLinePaySignature(uri: string, requestBody: string, nonce: string): string {
  const message = `${LINEPAY_CHANNEL_SECRET}${uri}${requestBody}${nonce}`;
  return crypto.createHmac("sha256", LINEPAY_CHANNEL_SECRET).update(message).digest("base64");
}

export async function POST(req: Request) {
  try {
    const auth = basicAuth();
    const ecpayCfgErr = assertEcpayPaymentConfigured();
    if (ecpayCfgErr || !auth || !BASE) {
      return NextResponse.json(
        { ok: false, message: ecpayCfgErr || "Server Config Error" },
        { status: 500 },
      );
    }

    const member = await getMemberSession();
    if (!member) {
      return NextResponse.json(
        { ok: false, message: "請先登入會員再結帳。" },
        { status: 401 },
      );
    }
    const session = await getServerSession(authOptions);
    let loggedInCustomerId = member.customerId || (session as any)?.customerId || 0;
    const memberEmail = member.email || String(session?.user?.email || "").trim();

    const body: RequestBody = await req.json();
    const { items, contact, addr, total, shipMethod, payMethod, memberDiscount } = body;
    let couponInput = body.coupon;
    if (typeof couponInput === "string") {
      couponInput = couponInput ? { code: couponInput, amount: 0 } : null;
    }
    const coupon = couponInput && typeof couponInput === "object" ? couponInput : null;

    const invoiceCheck = validateInvoicePreference(body.invoice || { type: "cloud" });
    if (!invoiceCheck.ok) {
      return NextResponse.json({ ok: false, message: invoiceCheck.message }, { status: 400 });
    }
    const invoicePref = invoiceCheck.value;

    // ============================================================================
    // 🛡️ 後端計價防護網 (平衡版：嚴格驗算數學邏輯，完美相容 WooCommerce 變體與外掛)
    // ============================================================================
    let calculatedSubtotal = 0;
    let regularSubtotal = 0;
    let originalSubtotal = 0;
    const resolvedBaseLines: Array<{
      item: CartItem;
      unit: number;
      qty: number;
      line: number;
      regularLine: number;
      spec: LineSpec;
    }> = [];
    for (const item of items) {
      // 確保至少有傳入 ID
      if (!item.wcProductId && !item.id) {
        return NextResponse.json({ ok: false, message: "商品資料異常" }, { status: 400 });
      }
      const claimedUnit = toTwdInt(item.price);
      const qty = Math.max(1, Math.round(Number(item.qty) || 0));
      if (!Number.isFinite(claimedUnit) || claimedUnit < 0 || !Number.isFinite(qty)) {
        return NextResponse.json({ ok: false, message: "商品金額異常" }, { status: 400 });
      }
      const productId = Number(item.wcProductId || item.id);
      const variationId = Number(item.wcVariationId) || 0;
      const current = await fetchProductPricing(
        auth,
        productId,
        variationId || undefined,
      );
      if (!current) {
        return NextResponse.json(
          { ok: false, message: "無法取得最新商品價格，請稍後再試。" },
          { status: 503 },
        );
      }
      if (Math.abs(current.price - claimedUnit) > 1) {
        return NextResponse.json(
          { ok: false, message: "商品價格已更新，請重新整理購物袋。" },
          { status: 409 },
        );
      }
      const unit = current.price;
      const lineTotal = unit * qty;
      calculatedSubtotal += lineTotal;
      originalSubtotal += current.regularPrice * qty;
      if (!current.onSale) regularSubtotal += lineTotal;
      const spec = resolveLineSpec({
        options: item.options,
        title: item.title || item.name || "",
        wcSize: current.size,
        wcColor: current.color,
      });
      resolvedBaseLines.push({
        item,
        unit,
        qty,
        line: lineTotal,
        regularLine: current.regularPrice * qty,
        spec,
      });
    }

    const requestedPromotions = Array.isArray(body.promotions)
      ? body.promotions.slice(0, 20)
      : [];
    const promotionLines: PromotionOrderLine[] = [];
    if (requestedPromotions.length > 0) {
      if (!auth || !BASE) {
        return NextResponse.json(
          { ok: false, message: "促銷活動暫時無法驗證" },
          { status: 503 },
        );
      }
      const duplicateIds = new Set<string>();
      for (const selected of requestedPromotions) {
        const id = String(selected?.id || "").trim();
        if (!id || duplicateIds.has(id)) {
          return NextResponse.json(
            { ok: false, message: "促銷活動資料異常，請重新整理頁面。" },
            { status: 400 },
          );
        }
        duplicateIds.add(id);
      }
      const evaluated = await evaluatePromotions(items, auth, {
        cache: "no-store",
      });
      const selectedRules = requestedPromotions.map((selected) => ({
        selected,
        promotion: evaluated.find(
          (promotion) => promotion.id === String(selected.id),
        ),
      }));
      if (
        selectedRules.some(
          ({ promotion }) => !promotion || !promotion.eligible,
        )
      ) {
        return NextResponse.json(
          { ok: false, message: "購物袋已不符合活動條件，請重新選擇優惠。" },
          { status: 409 },
        );
      }
      if (
        selectedRules.length > 1 &&
        selectedRules.some(({ promotion }) => !promotion?.stackable)
      ) {
        return NextResponse.json(
          { ok: false, message: "此活動不可與其他滿額贈或加價購同時使用。" },
          { status: 409 },
        );
      }
      for (const { selected, promotion } of selectedRules) {
        if (!promotion) continue;
        const requestedQty = Math.max(
          1,
          Math.round(Number(selected.qty) || 1),
        );
        const qty =
          promotion.type === "gift"
            ? promotion.rewardQty
            : Math.min(requestedQty, promotion.limitQty);
        if (
          (promotion.type === "gift" && requestedQty !== promotion.rewardQty) ||
          (promotion.type === "addon" && requestedQty > promotion.limitQty)
        ) {
          return NextResponse.json(
            { ok: false, message: "活動商品數量不正確，請重新整理頁面。" },
            { status: 409 },
          );
        }

        let wcProductId = promotion.product.productId;
        let wcVariationId = promotion.product.variationId || undefined;
        let title = promotion.product.name;
        let sku = String(promotion.product.sku || "");
        let sizeLabel = String(promotion.product.sizeLabel || "").trim();
        let colorLabel = String(promotion.product.colorLabel || "").trim();

        if (promotion.type === "gift" && promotion.randomColor) {
          const picked = pickRandomGiftVariation(
            promotion,
            [...items, ...promotionLines],
            qty,
          );
          if (!picked?.productId) {
            return NextResponse.json(
              {
                ok: false,
                message: `「${promotion.product.name}」已贈完，請取消該優惠後再結帳。`,
              },
              { status: 409 },
            );
          }
          wcProductId = picked.productId;
          wcVariationId = picked.variationId || undefined;
          // 隨機色活動的 product.name 是前台規格行（如「F｜顏色隨機出貨」），品名需取自贈品池商品
          title =
            promotionProductBaseName(picked.name) ||
            promotionProductBaseName(promotionPool(promotion)[0]?.name) ||
            "滿額贈品";
          sku = String(picked.sku || "");
          sizeLabel = String(picked.sizeLabel || "").trim();
          colorLabel = String(picked.colorLabel || "").trim();
        } else if (promotion.type === "addon") {
          const chosen = findPromotionVariant(
            promotion,
            Number(selected.productId) || undefined,
            Number(selected.variationId) || undefined,
          );
          if (
            !chosen?.productId ||
            !isPoolVariantInStock(chosen, [...items, ...promotionLines], qty)
          ) {
            return NextResponse.json(
              {
                ok: false,
                message: `「${promotion.name}」所選規格庫存不足或已售完，請重新選擇。`,
              },
              { status: 409 },
            );
          }
          wcProductId = chosen.productId;
          wcVariationId = chosen.variationId || undefined;
          title = chosen.name;
          sku = String(chosen.sku || "");
          sizeLabel = String(chosen.sizeLabel || "").trim();
          colorLabel = String(chosen.colorLabel || "").trim();
        }

        promotionLines.push({
          promotion,
          qty,
          price: promotionLinePrice(promotion),
          wcProductId,
          wcVariationId,
          title,
          sku,
          sizeLabel,
          colorLabel,
        });
      }
    }

    // 基本商品與活動商品合併驗證，避免同一 SKU 分開計算而超賣。
    if (auth && BASE && items?.length) {
      const paidStock = await checkCartStock(BASE, auth, items);
      if (!paidStock.ok) {
        return NextResponse.json(
          { ok: false, message: paidStock.message || "庫存不足" },
          { status: 409 },
        );
      }
      if (promotionLines.length) {
        const stockCheck = await checkCartStock(BASE, auth, [
          ...items,
          ...promotionLines,
        ]);
        if (!stockCheck.ok) {
          const failed = stockCheck.results.find((row) => !row.ok);
          const paid = failed
            ? paidStock.results.find(
                (row) =>
                  row.productId === failed.productId &&
                  (row.variationId || 0) === (failed.variationId || 0),
              )
            : undefined;
          const paidQty = paid?.requestedQty || 0;
          const maxQty = failed?.maxQty;
          const name = failed?.name || "商品";
          const blockedByPromo =
            failed &&
            maxQty != null &&
            paidQty <= maxQty &&
            failed.requestedQty > maxQty;
          return NextResponse.json(
            {
              ok: false,
              message: blockedByPromo
                ? paidQty > 0
                  ? `「${name}」目前庫存 ${maxQty}，購物袋已有 ${paidQty} 件，無法再當贈品／加價購。請取消該優惠後再結帳。`
                  : `贈品／加價購「${name}」庫存不足（目前庫存 ${maxQty}）。請取消該優惠後再結帳。`
                : stockCheck.message || "庫存不足",
            },
            { status: 409 },
          );
        }
      }
    }

    const claimedMemberDiscount = Number(memberDiscount) || 0;
    let claimedCouponDiscount = coupon ? Number(coupon.amount) || 0 : 0;

    // 伺服器端會員折扣驗算
    let serverMemberDiscount = 0;
    if (loggedInCustomerId && auth && BASE) {
      try {
        const cRes = await fetch(
          `${BASE.replace(/\/$/, "")}/wp-json/wc/v3/customers/${loggedInCustomerId}`,
          { headers: { Authorization: auth }, cache: "no-store" },
        );
        if (cRes.ok) {
          const customer = await cRes.json();
          const twelveMonthsAgo = new Date();
          twelveMonthsAgo.setFullYear(twelveMonthsAgo.getFullYear() - 1);
          const oRes = await fetch(
            `${BASE.replace(/\/$/, "")}/wp-json/wc/v3/orders?customer=${loggedInCustomerId}&status=processing,completed&per_page=100&after=${encodeURIComponent(twelveMonthsAgo.toISOString())}`,
            { headers: { Authorization: auth }, cache: "no-store" },
          );
          const ordersForCalc = oRes.ok ? await oRes.json() : [];
          const ordersLite = mapWcOrdersToLite(ordersForCalc || []);
          const membership = computeMembership(
            ordersLite,
            customer.meta_data || [],
          );
          serverMemberDiscount = calcMemberDiscountAmount(
            regularSubtotal,
            membership.tierId,
            membership.exclusiveActive,
          );
        }
      } catch (e) {
        console.error("member discount verify error:", e);
      }
    }

    if (Math.abs(claimedMemberDiscount - serverMemberDiscount) > 1) {
      console.error(
        `[資安攔截] 會員折扣不符！前端:${claimedMemberDiscount} / 後端:${serverMemberDiscount}`,
      );
      return NextResponse.json(
        { ok: false, message: "會員折扣驗證失敗，請重新整理頁面。" },
        { status: 403 },
      );
    }

    const subtotalAfterMember = Math.max(0, calculatedSubtotal - serverMemberDiscount);
    let serverCouponDiscount = 0;
    let validatedCouponCode: string | null = null;
    let validatedCouponIsPartner = false;
    let validatedCouponBasisOriginal = false;

    const hasSaleItems = items.some((it) => Boolean(it.onSale));
    if (coupon?.code && auth) {
      const validated = await validateCouponOnServer(
        auth,
        coupon.code,
        memberEmail || contact?.email || "",
        subtotalAfterMember,
        hasSaleItems,
        Number(loggedInCustomerId) || 0,
        originalSubtotal,
        calculatedSubtotal,
      );
      if (!validated) {
        return NextResponse.json(
          { ok: false, message: "折扣碼驗證失敗，請重新輸入。" },
          { status: 403 },
        );
      }
      serverCouponDiscount = validated.amount;
      validatedCouponCode = validated.code;
      validatedCouponIsPartner = validated.isPartner;
      validatedCouponBasisOriginal =
        validated.isPartner && validated.basis === "original" && serverCouponDiscount > 0;
      if (Math.abs(claimedCouponDiscount - serverCouponDiscount) > 1) {
        claimedCouponDiscount = serverCouponDiscount;
      }
    }

    // 方案 B：合作夥伴優惠以原價為基準時，小計改用原價（官網活動折扣不再另外扣）
    const totalDiscount = serverMemberDiscount + serverCouponDiscount;
    const promotionTotal = promotionLines.reduce(
      (sum, line) => sum + line.price * line.qty,
      0,
    );
    const pricingBase = validatedCouponBasisOriginal ? originalSubtotal : calculatedSubtotal;
    const discountedSubtotal =
      Math.max(0, pricingBase - totalDiscount) + promotionTotal;

    const shippingSettings = await fetchShippingSettings({ cache: "no-store" });
    const productFreeShipping =
      promotionLines.length === 0 &&
      cartQualifiesForProductFreeShipping(items || []);
    const realShippingCost = shippingFeeFor(
      discountedSubtotal,
      shipMethod,
      shippingSettings,
      { forceFree: productFreeShipping },
    );

    const secureTotalAmount = discountedSubtotal + realShippingCost;

    // 比對前端傳來的總金額是否與後端算出來的一致 (容許1元誤差)
    if (Math.abs(secureTotalAmount - Number(total)) > 1) {
      console.error(`[資安攔截] 數學驗算不符！前端金額:${total} / 後端計算金額:${secureTotalAmount}`);
      return NextResponse.json({ ok: false, message: "訂單金額驗證失敗，請重新整理頁面。" }, { status: 403 });
    }

    // ATM 金額限制須在建單前擋下，避免 Woo 留下無法付款的 pending 單
    if (payMethod === "atm") {
      const amountInt = Math.round(Number(secureTotalAmount) || 0);
      if (amountInt < 16 || amountInt > 49999) {
        return NextResponse.json(
          { ok: false, message: "ATM 轉帳金額需為 16～49,999 元" },
          { status: 400 },
        );
      }
    }
    // ============================================================================

    let safeLastName = (addr.lastName || "").replace(/\s+/g, "");
    let safeFirstName = (addr.firstName || "").replace(/\s+/g, "");
    // RY 會把 last_name + first_name 接成收件人姓名；單欄姓名勿重複寫進兩個欄位
    if (safeLastName && safeFirstName && safeLastName === safeFirstName) {
      safeFirstName = "";
    }
    const safePhone = (addr.phone || "").replace(/\s+/g, "");

    if (!loggedInCustomerId && memberEmail && auth && BASE) {
      try {
        const cRes = await fetch(`${BASE.replace(/\/$/, "")}/wp-json/wc/v3/customers?email=${encodeURIComponent(memberEmail)}&role=all`, {
          headers: { Authorization: auth },
          cache: "no-store"
        });
        if (cRes.ok) {
          const cArr = await cRes.json();
          if (Array.isArray(cArr) && cArr.length > 0) loggedInCustomerId = cArr[0].id;
        }
      } catch (e) {}
    }

    const promotionItemNames = promotionLines.map((line) => {
      if (line.promotion.type === "gift") {
        return `滿額贈｜${line.title}`;
      }
      return `加價購｜${line.title}`;
    });
    const cleanItemName = (
      [
        ...(items || []).map((it) => it.title || it.name || ""),
        ...promotionItemNames,
      ]
        .map((name) =>
          String(name)
            .replace(/[#&<>'"%\\]/g, "")
            .trim(),
        )
        .filter(Boolean)
        .join("#")
        .slice(0, 200) || "HOVER商品"
    );
    const tradeNo = `H${Date.now()}`;
    let orderId: string | number = tradeNo;
    
    if (auth && BASE) {
      try {
        const meta_data: any[] = [
          { key: "_ecpay_trade_no", value: tradeNo },
          { key: "_shipping_phone", value: safePhone },
          ...invoiceMetaEntries(invoicePref),
        ];

        let finalAddress = addr.line1;
        let methodId = "ry_ecpay_shipping_home_tcat"; 
        let shippingTitle = "宅配";

        const isCVS = ["CVS", "711", "HILIFE", "OKMART", "FAMI"].includes(shipMethod) && !!addr.storeId;

        if (isCVS) {
          let finalStoreId = String(addr.storeId);
          const sName = addr.storeName || "";
          
          if (shipMethod === "711" || sName.includes("7-11") || sName.includes("統一")) {
            methodId = "ry_ecpay_shipping_cvs_711"; 
            shippingTitle = "7-11超商僅取貨";
            finalStoreId = finalStoreId.padStart(6, '0');
          } else if (shipMethod === "HILIFE" || sName.includes("萊爾富")) {
            methodId = "ry_ecpay_shipping_cvs_hilife"; 
            shippingTitle = "萊爾富超商僅取貨";
            if (finalStoreId.length > 4 && finalStoreId.startsWith("00")) finalStoreId = finalStoreId.replace(/^0+/, ''); 
          } else if (shipMethod === "OKMART" || sName.includes("OK") || sName.toUpperCase().includes("OKMART")) {
            methodId = "ry_ecpay_shipping_cvs_ok"; 
            shippingTitle = "OK超商僅取貨";
          } else {
            methodId = "ry_ecpay_shipping_cvs_family"; 
            shippingTitle = "全家超商僅取貨";
            finalStoreId = finalStoreId.padStart(6, '0');
          }
          
          finalAddress = `${addr.storeName} (${finalStoreId}) - ${addr.storeAddr}`;
          
          meta_data.push(
            { key: "_shipping_cvs_store_ID", value: finalStoreId },
            { key: "_shipping_cvs_store_name", value: addr.storeName },
            { key: "_shipping_cvs_store_address", value: addr.storeAddr },
            { key: "_shipping_cvs_store_telephone", value: safePhone }
          );
        }

        if (validatedCouponCode) meta_data.push({ key: "_used_coupon_code", value: validatedCouponCode });
        const refCode = readRefFromCookieHeader(req.headers.get("cookie"));
        if (refCode) meta_data.push({ key: "_hover_ref_code", value: refCode });
        if (promotionLines.length) {
          meta_data.push({
            key: "_hover_promotions",
            value: promotionLines.map((line) => ({
              id: line.promotion.id,
              type: line.promotion.type,
              name: line.promotion.name,
              qty: line.qty,
            })),
          });
        }

        const fee_lines: { name: string; total: string }[] = [];
        if (serverMemberDiscount > 0) {
          fee_lines.push({
            name: "HOVER 臻享會員 95 折",
            total: String(-serverMemberDiscount),
          });
        }
        // 以 fee_line 套用站內已驗算的折扣碼金額，避免 WC coupon_lines 依原價重算與會員折疊加不一致
        if (serverCouponDiscount > 0 && validatedCouponCode) {
          fee_lines.push({
            name: validatedCouponIsPartner
              ? `專屬優惠（${validatedCouponCode.toUpperCase()}）`
              : `折扣碼 ${validatedCouponCode}`,
            total: String(-serverCouponDiscount),
          });
        }

        const wcOrderPayload: Record<string, unknown> = {
          customer_id: loggedInCustomerId, 
          payment_method: payMethod === "linepay" ? "linepay" : payMethod === "atm" ? "ecpay_atm" : "ecpay",
          payment_method_title:
            payMethod === "linepay"
              ? "LINE Pay"
              : payMethod === "atm"
                ? "ATM 虛擬帳號"
                : "信用卡",
          set_paid: false,
          status: "pending", 
          billing: {
            first_name: safeFirstName, last_name: safeLastName,
            address_1: finalAddress, city: "Taipei", country: "TW",
            email: memberEmail || contact.email, phone: safePhone,
          },
          shipping: {
            first_name: safeFirstName, last_name: safeLastName,
            address_1: finalAddress, country: "TW",
            phone: safePhone,
          },
          shipping_lines: [{ method_id: methodId, method_title: shippingTitle, total: String(realShippingCost) }],
          fee_lines,
          line_items: [
            ...resolvedBaseLines.map(({ item: it, qty, line, regularLine, spec }) => {
              const meta = buildVariantDisplayMeta(spec);
              // 方案 B：專屬優惠以原價計算時，商品列記原價，專屬優惠以 fee line 扣除
              const lineAmount = validatedCouponBasisOriginal ? regularLine : line;
              return {
                product_id: Number(it.wcProductId || it.id),
                ...(it.wcVariationId
                  ? { variation_id: Number(it.wcVariationId) }
                  : {}),
                quantity: qty,
                // 鎖定站內購物袋單價，與綠界／發票金額一致
                subtotal: String(lineAmount),
                total: String(lineAmount),
                ...(meta.length ? { meta_data: meta } : {}),
              };
            }),
            ...promotionLines.map((line) => {
              const total = line.price * line.qty;
              const isGift = line.promotion.type === "gift";
              const typeLabel = isGift ? "滿額贈" : "加價購";
              const sku = String(line.sku || line.promotion.product?.sku || "").trim();
              const spec = resolveLineSpec({
                title: line.title,
                sizeLabel: line.sizeLabel,
                colorLabel: line.colorLabel,
              });
              const hideRandomColor = Boolean(line.promotion.randomColor);
              const meta: Array<{ key: string; value: string }> = [
                {
                  key: "_hover_promotion_type",
                  value: typeLabel,
                },
                {
                  key: "_hover_promotion_kind",
                  value: line.promotion.type,
                },
                {
                  key: "_hover_promotion_name",
                  value: line.promotion.name,
                },
                {
                  key: "_hover_promotion_id",
                  value: line.promotion.id,
                },
                {
                  key: "_hover_unit_price",
                  value: String(line.price),
                },
                {
                  key: "活動類型",
                  value: typeLabel,
                },
                {
                  key: "成交單價",
                  value: isGift ? "NT$0" : `NT$${line.price}`,
                },
                // 隨機色贈品不寫入實際顏色 meta，前台／信件統一顯示「顏色隨機出貨」
                ...buildVariantDisplayMeta(spec, { hideColor: hideRandomColor }),
              ];
              if (sku) {
                meta.push({ key: "_hover_fulfillment_sku", value: sku });
                meta.push({ key: "出貨 SKU", value: sku });
              }
              if (hideRandomColor) {
                meta.push({ key: "_hover_random_color", value: "yes" });
                meta.push({
                  key: "_hover_display_name",
                  value: line.title,
                });
                meta.push({
                  key: "出貨備註",
                  value: sku
                    ? `顏色隨機出貨（請依出貨 SKU ${sku} 出貨）`
                    : "顏色隨機出貨（請依本列實際規格出貨）",
                });
              }
              return {
                product_id: line.wcProductId,
                ...(line.wcVariationId
                  ? { variation_id: line.wcVariationId }
                  : {}),
                quantity: line.qty,
                subtotal: String(total),
                total: String(total),
                meta_data: meta,
              };
            }),
          ],
          meta_data,
        };

        // 不傳 coupon_lines：折抵已由 fee_line 精確寫入；用量於建立成功後 bump
        const wcRes = await fetch(`${BASE.replace(/\/$/, "")}/wp-json/wc/v3/orders`, {
          method: "POST",
          headers: { Authorization: auth, "Content-Type": "application/json" },
          body: JSON.stringify(wcOrderPayload),
        });
        const wcData = await wcRes.json();
        if (!wcRes.ok) {
          const wcMsg = String(
            wcData?.message || wcData?.code || "建立訂單失敗",
          );
          const looksLikeStock =
            /stock|inventory|庫存|out of stock|insufficient/i.test(wcMsg) ||
            /out_of_stock|insufficient_stock/i.test(String(wcData?.code || ""));
          return NextResponse.json(
            {
              ok: false,
              message: looksLikeStock
                ? "庫存不足，請調整購物袋數量後再試"
                : wcMsg,
            },
            { status: looksLikeStock ? 409 : 400 },
          );
        }
        if (wcData.id) {
          orderId = wcData.id;
          if (validatedCouponCode) {
            await bumpCouponUsage(
              auth,
              validatedCouponCode,
              memberEmail || contact?.email || "",
            );
            if (loggedInCustomerId) {
              await markMasterCouponUsed(
                auth,
                Number(loggedInCustomerId),
                validatedCouponCode,
              );
            }
          }
          // 再對齊一次：WC 總額應等於站內 secureTotal（綠界／發票同源）
          const wcTotal = Math.round(Number(wcData.total) || 0);
          const expected = Math.round(Number(secureTotalAmount));
          if (Number.isFinite(wcTotal) && Math.abs(wcTotal - expected) > 1) {
            const delta = expected - wcTotal;
            console.warn(
              `[checkout] WC total reconcile #${orderId}: wc=${wcTotal} expected=${expected} delta=${delta}`,
            );
            await fetch(`${BASE.replace(/\/$/, "")}/wp-json/wc/v3/orders/${orderId}`, {
              method: "PUT",
              headers: { Authorization: auth, "Content-Type": "application/json" },
              body: JSON.stringify({
                fee_lines: [
                  ...(Array.isArray(wcData.fee_lines)
                    ? wcData.fee_lines.map((f: any) => ({
                        id: f.id,
                        name: f.name,
                        total: f.total,
                      }))
                    : []),
                  { name: "優惠金額校正", total: String(delta) },
                ],
                meta_data: [
                  { key: "_hover_secure_total", value: String(expected) },
                ],
              }),
            });
          }
        }
      } catch (wcErr) {
        console.error("WC 訂單建立失敗", wcErr);
      }
    }

    const amountInt = Math.round(Number(secureTotalAmount));
    if (!Number.isFinite(amountInt) || amountInt < 1) {
      return NextResponse.json({ ok: false, message: "訂單金額異常" }, { status: 400 });
    }
    const finalGatewayAmount = String(amountInt); 
    const domain = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"; 

    if (payMethod === "linepay") {
      if (!LINEPAY_CHANNEL_ID || !LINEPAY_CHANNEL_SECRET) {
        return NextResponse.json({ ok: false, message: "LINE Pay 金鑰未設定" }, { status: 500 });
      }

      const nonce = crypto.randomUUID();
      const uri = "/v3/payments/request";
      const lpPayload = {
        amount: Number(finalGatewayAmount),
        currency: "TWD",
        orderId: tradeNo,
        packages: [
          {
            id: `PKG_${orderId}`,
            amount: Number(finalGatewayAmount),
            name: "HOVER 訂單",
            products: [
              {
                id: "ORDER_TOTAL",
                name: "HOVER 官方商城訂單總計",
                quantity: 1,
                price: Number(finalGatewayAmount) 
              }
            ]
          }
        ],
        redirectUrls: {
          // sig：伺服器簽章（orderId＋tradeNo＋amount），confirm 時驗證，防止瀏覽器端竄改訂單或金額
          confirmUrl: `${domain}/api/linepay/confirm?orderId=${orderId}&tradeNo=${tradeNo}&amount=${finalGatewayAmount}&sig=${signLinePayConfirm(orderId, tradeNo, finalGatewayAmount)}`, 
          cancelUrl: `${domain}/cart` 
        }
      };

      const payloadString = JSON.stringify(lpPayload);
      const signature = generateLinePaySignature(uri, payloadString, nonce);

      const lpRes = await fetch(`${LINEPAY_BASE_URL}${uri}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LINE-ChannelId": LINEPAY_CHANNEL_ID,
          "X-LINE-Authorization-Nonce": nonce,
          "X-LINE-Authorization": signature,
        },
        body: payloadString
      });

      const lpData = await lpRes.json();

      if (lpData.returnCode === "0000" && lpData.info.paymentUrl.web) {
        return NextResponse.json({ ok: true, orderId, redirectUrl: lpData.info.paymentUrl.web });
      } else {
        return NextResponse.json({ ok: false, message: lpData.returnMessage || "LINE Pay 請求失敗" }, { status: 400 });
      }

    } else {
      const choosePayment = resolveEcpayChoosePayment(payMethod);
      if (!choosePayment) {
        return NextResponse.json(
          { ok: false, message: "不支援的付款方式" },
          { status: 400 },
        );
      }

      const ecpayParams: Record<string, string> = {
        MerchantID: MERCHANT_ID,
        MerchantTradeNo: tradeNo,
        MerchantTradeDate: getEcpayDate(),
        PaymentType: "aio",
        TotalAmount: finalGatewayAmount,
        TradeDesc: "HOVER Shop",
        ItemName: cleanItemName,
        ReturnURL: `${domain}/api/ecpay/callback`,
        PaymentInfoURL: `${domain}/api/ecpay/callback`,
        ClientBackURL: `${domain}/thank-you?orderId=${orderId}`,
        ChoosePayment: choosePayment,
        EncryptType: "1",
        CustomField1: String(orderId),
        CustomField2: String(memberEmail || contact.email || "").slice(0, 50),
        CustomField3: finalGatewayAmount,
      };

      if (choosePayment === "ATM") {
        ecpayParams.ExpireDate = "3";
        ecpayParams.ClientRedirectURL = `${domain}/api/ecpay/atm-return`;
      }

      const ignorePayment = buildEcpayIgnorePayment(choosePayment);
      if (ignorePayment) ecpayParams.IgnorePayment = ignorePayment;

      const checkMacValue = generateCheckMacValue(ecpayParams, HASH_KEY, HASH_IV);

      const htmlForm = `
        <form id="_form_ecpay" action="${escapeHtmlAttr(ECPAY_URL)}" method="POST">
          ${Object.keys(ecpayParams).map((key) => `<input type="hidden" name="${escapeHtmlAttr(key)}" value="${escapeHtmlAttr(ecpayParams[key])}" />`).join("")}
          <input type="hidden" name="CheckMacValue" value="${checkMacValue}" />
        </form>
      `.trim();

      return NextResponse.json({ ok: true, orderId, html: htmlForm });
    }

  } catch (e: any) {
    return NextResponse.json({ ok: false, message: "伺服器發生錯誤" }, { status: 500 });
  }
}