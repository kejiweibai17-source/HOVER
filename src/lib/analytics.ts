/**
 * GA4 自訂事件（經由 GTM dataLayer）。
 * GTM 需設定「自訂事件」觸發條件＋GA4 事件代碼，事件才會進到 GA4。
 * ⚠️ 只送欄位名稱／錯誤類型等非個資內容，絕不可放入 Email、姓名、電話等使用者輸入值。
 */
type EventParams = Record<string, string | number | boolean | undefined>;

export function trackEvent(event: string, params: EventParams = {}): void {
  if (typeof window === "undefined") return;
  try {
    const w = window as unknown as { dataLayer?: unknown[] };
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ event, ...params });
  } catch {
    /* 追蹤失敗不影響使用者操作 */
  }
}
