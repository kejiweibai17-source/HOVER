import "server-only";

import type { SizeGuide } from "./sizeGuide";
import { extractSizeGuideFromWooProduct } from "./sizeGuide";
import type { WashingInstructions } from "./washingInstructions";
import { extractWashingInstructionsFromWooProduct } from "./washingInstructions";
import type { ColorSibling, ProductColor } from "./productColors";
import {
  alignColorLabel,
  buildColorsFromSiblings,
  normalizeStorefrontSlug,
  ensureCurrentColorInList,
  extractColorSwatchesFromWooProduct,
  extractProductColors,
  extractProductSizes,
  formatSwatchHexes,
  guessColorHex,
  guessColorLabelFromSlug,
  resolveSwatchHex,
} from "./productColors";
import {
  bundleAvailableQtyFromWoo,
  extractBundleComponentsFromWooProduct,
  type BundleComponent,
} from "./productBundle";
import type { ColorGalleries } from "./variationGallery";
import {
  buildColorGalleriesFromVariations,
  extractColorGalleriesFromWooProduct,
  mergeColorGalleries,
} from "./variationGallery";
import type { WooCategoryRaw } from "./categoryNav";
import {
  parseDefaultAttributes,
  parseWooVariation,
  type ProductDefaultAttributes,
  type ProductVariation,
} from "./productVariations";
import { parseWooStock, type ProductStock, isInStock } from "./productStock";
import { resolveWooPrices } from "./productPricing";
import {
  pickWpSizeUrl,
  toOptimizedImageUrl,
  withImageCacheBust,
} from "./listImageUrl";

export type WooImage = {
  id: number;
  src: string;
  alt?: string;
  sizes?: Partial<
    Record<
      | "thumbnail"
      | "medium"
      | "medium_large"
      | "large"
      | "woocommerce_thumbnail"
      | "woocommerce_single"
      | "full",
      string | null
    >
  >;
};
export type WooCategoryRef = { id: number; name: string; slug: string };
export type WooProduct = {
  id: number;
  name: string;
  slug: string;
  permalink: string;
  price: string;
  regular_price?: string;
  sale_price?: string;
  images: WooImage[];
  categories: WooCategoryRef[];
  short_description?: string;
  description?: string;
  seoTitle?: string;
  seoDescription?: string;
  attributes?: Array<{ name: string; options: string[] }>;
  sizeGuide: SizeGuide;
  washingInstructions: WashingInstructions;
  colorSwatches: Record<string, string>;
  colors: ProductColor[];
  sizes: string[];
  colorGalleries: ColorGalleries;
  variations: ProductVariation[];
  /** 同款分色獨立商品 */
  colorGroup: string;
  productColor: string;
  colorSiblings: ColorSibling[];
  /** Woo「預設表單值」（顏色／尺寸） */
  defaultAttributes: ProductDefaultAttributes;
  /** 簡易商品庫存（可變商品以各 variation.stock 為準） */
  stock: ProductStock;
  stock_status: string;
  /** 動態組合包：綁定子商品／變體；有值時庫存以此為準 */
  bundleComponents: BundleComponent[];
  /** 可賣包數；null = 不限；有組合包時由 REST 計算 */
  bundleAvailableQty: number | null;
  bundleInStock: boolean;
};

function stockFromBundleAvailableQty(
  availableQty: number | null,
): ProductStock {
  if (availableQty === null) {
    return {
      manageStock: false,
      stockQuantity: null,
      stockStatus: "instock",
      backorders: "no",
      purchasable: true,
    };
  }
  return {
    manageStock: true,
    stockQuantity: availableQty,
    stockStatus: availableQty > 0 ? "instock" : "outofstock",
    backorders: "no",
    purchasable: availableQty > 0,
  };
}

/** 商品列表頁使用的精簡型別（與 products/Client 相容） */
export type ListProduct = {
  id: number;
  slug: string;
  name: string;
  /** 現價（特價中則為特價） */
  price: string;
  /** 原價（未促銷時與 price 相同） */
  regularPrice?: string;
  /** 有效特價；無則空／省略 */
  salePrice?: string;
  images: { id?: number; src: string; alt?: string }[];
  category?: string;
  isNew?: boolean;
  tag?: string;
  colors?: string[];
  /** 所有分類名稱（供列表頁篩選用） */
  categories?: string[];
  /** 顏色名稱（如 黑色、灰色，供列表頁篩選用） */
  colorLabels?: string[];
  /** 尺寸選項（供列表頁篩選用） */
  sizes?: string[];
  /** 是否售完（依 Woo 庫存） */
  soldOut?: boolean;
};

const getEnv = () => {
  const base = process.env.WC_API_BASE || "";
  const key = process.env.WC_CONSUMER_KEY || "";
  const secret = process.env.WC_CONSUMER_SECRET || "";
  if (!base || !key || !secret) {
    throw new Error(
      "WooCommerce 環境變數缺失：請在 .env.local 設定 WC_API_BASE/KEY/SECRET"
    );
  }
  return { base, key, secret };
};

const withAuth = (url: string) => {
  const { key, secret } = getEnv();
  const u = new URL(url);
  u.searchParams.set("consumer_key", key);
  u.searchParams.set("consumer_secret", secret);
  return u.toString();
};

const mapWoo = (p: any): WooProduct => {
  const images: WooImage[] = Array.isArray(p?.images)
    ? p.images.map((im: any) => {
        const version =
          im.date_modified_gmt || im.date_modified || im.id || "";
        const bust = (url: string | null | undefined) =>
          url ? withImageCacheBust(String(url), version) : null;
        return {
          id: im.id,
          src: withImageCacheBust(String(im.src || ""), version),
          alt: im.alt || p?.name || "",
          sizes:
            im.sizes && typeof im.sizes === "object"
              ? {
                  thumbnail: bust(im.sizes.thumbnail),
                  medium: bust(im.sizes.medium),
                  medium_large: bust(im.sizes.medium_large),
                  large: bust(im.sizes.large),
                  woocommerce_thumbnail: bust(im.sizes.woocommerce_thumbnail),
                  woocommerce_single: bust(im.sizes.woocommerce_single),
                  full: bust(im.sizes.full || im.src),
                }
              : undefined,
        };
      })
    : [];
  const attributes = p.attributes || [];
  const colorSwatches = extractColorSwatchesFromWooProduct(p);
  const colorSiblings: ColorSibling[] = Array.isArray(p?.hover_color_siblings)
    ? p.hover_color_siblings
        .map((row: any) => ({
          id: Number(row?.id) || 0,
          slug: normalizeStorefrontSlug(String(row?.slug || "").trim()),
          name: String(row?.name || "").trim() || undefined,
          color: String(row?.color || "").trim(),
          hex: String(row?.hex || "").trim() || guessColorHex(String(row?.color || "")),
          image: String(row?.image || "").trim() || undefined,
        }))
        .filter((row: ColorSibling) => row.id > 0 && row.slug && row.color)
    : [];
  const attrColors = extractProductColors({
    attributes,
    hover_color_swatches: colorSwatches,
  });
  const siblingColors = buildColorsFromSiblings(colorSiblings, colorSwatches);
  const colorGroup = String(p?.hover_color_group || "").trim();
  const slug = normalizeStorefrontSlug(String(p?.slug || ""));
  const nameCandidates = [
    ...Object.keys(colorSwatches),
    ...attrColors.map((c) => c.label),
    ...siblingColors.map((c) => c.label),
  ];
  // 色名以後台色票／屬性為準（奶茶→淺奶茶、紅→酒紅）
  const productColor =
    siblingColors.find((c) => c.slug === slug)?.label ||
    alignColorLabel(String(p?.hover_product_color || "").trim(), nameCandidates) ||
    alignColorLabel(guessColorLabelFromSlug(slug), nameCandidates) ||
    (attrColors.length === 1 ? attrColors[0].label : "") ||
    String(p?.hover_product_color || "").trim();
  // 有同款群組時以色票跳轉清單為準；並保證目前商品一定在清單內
  const colors =
    siblingColors.length > 0
      ? ensureCurrentColorInList(siblingColors, {
          id: p?.id,
          slug,
          color: productColor,
          hex: productColor
            ? resolveSwatchHex(productColor, colorSwatches) ||
              guessColorHex(productColor)
            : undefined,
          image: images[0]?.src,
        })
      : attrColors;
  const sizes = extractProductSizes(attributes);
  const categories: WooCategoryRef[] = Array.isArray(p?.categories)
    ? p.categories.map((c: any) => ({
        id: Number(c.id),
        name: String(c.name || ""),
        slug: String(c.slug || ""),
      }))
    : [];
  const metaData = Array.isArray(p?.meta_data) ? p.meta_data : [];
  const getMeta = (...keys: string[]) =>
    String(
      metaData.find((meta: any) => keys.includes(String(meta?.key || "")))
        ?.value || "",
    ).trim();
  const hoverSeo =
    p?.hover_seo && typeof p.hover_seo === "object" ? p.hover_seo : null;
  const hoverSeoFromMeta = (() => {
    const raw = metaData.find((meta: any) => String(meta?.key || "") === "hover_seo")
      ?.value;
    if (raw && typeof raw === "object") return raw;
    if (typeof raw === "string" && raw) {
      try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : null;
      } catch {
        return null;
      }
    }
    return null;
  })();
  const customSeo = hoverSeo || hoverSeoFromMeta;
  const seoTitle =
    String(customSeo?.title || "").trim() ||
    String(p?.yoast_head_json?.title || p?.rank_math_title || "").trim() ||
    getMeta("_rank_math_title", "rank_math_title", "_yoast_wpseo_title");
  const seoDescription =
    String(customSeo?.description || "").trim() ||
    String(
      p?.yoast_head_json?.description || p?.rank_math_description || "",
    ).trim() ||
    getMeta(
      "_rank_math_description",
      "rank_math_description",
      "_yoast_wpseo_metadesc",
    );
  const prices = resolveWooPrices(p);
  const bundleComponents = extractBundleComponentsFromWooProduct(p);
  const bundleQtyRaw = bundleAvailableQtyFromWoo(p);
  const bundleAvailableQty =
    bundleComponents.length === 0
      ? null
      : bundleQtyRaw === undefined
        ? p?.hover_bundle_in_stock === false
          ? 0
          : null
        : bundleQtyRaw;
  const bundleInStock =
    bundleComponents.length === 0
      ? String(p?.stock_status || "instock") !== "outofstock"
      : bundleAvailableQty === null || bundleAvailableQty > 0;
  const stock =
    bundleComponents.length > 0
      ? stockFromBundleAvailableQty(bundleAvailableQty)
      : parseWooStock(p);
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    permalink: p.permalink,
    price: String(prices.price || 0),
    regular_price: String(prices.regularPrice || p.regular_price || "0"),
    // 未開始／已結束的促銷不帶出 sale_price，避免 PDP／列表誤顯折扣
    sale_price: prices.salePrice != null ? String(prices.salePrice) : "",
    images,
    categories,
    short_description: p.short_description,
    description: p.description,
    seoTitle,
    seoDescription,
    attributes,
    sizeGuide: extractSizeGuideFromWooProduct(p),
    washingInstructions: extractWashingInstructionsFromWooProduct(p),
    colorSwatches,
    colors,
    sizes,
    colorGalleries: extractColorGalleriesFromWooProduct(p),
    variations: [],
    colorGroup,
    productColor,
    colorSiblings,
    defaultAttributes: parseDefaultAttributes(p?.default_attributes),
    stock,
    stock_status: bundleComponents.length
      ? bundleInStock
        ? "instock"
        : "outofstock"
      : String(p?.stock_status || "instock"),
    bundleComponents,
    bundleAvailableQty,
    bundleInStock,
  } as WooProduct;
};

// 1. 基礎列表抓取 (支援分頁)
export async function fetchProducts({
  page = 1,
  perPage = 24,
}: { page?: number; perPage?: number } = {}) {
  const { base } = getEnv();
  const url = withAuth(
    `${base}/wp-json/wc/v3/products?page=${page}&per_page=${perPage}&status=publish`
  );
  
  // 使用 no-store 或 revalidate 確保資料新鮮度，這裡沿用原本的 revalidate: 60
  const res = await fetch(url, { next: { revalidate: 60 } });
  
  if (!res.ok) throw new Error("取得商品列表失敗");
  const data = await res.json();
  return (data as any[]).map(mapWoo) as WooProduct[];
}

// 2. [新增] 抓取所有產品 (用於列表頁)
// 這裡預設抓取 100 筆，直接複用 fetchProducts 的邏輯
export async function fetchAllProducts() {
  return fetchProducts({ page: 1, perPage: 100 });
}

export function mapWooToListProduct(product: WooProduct): ListProduct {
  const primary =
    product.categories[product.categories.length - 1] || product.categories[0];
  const soldOut =
    product.bundleComponents?.length > 0
      ? !product.bundleInStock
      : product.variations.length > 0
        ? product.variations.every((v) => !isInStock(v.stock))
        : !isInStock(product.stock);
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    price: product.price,
    regularPrice: product.regular_price || product.price,
    salePrice: product.sale_price || "",
    images: product.images.map((image) => ({
      id: image.id,
      src: toOptimizedImageUrl(
        pickWpSizeUrl(image.sizes, "card", "") || image.src,
        "card",
      ),
      alt: image.alt,
    })),
    category: primary?.name || undefined,
    colors: product.colors
      .map((color) =>
        formatSwatchHexes(
          color.hexes?.length ? color.hexes : [color.hex].filter(Boolean),
        ),
      )
      .filter(Boolean),
    categories: product.categories.map((c) => c.name).filter(Boolean),
    colorLabels: product.colors.map((color) => color.label).filter(Boolean),
    sizes: product.sizes,
    soldOut,
  };
}

function normalizeCategorySlug(slug: string): string {
  try {
    return decodeURIComponent(slug).toLowerCase();
  } catch {
    return slug.toLowerCase();
  }
}

const HIDDEN_PRODUCT_CATEGORY_SLUGS = new Set([
  "uncategorized",
  "未分類",
]);

export function isUncategorizedProduct(product: WooProduct): boolean {
  const categories = product.categories || [];
  if (!categories.length) return true;

  return categories.every((category) => {
    const slug = normalizeCategorySlug(category.slug);
    return (
      HIDDEN_PRODUCT_CATEGORY_SLUGS.has(slug) || category.name === "未分類"
    );
  });
}

/** 排除僅屬於「未分類」的商品，避免出現在列表與分類頁 */
export function filterListableProducts(products: WooProduct[]): WooProduct[] {
  return products.filter((product) => !isUncategorizedProduct(product));
}

/** 依 URL ?category=slug 篩選商品（含子分類） */
export function filterProductsByCategorySlug(
  products: WooProduct[],
  categories: WooCategoryRaw[],
  slug: string,
): WooProduct[] {
  const target = normalizeCategorySlug(slug);
  const matched = categories.find(
    (category) => normalizeCategorySlug(category.slug) === target,
  );

  if (!matched) {
    return products.filter((product) =>
      product.categories.some(
        (category) => normalizeCategorySlug(category.slug) === target,
      ),
    );
  }

  const ids = new Set<number>([matched.id]);
  categories
    .filter((category) => category.parent === matched.id)
    .forEach((category) => ids.add(category.id));

  return products.filter((product) =>
    product.categories.some(
      (category) =>
        ids.has(category.id) ||
        normalizeCategorySlug(category.slug) === target,
    ),
  );
}

/** 商品／變體 ISR：60 秒（換圖後約 1 分鐘內同步；庫存仍走 /api/stock/check no-store） */
const PRODUCT_REVALIDATE = 60;

async function fetchProductVariations(
  productId: number,
  { fresh = false }: { fresh?: boolean } = {},
) {
  const { base } = getEnv();
  const url = withAuth(
    `${base}/wp-json/wc/v3/products/${productId}/variations?per_page=100&status=publish`,
  );
  const res = await fetch(
    url,
    fresh ? { cache: "no-store" } : { next: { revalidate: PRODUCT_REVALIDATE } },
  );
  if (!res.ok) return [];
  const data = (await res.json()) as any[];
  return Array.isArray(data) ? data : [];
}

async function attachVariableProductData(
  product: WooProduct,
  raw: any,
  { fresh = false }: { fresh?: boolean } = {},
): Promise<WooProduct> {
  const fromProduct = extractColorGalleriesFromWooProduct(raw);

  if (raw?.type !== "variable") {
    return { ...product, colorGalleries: fromProduct, variations: [] };
  }

  const variationsRaw = await fetchProductVariations(product.id, { fresh });
  const fromVariations = buildColorGalleriesFromVariations(variationsRaw);
  const colorGalleries = Object.keys(fromProduct).length
    ? mergeColorGalleries(fromProduct, fromVariations)
    : fromVariations;
  let variations = variationsRaw.map(parseWooVariation);

  // 組合包：各尺寸變體共用子商品可賣包數
  if (product.bundleComponents?.length) {
    const bundleStock = stockFromBundleAvailableQty(product.bundleAvailableQty);
    variations = variations.map((v) => ({
      ...v,
      stock: bundleStock,
      stockStatus: bundleStock.stockStatus,
    }));
  }

  return { ...product, colorGalleries, variations };
}

/**
 * Woo 偶發把中文標題存成「字面 percent-encoding」slug
 *（例：%e7%b6%93... 而非經典...）。網址列解碼成中文後會查不到，
 * 因此同時嘗試：原字、解碼、以及 encode 後的字面形式。
 */
function slugLookupCandidates(slug: string): string[] {
  const raw = String(slug || "").trim();
  if (!raw) return [];
  const out: string[] = [];
  const add = (value: string) => {
    const v = String(value || "").trim();
    if (v && !out.includes(v)) out.push(v);
  };
  add(raw);
  try {
    const decoded = decodeURIComponent(raw);
    add(decoded);
    add(encodeURIComponent(decoded).toLowerCase());
    add(encodeURIComponent(decoded));
  } catch {
    /* ignore malformed % sequences */
  }
  if (!/%[0-9a-f]{2}/i.test(raw)) {
    add(encodeURIComponent(raw).toLowerCase());
    add(encodeURIComponent(raw));
  }
  return out;
}

// 3. 單一產品抓取 (透過 Slug)
export async function fetchProductBySlug(slug: string) {
  const { base } = getEnv();
  const candidates = slugLookupCandidates(slug);

  // Bluehost 偶爾會短暫 DNS/連線失敗；重試一次且不要讓商品頁直接 500。
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      for (const candidate of candidates) {
        const url = withAuth(
          `${base}/wp-json/wc/v3/products?slug=${encodeURIComponent(
            candidate,
          )}&status=publish`,
        );
        const res = await fetch(url, {
          next: { revalidate: PRODUCT_REVALIDATE },
        });
        if (!res.ok) continue;
        const arr = (await res.json()) as any[];
        if (!Array.isArray(arr) || arr.length === 0) continue;
        const product = mapWoo(arr[0]) as WooProduct;
        try {
          return await attachVariableProductData(product, arr[0]);
        } catch (error) {
          console.error("[woo] 商品變體讀取失敗，改顯示基本資料：", error);
          return product;
        }
      }
      return null;
    } catch (error) {
      if (attempt === 1) {
        console.error(`[woo] 商品讀取失敗 (${slug})：`, error);
        return null;
      }
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }

  return null;
}

// 3b. 商品前台預覽：依 ID 抓「任何狀態」商品（草稿／待審／排程／私人），不快取
export type PreviewProduct = {
  product: WooProduct;
  /** Woo 狀態：draft | pending | private | future | publish */
  status: string;
  /** 未上架商品的預定上架時間（發布日期在未來；ISO，無則 null） */
  scheduledAtGmt: string | null;
  editUrl: string;
};

export async function fetchProductByIdForPreview(
  id: number,
): Promise<PreviewProduct | null> {
  const { base } = getEnv();
  const res = await fetch(withAuth(`${base}/wp-json/wc/v3/products/${id}`), {
    cache: "no-store",
  });
  if (!res.ok) return null;
  const raw = await res.json();
  if (!raw?.id) return null;

  let product = mapWoo(raw) as WooProduct;
  try {
    product = await attachVariableProductData(product, raw, { fresh: true });
  } catch (error) {
    console.error("[woo] 預覽商品變體讀取失敗，改顯示基本資料：", error);
  }

  const status = String(raw.status || "draft");
  return {
    product,
    status,
    scheduledAtGmt: status === "publish" ? null : futureGmtIso(raw.date_created_gmt),
    editUrl: `${base}/wp-admin/post.php?post=${id}&action=edit`,
  };
}

/** Woo 的 date_created_gmt（無時區字尾）→ ISO；不在未來則回 null */
function futureGmtIso(value: unknown): string | null {
  if (!value) return null;
  const t = new Date(`${String(value)}Z`).getTime();
  return Number.isFinite(t) && t > Date.now() ? new Date(t).toISOString() : null;
}

export type PublishProductResult =
  | { ok: true; status: "publish"; slug: string }
  | { ok: true; status: "future"; slug: string; scheduledAtGmt: string | null }
  | { ok: false; message: string };

/**
 * 發布商品。
 * - now=false：依後台設定的發布日期；日期在未來時 WP 會轉為「排程」
 * - now=true ：發布日期改為現在，立即上架
 */
export async function publishProductById(
  id: number,
  { now = false }: { now?: boolean } = {},
): Promise<PublishProductResult> {
  const { base } = getEnv();
  const body: Record<string, string> = { status: "publish" };
  if (now) body.date_created_gmt = new Date().toISOString().slice(0, 19);

  const res = await fetch(withAuth(`${base}/wp-json/wc/v3/products/${id}`), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);

  if (res.status === 401 || res.status === 403) {
    return {
      ok: false,
      message: "WooCommerce API 金鑰沒有「寫入」權限，請到後台改成 Read/Write，或回後台手動發布。",
    };
  }
  if (!res.ok || !data) {
    return {
      ok: false,
      message: String(data?.message || `後台沒有正確回應（HTTP ${res.status}），請回後台手動發布。`),
    };
  }

  const slug = String(data.slug || "");
  if (data.status === "publish") return { ok: true, status: "publish", slug };
  if (data.status === "future") {
    return {
      ok: true,
      status: "future",
      slug,
      scheduledAtGmt: futureGmtIso(data.date_created_gmt),
    };
  }
  return { ok: false, message: `發布未完成，目前狀態為「${data.status}」，請回後台確認。` };
}

// 3c. 批次讀取商品「顏色色票」設定（後台色票色碼，與商品頁一致）
export type ProductSwatchInfo = {
  /** 本商品顏色（hover_product_color） */
  productColor: string;
  /** 顏色名稱 → 色碼（可為雙色字串） */
  swatches: Record<string, string>;
};

export async function fetchProductSwatchInfo(
  ids: number[],
  { revalidate = 300 }: { revalidate?: number } = {},
): Promise<Map<number, ProductSwatchInfo>> {
  const out = new Map<number, ProductSwatchInfo>();
  const unique = Array.from(
    new Set(ids.filter((id) => Number.isInteger(id) && id > 0)),
  ).slice(0, 100);
  if (!unique.length) return out;

  const { base } = getEnv();
  const url = withAuth(
    `${base}/wp-json/wc/v3/products?include=${unique.join(",")}&per_page=${unique.length}&_fields=id,hover_color_swatches,hover_product_color,meta_data`,
  );
  const res = await fetch(url, { next: { revalidate } });
  if (!res.ok) return out;
  const rows = (await res.json()) as any[];
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = Number(row?.id);
    if (!id) continue;
    out.set(id, {
      productColor: String(row?.hover_product_color || "").trim(),
      swatches: extractColorSwatchesFromWooProduct(row),
    });
  }
  return out;
}

// 4. 抓取所有 Slugs (用於 generateStaticParams)
export async function fetchAllProductSlugs({
  perPage = 100,
}: { perPage?: number } = {}) {
  const { base } = getEnv();
  const url = withAuth(
    `${base}/wp-json/wc/v3/products?per_page=${perPage}&status=publish`
  );
  const res = await fetch(url, { next: { revalidate: PRODUCT_REVALIDATE } });
  if (!res.ok) return [] as string[];
  const data = (await res.json()) as any[];
  return (data || []).map((p: any) => p.slug as string).filter(Boolean);
}

export type { ProductVariation } from "./productVariations";
export type { WooCategoryRaw } from "./categoryNav";
export { buildCategoryNav, isCategoryVisible, isCategoryVisibleInFilter } from "./categoryNav";

/** 抓取 WooCommerce 商品分類（含 Navbar / Filter 顯示開關） */
export async function fetchProductCategories() {
  const { base } = getEnv();
  const url = withAuth(
    `${base}/wp-json/wc/v3/products/categories?per_page=100&hide_empty=false`,
  );
  const res = await fetch(url, { next: { revalidate: 60 } });
  if (!res.ok) {
    throw new Error(`取得商品分類失敗 (${res.status})`);
  }
  const data = (await res.json()) as any[];
  return (data || []).map((c) => ({
    id: Number(c.id),
    name: c.name,
    slug: c.slug,
    parent: Number(c.parent ?? 0),
    menu_order:
      c.menu_order === undefined || c.menu_order === null
        ? undefined
        : Number(c.menu_order),
    hover_show_frontend: c.hover_show_frontend,
    hover_show_filter: c.hover_show_filter,
  }));
}