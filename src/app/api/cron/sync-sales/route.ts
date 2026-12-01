import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function parseGmtMs(value: string | null | undefined): number | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const withZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(raw)
    ? raw
    : `${raw.replace(" ", "T")}Z`;
  const ms = Date.parse(withZone);
  return Number.isFinite(ms) ? ms : null;
}

function isSaleExpired(
  item: {
    sale_price?: string | number | null;
    date_on_sale_to_gmt?: string | null;
    date_on_sale_to?: string | null;
  },
  nowMs: number,
): boolean {
  const hasSale =
    String(item.sale_price ?? "").trim() !== "" ||
    Boolean(item.date_on_sale_to_gmt || item.date_on_sale_to);
  if (!hasSale) return false;
  const toMs = item.date_on_sale_to_gmt
    ? parseGmtMs(item.date_on_sale_to_gmt)
    : item.date_on_sale_to
      ? Date.parse(item.date_on_sale_to)
      : null;
  return toMs != null && Number.isFinite(toMs) && toMs < nowMs;
}

/**
 * 每日排程（Vercel Cron：台灣時間 00:05 = UTC 16:05）：
 * 1. 觸發 WordPress wp-cron.php（讓 ATM 逾期取消、排程促銷等 WP 任務正常執行）
 * 2. 掃描 WooCommerce 促銷中商品，清除已過期的特價與排程並刷新首頁／列表快取
 */
export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = req.headers.get("authorization") || "";
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
    }
  }

  const base = (process.env.WC_API_BASE || "").replace(/\/$/, "");
  const key = process.env.WC_CONSUMER_KEY || "";
  const secret = process.env.WC_CONSUMER_SECRET || "";
  if (!base || !key || !secret) {
    return NextResponse.json(
      { ok: false, message: "Missing WC_API_BASE / WC credentials" },
      { status: 500 },
    );
  }

  const auth = "Basic " + Buffer.from(`${key}:${secret}`).toString("base64");
  const nowMs = Date.now();

  // 1. 觸發 WordPress WP-Cron
  let wpCronStatus: number | string = "skipped";
  try {
    const cronRes = await fetch(`${base}/wp-cron.php?doing_wp_cron`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    wpCronStatus = cronRes.status;
  } catch (err) {
    wpCronStatus = err instanceof Error ? err.message : "error";
  }

  // 2. 掃描 WooCommerce 促銷中商品並清除已過期特價
  let checkedProducts = 0;
  let clearedProducts = 0;
  let clearedVariations = 0;
  const errors: string[] = [];

  try {
    const res = await fetch(`${base}/wp-json/wc/v3/products?per_page=100`, {
      headers: { Authorization: auth },
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, wpCronStatus, message: `WC products HTTP ${res.status}` },
        { status: 502 },
      );
    }
    const products = (await res.json()) as Array<{
      id: number;
      type?: string;
      on_sale?: boolean;
      sale_price?: string | null;
      date_on_sale_to_gmt?: string | null;
      date_on_sale_to?: string | null;
    }>;

    for (const p of products) {
      if (!p.on_sale && !p.sale_price) continue;
      checkedProducts++;

      if (p.type === "variable") {
        const vr = await fetch(
          `${base}/wp-json/wc/v3/products/${p.id}/variations?per_page=100`,
          { headers: { Authorization: auth }, cache: "no-store" },
        );
        if (!vr.ok) {
          errors.push(`product #${p.id} variations HTTP ${vr.status}`);
          continue;
        }
        const vars = (await vr.json()) as Array<{
          id: number;
          sale_price?: string | null;
          date_on_sale_to_gmt?: string | null;
          date_on_sale_to?: string | null;
        }>;
        const expired = vars.filter((v) => isSaleExpired(v, nowMs));
        if (!expired.length) continue;

        const ur = await fetch(
          `${base}/wp-json/wc/v3/products/${p.id}/variations/batch`,
          {
            method: "POST",
            headers: {
              Authorization: auth,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              update: expired.map((v) => ({
                id: v.id,
                sale_price: "",
                date_on_sale_from: null,
                date_on_sale_to: null,
              })),
            }),
          },
        );
        if (!ur.ok) {
          errors.push(`product #${p.id} batch HTTP ${ur.status}`);
          continue;
        }
        clearedProducts++;
        clearedVariations += expired.length;
      } else if (isSaleExpired(p, nowMs)) {
        const ur = await fetch(`${base}/wp-json/wc/v3/products/${p.id}`, {
          method: "PUT",
          headers: {
            Authorization: auth,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sale_price: "",
            date_on_sale_from: null,
            date_on_sale_to: null,
          }),
        });
        if (!ur.ok) {
          errors.push(`product #${p.id} update HTTP ${ur.status}`);
          continue;
        }
        clearedProducts++;
      }
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "unknown error");
  }

  let revalidated = false;
  if (clearedProducts > 0 || clearedVariations > 0) {
    try {
      revalidatePath("/");
      revalidatePath("/products");
      revalidated = true;
    } catch {
      // ignore
    }
  }

  return NextResponse.json(
    {
      ok: errors.length === 0,
      ranAt: new Date(nowMs).toISOString(),
      wpCronStatus,
      checkedProducts,
      clearedProducts,
      clearedVariations,
      revalidated,
      ...(errors.length ? { errors } : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
