import { pickWpSizeUrl, toOptimizedImageUrl } from "./listImageUrl";
import { productDetailGallerySources } from "./productCardImages";
import type { WooProduct } from "./woo";

/** 內頁大圖：WP sizes → Photon（小檔）；OptimizedImage 404 時回退原圖。 */
export function productDetailImageUrls(woo: Pick<WooProduct, "images">): string[] {
  if (!Array.isArray(woo.images)) return [];
  return productDetailGallerySources(woo.images)
    .map((i) => {
      if (!i?.src) return "";
      return toOptimizedImageUrl(pickWpSizeUrl(i.sizes, "pdp", "") || i.src, "pdp");
    })
    .filter(Boolean);
}

/** 正式商品頁與預覽頁共用：Woo 商品 → ProductClient 的 product prop */
export function toProductClientProps(woo: WooProduct & { acf?: unknown }) {
  return {
    id: String(woo.id),
    name: woo.name,
    subname: "",
    price: Number(woo.price || 0),
    regularPrice: Number(woo.regular_price || woo.price || 0),
    salePrice: woo.sale_price ? Number(woo.sale_price) : null,
    shortDescription: woo.short_description || "",
    description: woo.description || "",
    images: productDetailImageUrls(woo),
    attributes: woo.attributes || [],
    acf: woo.acf || null,
    sizeGuide: woo.sizeGuide,
    washingInstructions: woo.washingInstructions,
    colors: woo.colors,
    sizes: woo.sizes,
    colorGalleries: woo.colorGalleries,
    variations: woo.variations,
    defaultAttributes: woo.defaultAttributes,
    productColor: woo.productColor,
    stock: woo.stock,
  };
}
