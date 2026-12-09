// app/cart/client.jsx
"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link } from "next-view-transitions";
import { useSearchParams, useRouter } from "next/navigation";
import HoverIcon from "@/components/hover/HoverIcon";
import {
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  MapPin,
  Truck,
  CreditCard,
  Trash2,
  Plus,
  Minus,
  CheckCircle2,
  Crown,
  AlertCircle,
  X,
  Copy,
  ChevronUp,
} from "lucide-react";
import { useCartStore } from "@/lib/cartStore";
import { useAuthStore } from "@/lib/authStore";
import { clearCheckoutSession } from "@/lib/checkoutSession";
import {
  DEFAULT_SHIPPING,
  cartQualifiesForProductFreeShipping,
  shippingFeeFor,
} from "@/lib/shippingDefaults";
import { useShippingSettings } from "@/lib/useShippingSettings";
import { buildCartOrderSummary } from "@/lib/orderSummary";
import { readRefFromDocumentCookie } from "@/lib/affiliate";
import {
  colorSwatchBackground,
  guessColorHex,
  parseSwatchHexes,
} from "@/lib/productColors";
import OrderSummaryRows from "@/components/order/OrderSummaryRows";
import {
  isValidLoveCode,
  isValidMobileCarrier,
  isValidTwTaxId,
  normalizeTwTaxId,
  normalizeMobileCarrier,
} from "@/lib/invoicePreference";
import { formatProductPrice, pageScrollBehavior } from "@/lib/utils";
import CartThumbImg from "@/components/cart/CartThumbImg";
import ConfirmDialog from "@/components/hover/ConfirmDialog";
import {
  findPromotionVariant,
  isPoolVariantInStock,
  promotionChoicePool,
  promotionStockBlockMessage,
} from "@/lib/promotions";

// ✅ 內建輕量版：台灣縣市與鄉鎮區字典
const TW_CITIES = {
  基隆市: [
    "仁愛區",
    "信義區",
    "中正區",
    "中山區",
    "安樂區",
    "暖暖區",
    "七堵區",
  ],
  臺北市: [
    "中正區",
    "大同區",
    "中山區",
    "松山區",
    "大安區",
    "萬華區",
    "信義區",
    "士林區",
    "北投區",
    "內湖區",
    "南港區",
    "文山區",
  ],
  新北市: [
    "板橋區",
    "三重區",
    "中和區",
    "永和區",
    "新莊區",
    "新店區",
    "樹林區",
    "鶯歌區",
    "三峽區",
    "淡水區",
    "汐止區",
    "瑞芳區",
    "土城區",
    "蘆洲區",
    "五股區",
    "泰山區",
    "林口區",
    "深坑區",
    "石碇區",
    "坪林區",
    "三芝區",
    "石門區",
    "八里區",
    "平溪區",
    "雙溪區",
    "貢寮區",
    "金山區",
    "萬里區",
    "烏來區",
  ],
  桃園市: [
    "桃園區",
    "中壢區",
    "大溪區",
    "楊梅區",
    "蘆竹區",
    "大園區",
    "龜山區",
    "八德區",
    "平鎮區",
    "新屋區",
    "觀音區",
    "復興區",
  ],
  新竹市: ["東區", "北區", "香山區"],
  新竹縣: [
    "竹北市",
    "竹東鎮",
    "新埔鎮",
    "關西鎮",
    "湖口鄉",
    "新豐鄉",
    "芎林鄉",
    "橫山鄉",
    "北埔鄉",
    "寶山鄉",
    "五峰鄉",
    "尖石鄉",
    "峨眉鄉",
  ],
  苗栗縣: [
    "苗栗市",
    "苑裡鎮",
    "通霄鎮",
    "竹南鎮",
    "頭份市",
    "後龍鎮",
    "卓蘭鎮",
    "大湖鄉",
    "公館鄉",
    "銅鑼鄉",
    "南庄鄉",
    "頭屋鄉",
    "三義鄉",
    "西湖鄉",
    "造橋鄉",
    "三灣鄉",
    "獅潭鄉",
    "泰安鄉",
  ],
  臺中市: [
    "中區",
    "東區",
    "南區",
    "西區",
    "北區",
    "西屯區",
    "南屯區",
    "北屯區",
    "豐原區",
    "東勢區",
    "大甲區",
    "清水區",
    "沙鹿區",
    "梧棲區",
    "后里區",
    "神岡區",
    "潭子區",
    "大雅區",
    "新社區",
    "石岡區",
    "外埔區",
    "大安區",
    "烏日區",
    "大肚區",
    "龍井區",
    "霧峰區",
    "太平區",
    "大里區",
    "和平區",
  ],
  彰化縣: [
    "彰化市",
    "鹿港鎮",
    "和美鎮",
    "線西鄉",
    "伸港鄉",
    "福興鄉",
    "秀水鄉",
    "花壇鄉",
    "芬園鄉",
    "員林市",
    "大村鄉",
    "埔鹽鄉",
    "埔心鄉",
    "永靖鄉",
    "社頭鄉",
    "二水鄉",
    "田尾鄉",
    "埤頭鄉",
    "芳苑鄉",
    "二林鎮",
    "大城鄉",
    "竹塘鄉",
    "溪州鄉",
    "田中鎮",
    "北斗鎮",
    "溪湖鎮",
  ],
  南投縣: [
    "南投市",
    "埔里鎮",
    "草屯鎮",
    "竹山鎮",
    "集集鎮",
    "名間鄉",
    "鹿谷鄉",
    "中寮鄉",
    "魚池鄉",
    "國姓鄉",
    "水里鄉",
    "信義鄉",
    "仁愛鄉",
  ],
  雲林縣: [
    "斗六市",
    "斗南鎮",
    "虎尾鎮",
    "西螺鎮",
    "土庫鎮",
    "北港鎮",
    "古坑鄉",
    "大埤鄉",
    "莿桐鄉",
    "林內鄉",
    "二崙鄉",
    "崙背鄉",
    "麥寮鄉",
    "東勢鄉",
    "褒忠鄉",
    "臺西鄉",
    "元長鄉",
    "四湖鄉",
    "口湖鄉",
    "水林鄉",
  ],
  嘉義市: ["東區", "西區"],
  嘉義縣: [
    "太保市",
    "朴子市",
    "布袋鎮",
    "大林鎮",
    "民雄鄉",
    "溪口鄉",
    "新港鄉",
    "六腳鄉",
    "東石鄉",
    "義竹鄉",
    "鹿草鄉",
    "水上鄉",
    "中埔鄉",
    "竹崎鄉",
    "梅山鄉",
    "番路鄉",
    "大埔鄉",
    "阿里山鄉",
  ],
  臺南市: [
    "新營區",
    "鹽水區",
    "白河區",
    "柳營區",
    "後壁區",
    "東山區",
    "麻豆區",
    "下營區",
    "六甲區",
    "官田區",
    "大內區",
    "佳里區",
    "學甲區",
    "西港區",
    "七股區",
    "將軍區",
    "北門區",
    "新化區",
    "善化區",
    "新市區",
    "安定區",
    "山上區",
    "玉井區",
    "楠西區",
    "南化區",
    "左鎮區",
    "仁德區",
    "歸仁區",
    "關廟區",
    "龍崎區",
    "永康區",
    "東區",
    "南區",
    "北區",
    "安南區",
    "安平區",
    "中西區",
  ],
  高雄市: [
    "鹽埕區",
    "鼓山區",
    "左營區",
    "楠梓區",
    "三民區",
    "新興區",
    "前金區",
    "苓雅區",
    "前鎮區",
    "前鎮區",
    "旗津區",
    "小港區",
    "鳳山區",
    "林園區",
    "大寮區",
    "大樹區",
    "大社區",
    "仁武區",
    "鳥松區",
    "岡山區",
    "橋頭區",
    "燕巢區",
    "田寮區",
    "阿蓮區",
    "路竹區",
    "湖內區",
    "茄萣區",
    "永安區",
    "彌陀區",
    "梓官區",
    "旗山區",
    "美濃區",
    "六龜區",
    "甲仙區",
    "杉林區",
    "內門區",
    "茂林區",
    "桃源區",
    "那瑪夏區",
  ],
  屏東縣: [
    "屏東市",
    "潮州鎮",
    "東港鎮",
    "恆春鎮",
    "萬丹鄉",
    "長治鄉",
    "麟洛鄉",
    "九如鄉",
    "里港鄉",
    "鹽埔鄉",
    "高樹鄉",
    "萬巒鄉",
    "內埔鄉",
    "竹田鄉",
    "新埤鄉",
    "枋寮鄉",
    "新園鄉",
    "崁頂鄉",
    "林邊鄉",
    "南州鄉",
    "佳冬鄉",
    "琉球鄉",
    "車城鄉",
    "滿州鄉",
    "枋山鄉",
    "三地門鄉",
    "霧臺鄉",
    "瑪家鄉",
    "泰武鄉",
    "來義鄉",
    "春日鄉",
    "獅子鄉",
    "牡丹鄉",
  ],
  宜蘭縣: [
    "宜蘭市",
    "羅東鎮",
    "蘇澳鎮",
    "頭城鎮",
    "礁溪鄉",
    "壯圍鄉",
    "員山鄉",
    "冬山鄉",
    "五結鄉",
    "三星鄉",
    "大同鄉",
    "南澳鄉",
  ],
  花蓮縣: [
    "花蓮市",
    "鳳林鎮",
    "玉里鎮",
    "新城鄉",
    "吉安鄉",
    "壽豐鄉",
    "光復鄉",
    "豐濱鄉",
    "瑞穗鄉",
    "富里鄉",
    "秀林鄉",
    "萬榮鄉",
    "卓溪鄉",
  ],
  臺東縣: [
    "臺東市",
    "成功鎮",
    "關山鎮",
    "卑南鄉",
    "鹿野鄉",
    "池上鄉",
    "東河鄉",
    "長濱鄉",
    "太麻里鄉",
    "大武鄉",
    "綠島鄉",
    "海端鄉",
    "延平鄉",
    "金峰鄉",
    "達仁鄉",
    "蘭嶼鄉",
  ],
  澎湖縣: ["馬公市", "湖西鄉", "白沙鄉", "西嶼鄉", "望安鄉", "七美鄉"],
  金門縣: ["金城鎮", "金湖鎮", "金沙鎮", "金寧鄉", "烈嶼鄉", "烏坵鄉"],
  連江縣: ["南竿鄉", "北竿鄉", "莒光鄉", "東引鄉"],
};

const currency = (n) => formatProductPrice(n);

// HOVER 會員折扣（FRIENDS 無折扣 / EXCLUSIVE 正價 95 折）
const TIER_DISCOUNTS = {
  HOVER_FRIENDS: 1,
  HOVER_EXCLUSIVE: 0.95,
  // 舊 uflow 等級向下相容（視同 FRIENDS）
  U銅貴賓: 1,
  U銀貴賓: 1,
  U金貴賓: 1,
  UVIP貴賓: 1,
  UVVIP貴賓: 1,
};

// 核心計算邏輯
function calcPricing(
  items,
  shippingSettings = DEFAULT_SHIPPING,
  shipMethod = "711",
  couponDiscount = 0,
  tierDiscountRate = 1,
  promotionTotal = 0,
) {
  const baseSubtotal = items.reduce(
    (s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 0),
    0,
  );
  const safePromotionTotal = Math.max(0, Number(promotionTotal) || 0);
  const subtotal = baseSubtotal + safePromotionTotal;
  let memberDiscountAmount = 0;
  const regularSubtotal = items.reduce((s, it) => {
    if (it.onSale) return s;
    return s + (Number(it.price) || 0) * (Number(it.qty) || 0);
  }, 0);
  if (tierDiscountRate < 1 && regularSubtotal > 0)
    memberDiscountAmount = Math.round(regularSubtotal * (1 - tierDiscountRate));

  const subtotalAfterMember = Math.max(0, baseSubtotal - memberDiscountAmount);
  const safeCouponDiscount = Math.min(
    Math.max(Number(couponDiscount) || 0, 0),
    subtotalAfterMember,
  );
  const finalSubtotal =
    Math.max(0, subtotalAfterMember - safeCouponDiscount) + safePromotionTotal;
  const freeShipThreshold = shippingSettings.freeShipThreshold || 2000;
  // 僅含指定免運商品、且無加價購／贈品時免運
  const productFreeShipping =
    safePromotionTotal <= 0 && cartQualifiesForProductFreeShipping(items);
  const shipping = shippingFeeFor(
    finalSubtotal,
    shipMethod,
    {
      ...shippingSettings,
      freeShipThreshold,
    },
    { forceFree: productFreeShipping },
  );
  const total = finalSubtotal + shipping;
  const needForFreeShip = productFreeShipping
    ? 0
    : Math.max(0, freeShipThreshold - finalSubtotal);

  return {
    subtotal,
    baseSubtotal,
    promotionTotal: safePromotionTotal,
    memberDiscountAmount,
    couponDiscount: safeCouponDiscount,
    discountedSubtotal: finalSubtotal,
    shipping,
    total,
    needForFreeShip,
    freeShipThreshold,
    productFreeShipping,
  };
}

// 結帳折扣碼改由 /api/checkout/validate-coupon 驗證 WooCommerce 優惠券

function buildCheckoutPricing(
  pricing,
  shipMethod,
  couponDiscount = 0,
  shippingSettings = DEFAULT_SHIPPING,
  originalBase = null,
) {
  const promotionTotal = Math.max(0, Number(pricing.promotionTotal) || 0);
  // 方案 B：合作夥伴優惠以商品原價計算時，小計改顯示原價（總額不變）
  const useOriginal = typeof originalBase === "number" && originalBase > 0;
  const subtotal = useOriginal
    ? originalBase + promotionTotal
    : pricing.subtotal;
  const baseSubtotal = useOriginal
    ? originalBase
    : pricing.baseSubtotal ?? subtotal;
  const memberDiscount = pricing.memberDiscountAmount || 0;
  const subtotalAfterMember = Math.max(0, baseSubtotal - memberDiscount);
  const safeCoupon = Math.min(
    Math.max(Number(couponDiscount) || 0, 0),
    subtotalAfterMember,
  );
  const finalSubtotal =
    Math.max(0, subtotalAfterMember - safeCoupon) + promotionTotal;
  const freeShipThreshold =
    shippingSettings.freeShipThreshold || pricing.freeShipThreshold || 2000;
  const productFreeShipping = Boolean(pricing.productFreeShipping);
  const shipping = shippingFeeFor(
    finalSubtotal,
    shipMethod,
    {
      ...shippingSettings,
      freeShipThreshold,
    },
    { forceFree: productFreeShipping },
  );

  return {
    subtotal,
    baseSubtotal,
    promotionTotal,
    memberDiscountAmount: memberDiscount,
    couponDiscount: safeCoupon,
    activityDiscount: memberDiscount + safeCoupon,
    shipping,
    total: finalSubtotal + shipping,
    freeShipThreshold,
    productFreeShipping,
    isFreeShipping: shipping === 0 && finalSubtotal > 0,
  };
}

const INVOICE_DONATE_OPTIONS = [
  { name: "台灣之心愛護動物協會", code: "978" },
  { name: "家扶基金會", code: "8585" },
];

// UI Components
function Input({ label, error, ...props }) {
  return (
    <div className="w-full">
      <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5 ml-1">
        {label} {props.required && <span className="text-red-500">*</span>}
      </label>
      <input
        {...props}
        className={`w-full bg-white border ${
          error ? "border-red-500" : "border-gray-200"
        } rounded-lg px-4 py-3 text-sm transition-all focus:ring-2 focus:ring-[#2a514d] outline-none ${
          props.readOnly
            ? "bg-gray-50 text-gray-500 cursor-not-allowed border-dashed" // 🌟 已經自帶漂亮的 ReadOnly 樣式
            : ""
        }`}
      />
      {error && <p className="text-xs text-red-500 mt-1 ml-1">{error}</p>}
    </div>
  );
}

function Select({ label, error, options = [], value, onChange, placeholder }) {
  return (
    <div className="w-full">
      <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5 ml-1">
        {label} <span className="text-red-500">*</span>
      </label>
      <select
        value={value}
        onChange={onChange}
        className={`w-full bg-white border ${
          error ? "border-red-500" : "border-gray-200"
        } rounded-lg px-4 py-3 text-sm transition-all focus:ring-2 focus:ring-[#2a514d] outline-none appearance-none`}
      >
        <option value="" disabled hidden>
          {placeholder}
        </option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-red-500 mt-1 ml-1">{error}</p>}
    </div>
  );
}

function UpgradeBanner({ membership }) {
  if (!membership?.nextTierName || !membership?.nextNeedAmount) return null;
  return (
    <div className="bg-gradient-to-r from-[#fef9c3] to-[#fffbeb] border border-yellow-200 text-yellow-800 px-4 py-3 rounded-xl mb-6 flex items-start gap-3 shadow-sm">
      <Crown className="w-5 h-5 flex-shrink-0 mt-0.5 text-yellow-600" />
      <div className="text-sm">
        <p className="font-bold">
          再消費{" "}
          <span className="text-red-600 font-black">
            {currency(membership.nextNeedAmount)}
          </span>{" "}
          即可升等為{" "}
          <span className="text-black font-black">
            {membership.nextTierName}
          </span>
          ！
        </p>
        <p className="text-xs mt-1 opacity-80">
          升等後將享有專屬折扣與更多禮遇。
        </p>
      </div>
    </div>
  );
}

function FreeShippingProgress({ needForFreeShip, freeShipThreshold }) {
  const percentage = Math.min(
    100,
    Math.max(
      0,
      ((freeShipThreshold - needForFreeShip) / freeShipThreshold) * 100,
    ),
  );
  const isFree = needForFreeShip === 0;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 mb-6 shadow-sm">
      <div className="flex justify-between items-end mb-2">
        <div className="text-sm font-bold text-gray-800">
          {isFree ? (
            <span className="text-[#2a514d] flex items-center gap-1">
              <CheckCircle2 size={16} /> 已達免運門檻！
            </span>
          ) : (
            <span>
              再消費{" "}
              <span className="text-rose-600 font-black">
                {currency(needForFreeShip)}
              </span>{" "}
              即可享全館免運
            </span>
          )}
        </div>
        <div className="text-xs text-gray-500">
          滿 {currency(freeShipThreshold)} 免運
        </div>
      </div>
      <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-500 ease-out rounded-full ${isFree ? "bg-[#2a514d]" : "bg-rose-500"}`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

/* ── HOVER Checkout UI helpers ── */
const hoverInputCls =
  "w-full border-0 border-b border-[#bbb] bg-transparent pb-2 pt-1 text-[14px] text-black placeholder-[#aaa] outline-none transition-colors focus:border-black disabled:cursor-not-allowed disabled:opacity-50";
const hoverSelectCls =
  "w-full cursor-pointer border-0 border-b border-[#bbb] bg-transparent pb-2 pt-1 text-[14px] text-black outline-none transition-colors focus:border-black appearance-none";

function CheckoutSectionTitle({ children }) {
  return (
    <h2 className="mb-5 border-b border-black pb-2 text-[15px] font-bold text-black">
      {children}
    </h2>
  );
}

function CheckoutReviewRow({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2 text-[14px] text-black">
      <span className="shrink-0">{label}</span>
      <span className="min-w-0 text-right leading-relaxed">{children || "—"}</span>
    </div>
  );
}

function formatCheckoutPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return String(phone || "").trim() || "—";
}

function checkoutShipLabel(shipMethod) {
  if (shipMethod === "711") return "7-11 店到店";
  if (shipMethod === "CVS") return "全家 店到店";
  if (shipMethod === "000") return "宅配";
  return "—";
}

function checkoutPayLabel(payMethod) {
  if (payMethod === "card") return "信用卡一次付清";
  if (payMethod === "atm") return "ATM 虛擬轉帳";
  return "—";
}

function checkoutInvoiceLabel(invoiceType) {
  if (invoiceType === "cloud") return "雲端電子發票";
  if (invoiceType === "carrier") return "手機載具";
  if (invoiceType === "triple") return "三聯式發票";
  if (invoiceType === "donate") return "捐贈發票";
  return "—";
}

function HoverRadio({ checked, onChange, label, name }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-[14px] text-black">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="h-4 w-4 accent-[#2a514d]"
      />
      <span>{label}</span>
    </label>
  );
}

function HoverUnderlineInput({ error, className = "", ...props }) {
  return (
    <div>
      <input
        {...props}
        className={`${hoverInputCls} ${error ? "border-red-500" : ""} ${className}`}
      />
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
    </div>
  );
}

function HoverSelect({ error, options = [], placeholder, value, onChange }) {
  return (
    <div>
      <select
        value={value}
        onChange={onChange}
        className={`${hoverSelectCls} ${error ? "border-red-500" : ""} ${!value ? "text-[#aaa]" : ""}`}
      >
        <option value="" disabled>
          {placeholder}
        </option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
    </div>
  );
}

function CartBreadcrumb({ currentStep, onStepClick }) {
  const steps = [
    { step: 1, zh: "購物袋", en: "SHOPPING BAG" },
    { step: 2, zh: "結帳", en: "CHECKOUT" },
  ];

  return (
    <nav
      aria-label="購物流程"
      className="mx-auto max-w-[1300px] px-4 pb-10 pt-8 md:px-8"
    >
      <ol className="flex items-center justify-center">
        {steps.map((s, i) => {
          const isActive = currentStep === s.step;
          const isPast = currentStep > s.step;
          const canClick = isPast && onStepClick;

          return (
            <li key={s.step} className="flex items-center">
              {i > 0 && (
                <span
                  aria-hidden
                  className={`mx-4 h-px w-10 md:mx-6 md:w-16 ${
                    isPast || isActive ? "bg-[#2a514d]" : "bg-[#ddd]"
                  }`}
                />
              )}
              {canClick ? (
                <button
                  type="button"
                  onClick={() => onStepClick(s.step)}
                  className="group flex flex-col items-center gap-2 transition-opacity hover:opacity-70"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#2a514d] bg-[#2a514d] text-[12px] font-semibold text-white">
                    {s.step}
                  </span>
                  <span className="text-[12px] font-medium text-[#2a514d]">
                    {s.zh}
                  </span>
                </button>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full border text-[12px] font-semibold ${
                      isActive
                        ? "border-[#2a514d] bg-[#2a514d] text-white"
                        : "border-[#ccc] bg-white text-[#bbb]"
                    }`}
                  >
                    {s.step}
                  </span>
                  <span
                    className={`text-[12px] ${
                      isActive ? "font-medium text-[#2a514d]" : "text-[#bbb]"
                    }`}
                  >
                    {s.zh}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function getItemMeta(it) {
  const opts = it.options ? Object.values(it.options).filter(Boolean) : [];
  if (opts.length >= 2) return { color: opts[0], size: opts[1] };
  if (opts.length === 1) return { color: opts[0], size: "" };

  if (it.variant) {
    const parts = String(it.variant)
      .split(" / ")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) return { color: parts[0], size: parts[1] };
    if (parts.length === 1) return { color: parts[0], size: "" };
  }

  const idParts = String(it.id || "").split("-");
  if (idParts.length >= 2) {
    return {
      color: idParts[idParts.length - 2],
      size: idParts[idParts.length - 1],
    };
  }

  return { color: it.color || "", size: it.size || "" };
}

function getProductHref(it) {
  if (it.slug) return `/products/${it.slug}`;
  return null;
}

function CheckoutProductThumb({ item }) {
  const href = getProductHref(item);
  const raw = item.image || item.img || "/images/hover/product-1.jpg";
  const alt = item.name || item.title || "商品";

  const thumb = (
    <div className="relative h-[68px] w-[52px] shrink-0 overflow-hidden bg-[#e8e6e2]">
      <CartThumbImg
        src={raw}
        alt={alt}
        width={52}
        height={68}
        loading="eager"
        fetchPriority="high"
        className="h-full w-full object-cover"
      />
    </div>
  );

  if (!href) return thumb;

  return (
    <Link href={href} className="block transition-opacity hover:opacity-80">
      {thumb}
    </Link>
  );
}

function poolOptionKey(variant) {
  return `${Number(variant?.productId) || 0}:${Number(variant?.variationId) || 0}`;
}

function parsePoolOptionKey(key) {
  const [productId, variationId] = String(key || "0:0")
    .split(":")
    .map((part) => Number(part) || 0);
  return { productId, variationId };
}

function colorSwatchHex(label = "") {
  return guessColorHex(label);
}

const COLOR_WORD_RE = /色|黑|白|灰|米|棕|藍|綠|紅|粉|卡其|杏|駝|Navy|navy|Brown|brown/;

function looksLikeColorLabel(label) {
  const text = String(label || "").trim();
  if (!text) return false;
  return COLOR_WORD_RE.test(text);
}

function variantColorLabel(variant) {
  if (variant?.colorLabel) return variant.colorLabel;
  const name = String(variant?.name || "");
  const match = name.match(/[-–—]\s*(.+)$/);
  if (!match) return name || "規格";
  const parts = match[1]
    .split(/[,，／\/|｜]/)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts[parts.length - 1] || name || "規格";
}

/** 只取尺寸（如 F），絕不回傳固定顏色。 */
function variantSizeLabel(variant) {
  const fromApi = String(variant?.sizeLabel || "").trim();
  if (fromApi) {
    const parts = fromApi
      .split(/[,，／\/|｜]/)
      .map((part) => part.trim())
      .filter(Boolean)
      .filter((part) => !looksLikeColorLabel(part));
    if (parts.length) return parts[0];
  }
  const name = String(variant?.name || "");
  const match = name.match(/[-–—]\s*(.+)$/);
  if (!match) return "";
  const parts = match[1]
    .split(/[,，／\/|｜]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const sizeParts = parts.slice(0, -1).filter((part) => !looksLikeColorLabel(part));
    return sizeParts[0] || "";
  }
  if (parts.length === 1 && !looksLikeColorLabel(parts[0])) {
    return parts[0];
  }
  return "";
}

function isRandomColorGift(promotion) {
  if (promotion?.type !== "gift") return false;
  if (promotion.randomColor) return true;
  // 活動名稱常已標「顏色隨機出貨」，即使 API 旗標漏傳也走隨機副標
  return /顏色隨機/.test(String(promotion?.name || ""));
}

function giftDetailLine(promotion) {
  const qty = Number(promotion.rewardQty) || 1;
  if (isRandomColorGift(promotion)) {
    const pool = promotionChoicePool(promotion);
    const size =
      variantSizeLabel(pool[0]) ||
      variantSizeLabel(promotion.product) ||
      "";
    return size
      ? `${size}｜顏色隨機出貨｜贈送 ${qty} 件`
      : `顏色隨機出貨｜贈送 ${qty} 件`;
  }
  return `${promotion.product?.name || "贈品"}／贈送 ${qty} 件`;
}

/** 去掉 Woo 變體名稱後綴（如「經典緹花中筒襪 - F, 黑」→「經典緹花中筒襪」）。 */
function productBaseName(name) {
  return String(name || "")
    .replace(/\s+[-–—]\s+[^-–—]+$/, "")
    .trim();
}

function variantColorOnly(variant) {
  if (variant?.colorLabel) return variant.colorLabel;
  const match = String(variant?.name || "").match(/[-–—]\s*(.+)$/);
  if (!match) return "";
  const parts = match[1]
    .split(/[,，／\/|｜]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const last = parts[parts.length - 1] || "";
  return looksLikeColorLabel(last) ? last : "";
}

function checkoutPromotionTitle(promotion, chosen) {
  const label = promotion.type === "gift" ? "滿額贈" : "加購價";
  const name =
    productBaseName(chosen?.name) ||
    productBaseName(promotion.product?.name) ||
    (promotion.type === "gift" ? "贈品" : "加購商品");
  return `${label}｜${name}`;
}

/** 金額明細「加購｜商品名」列（不含贈品 0 元） */
function buildAddonSummaryRows(selectedPromotions = []) {
  return selectedPromotions
    .filter((promotion) => promotion?.type === "addon")
    .map((promotion) => {
      const qty = Math.max(1, Number(promotion.selectedQty) || 1);
      const chosen =
        findPromotionVariant(
          promotion,
          promotion.selectedProductId,
          promotion.selectedVariationId,
        ) || promotion.product;
      const name =
        productBaseName(chosen?.name) ||
        productBaseName(promotion.product?.name) ||
        "加購商品";
      const amount =
        Math.max(0, Number(promotion.purchasePrice) || 0) * qty;
      return {
        label: qty > 1 ? `加購｜${name} ×${qty}` : `加購｜${name}`,
        amount,
      };
    })
    .filter((row) => row.amount > 0);
}

function checkoutPromotionDetail(promotion, chosen, qty) {
  if (promotion.type === "gift") {
    if (isRandomColorGift(promotion)) return giftDetailLine(promotion);
    const product = chosen || promotion.product;
    return [
      variantSizeLabel(product),
      variantColorOnly(product),
      `贈送 ${qty} 件`,
    ]
      .filter(Boolean)
      .join("｜");
  }
  return [variantSizeLabel(chosen), variantColorOnly(chosen), `數量 ${qty}`]
    .filter(Boolean)
    .join("｜");
}

function PromotionOfferCard({
  promotion,
  selected,
  selectedPromotion,
  cartItems = [],
  onToggle,
  onQuantity,
  onSelectVariant,
}) {
  const pool = promotionChoicePool(promotion);
  const [draftKey, setDraftKey] = React.useState(() => {
    const initial =
      findPromotionVariant(
        promotion,
        selectedPromotion?.productId,
        selectedPromotion?.variationId,
      ) ||
      pool.find((item) => isPoolVariantInStock(item, cartItems)) ||
      pool[0] ||
      promotion.product;
    return poolOptionKey(initial);
  });

  React.useEffect(() => {
    if (!selectedPromotion) return;
    setDraftKey(
      poolOptionKey(
        findPromotionVariant(
          promotion,
          selectedPromotion.productId,
          selectedPromotion.variationId,
        ) || promotion.product,
      ),
    );
  }, [
    selectedPromotion?.productId,
    selectedPromotion?.variationId,
    promotion,
    selectedPromotion,
  ]);

  const draft = parsePoolOptionKey(draftKey);
  const matchedVariant = findPromotionVariant(
    promotion,
    draft.productId,
    draft.variationId,
  );
  const selectedInPool =
    matchedVariant &&
    pool.some(
      (item) =>
        Number(item.productId) === Number(matchedVariant.productId) &&
        Number(item.variationId || 0) ===
          Number(matchedVariant.variationId || 0),
    );
  const selectedVariant =
    (selectedInPool ? matchedVariant : null) ||
    pool.find((item) => isPoolVariantInStock(item, cartItems)) ||
    pool[0] ||
    promotion.product;
  const stockBlock = promotionStockBlockMessage(
    promotion,
    cartItems,
    selectedVariant,
  );
  const giftOutOfStock =
    promotion.type === "gift" &&
    (!promotion.inStock || Boolean(stockBlock));
  const addonOutOfStock =
    promotion.type === "addon" &&
    (!promotion.inStock ||
      !pool.some((item) => isPoolVariantInStock(item, cartItems)));
  const disabled =
    !selected &&
    (!promotion.eligible ||
      Boolean(stockBlock) ||
      giftOutOfStock ||
      addonOutOfStock ||
      (promotion.type === "addon" &&
        selectedVariant &&
        !isPoolVariantInStock(selectedVariant, cartItems)));
  let actionLabel = "加購";
  if (selected) {
    actionLabel = "移除";
  } else if (promotion.type === "gift") {
    actionLabel = giftOutOfStock ? "已贈完" : "領取";
  } else if (addonOutOfStock) {
    actionLabel = "已售完";
  }

  const regularPrice = Number(selectedVariant?.regularPrice) || 0;
  const showAddonChoice =
    promotion.type === "addon" && pool.length > 1 && !addonOutOfStock;
  const displayProduct =
    promotion.type === "gift"
      ? pool.find((item) => item?.image) ||
        selectedVariant ||
        promotion.product
      : selectedVariant || promotion.product;
  const thumb =
    displayProduct?.image ||
    selectedVariant?.image ||
    promotion.product?.image ||
    pool.find((item) => item?.image)?.image ||
    "";
  const productName =
    productBaseName(displayProduct?.name) ||
    productBaseName(promotion.product?.name) ||
    (promotion.type === "gift" ? "贈品" : "加購商品");
  const productSlug =
    displayProduct?.slug ||
    selectedVariant?.slug ||
    promotion.product?.slug ||
    pool.find((item) => item?.slug)?.slug ||
    "";
  const productHref = productSlug ? `/products/${productSlug}` : null;
  const campaignName = String(promotion.name || "").trim();
  // 活動文案常含商品名（如「滿 NT.3,500 贈 HOVER 經典帆布托特包」），不可用 includes 誤藏
  const showCampaign =
    campaignName !== "" && campaignName !== productName;

  const ProductTitle = ({ className = "" }) =>
    productHref ? (
      <Link
        href={productHref}
        className={`text-[13px] font-medium leading-snug text-black underline-offset-2 transition-opacity hover:opacity-70 hover:underline ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {productName}
      </Link>
    ) : (
      <p
        className={`text-[13px] font-medium leading-snug text-black ${className}`}
      >
        {productName}
      </p>
    );

  const colorSwatches = showAddonChoice ? (
    <div className="flex flex-wrap items-center justify-center gap-3">
      {pool.map((variant) => {
        const available = isPoolVariantInStock(variant, cartItems);
        const active =
          poolOptionKey(variant) === poolOptionKey(selectedVariant);
        const label = variantColorLabel(variant);
        const displayLabel =
          /色$/.test(label) || label.length > 2 ? label : `${label}色`;
        const hex = colorSwatchHex(label);
        const isLight = ["#ffffff", "#e8dfd0", "#e8d5b7", "#f9a8d4"].includes(
          hex,
        );
        return (
          <button
            key={poolOptionKey(variant)}
            type="button"
            disabled={!available}
            onClick={() => {
              setDraftKey(poolOptionKey(variant));
              onSelectVariant?.(
                promotion,
                variant.productId,
                variant.variationId,
              );
            }}
            className={`flex flex-col items-center gap-1 ${
              available ? "" : "cursor-not-allowed opacity-40"
            }`}
            title={available ? displayLabel : `${displayLabel}（已售完）`}
          >
            <span
              className={`h-7 w-7 rounded-full border ${
                active
                  ? "border-[#2a514d] ring-1 ring-[#2a514d] ring-offset-1"
                  : "border-[#ccc]"
              }`}
              style={{
                background: colorSwatchBackground(
                  parseSwatchHexes(hex, displayLabel),
                ),
              }}
            >
              {isLight ? (
                <span className="block h-full w-full rounded-full border border-[#e5e5e5]" />
              ) : null}
            </span>
            <span
              className={`text-[11px] ${
                active ? "text-[#2a514d]" : "text-[#666]"
              }`}
            >
              {displayLabel}
            </span>
          </button>
        );
      })}
    </div>
  ) : null;

  const thumbNode = thumb ? (
    <div className="h-16 w-12 shrink-0 overflow-hidden bg-[#f3f3f1]">
      <CartThumbImg
        src={thumb}
        alt={productName}
        width={48}
        height={64}
        loading="lazy"
        className="h-full w-full object-cover"
      />
    </div>
  ) : (
    <div className="h-16 w-12 shrink-0 bg-[#f3f3f1]" aria-hidden />
  );

  return (
    <div
      className={`flex items-center gap-3 border p-3 ${
        selected ? "border-[#2a514d] bg-[#f4f8f7]" : "border-[#ddd]"
      }`}
    >
      {productHref ? (
        <Link
          href={productHref}
          className="shrink-0 transition-opacity hover:opacity-80"
          onClick={(e) => e.stopPropagation()}
          aria-label={`查看 ${productName}`}
        >
          {thumbNode}
        </Link>
      ) : (
        thumbNode
      )}
      <div className="min-w-0 flex-1">
        <ProductTitle />
        {showCampaign ? (
          <p className="mt-0.5 truncate text-[11px] text-[#888]">
            {campaignName}
          </p>
        ) : null}
        {promotion.type === "gift" ? (
          <p className="mt-1 truncate text-[12px] text-[#666]">
            {giftDetailLine(promotion)}
          </p>
        ) : (
          <p className="mt-1 text-[12px]">
            <span className="font-medium text-[#c90000]">
              加購價 {currency(promotion.purchasePrice)}
            </span>
            {regularPrice > promotion.purchasePrice ? (
              <span className="ml-1 text-[#999]">
                （原價{" "}
                <span className="line-through">
                  {currency(regularPrice)}
                </span>
                ）
              </span>
            ) : null}
          </p>
        )}
        {giftOutOfStock || addonOutOfStock ? null : stockBlock ? (
          <p className="mt-1 text-[11px] text-[#c90000]">{stockBlock}</p>
        ) : promotion.remaining > 0 && promotion.inStock ? (
          <p className="mt-1 text-[11px] text-[#888]">
            {isScopedPromotion(promotion) ? "再購買指定商品" : "再消費"}{" "}
            {currency(promotion.remaining)} 即可選擇
          </p>
        ) : null}
      </div>
      {colorSwatches ? (
        <div className="shrink-0 px-1">{colorSwatches}</div>
      ) : null}
      <div className="shrink-0 self-center">
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            onToggle?.(promotion, {
              productId: selectedVariant?.productId,
              variationId: selectedVariant?.variationId,
            })
          }
          className={`min-w-[56px] px-3 py-2 text-[12px] transition-colors ${
            selected
              ? "bg-[#1e3d3a] text-white"
              : disabled
                ? "cursor-not-allowed bg-[#d0d0d0] text-white"
                : "bg-[#2a514d] text-white hover:bg-[#1e3d3a]"
          }`}
        >
          {actionLabel}
        </button>
        {selected &&
        promotion.type === "addon" &&
        promotion.limitQty > 1 ? (
          <div className="mt-2 flex items-center justify-between border border-[#ccc]">
            <button
              type="button"
              className="h-7 w-7"
              onClick={() =>
                onQuantity?.(
                  promotion.id,
                  Math.max(1, Number(selectedPromotion?.selectedQty || 1) - 1),
                )
              }
            >
              −
            </button>
            <span className="text-[12px]">
              {selectedPromotion?.selectedQty || 1}
            </span>
            <button
              type="button"
              className="h-7 w-7"
              disabled={
                Number(selectedPromotion?.selectedQty || 1) >= promotion.limitQty
              }
              onClick={() =>
                onQuantity?.(
                  promotion.id,
                  Math.min(
                    promotion.limitQty,
                    Number(selectedPromotion?.selectedQty || 1) + 1,
                  ),
                )
              }
            >
              ＋
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** 活動有設定「限定商品／限定分類」（非全館） */
function isScopedPromotion(promotion) {
  return (
    (promotion?.includeProductIds?.length || 0) > 0 ||
    (promotion?.includeCategoryIds?.length || 0) > 0
  );
}

function PromotionOffers({
  promotions = [],
  selectedPromotions = [],
  cartItems = [],
  onToggle,
  onQuantity,
  onSelectVariant,
}) {
  const selectedIds = new Set(selectedPromotions.map((item) => item.id));
  // 限定商品／分類的活動：購物袋裡沒有任何指定商品時不顯示，
  // 避免出現「再消費 NT$1」但買其他商品永遠不會達標的誤導。全館活動照常顯示。
  const visible = promotions.filter(
    (item) =>
      !isScopedPromotion(item) ||
      Number(item.qualifyingSubtotal) > 0 ||
      selectedIds.has(item.id),
  );
  const giftPromotions = visible.filter((item) => item.type === "gift");
  const addonPromotions = visible.filter((item) => item.type === "addon");
  if (!giftPromotions.length && !addonPromotions.length) return null;

  const sections = [
    { key: "gift", title: "滿額贈", items: giftPromotions },
    { key: "addon", title: "加價購", items: addonPromotions },
  ].filter((section) => section.items.length > 0);

  return (
    <div className="mt-8 space-y-8 border-t border-[#e8e8e8] pt-6">
      {sections.map((section) => (
        <section key={section.key}>
          <h2 className="mb-4 text-[15px] font-semibold text-black">
            {section.title}
          </h2>
          <div className="space-y-3">
            {section.items.map((promotion) => (
              <PromotionOfferCard
                key={promotion.id}
                promotion={promotion}
                selected={selectedIds.has(promotion.id)}
                selectedPromotion={selectedPromotions.find(
                  (item) => item.id === promotion.id,
                )}
                cartItems={cartItems}
                onToggle={onToggle}
                onQuantity={onQuantity}
                onSelectVariant={onSelectVariant}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// ✅ Cart Step 1 — 對齊設計稿（商品列＋金額摘要）
function CartStep({
  items,
  onUpdateQty,
  onRemove,
  onNext,
  pricing,
  membership,
  shipMethod,
  shippingSettings,
  promotions,
  selectedPromotions,
  onTogglePromotion,
  onPromotionQuantity,
  onSelectPromotionVariant,
}) {
  const [pendingRemove, setPendingRemove] = useState(null);
  const orderSummary = useMemo(
    () =>
      buildCartOrderSummary({
        subtotal: pricing.baseSubtotal ?? pricing.subtotal,
        extraRows: buildAddonSummaryRows(selectedPromotions),
        memberDiscountAmount: pricing.memberDiscountAmount,
        couponDiscount: pricing.couponDiscount,
        shipMethod,
        shippingSettings,
        finalSubtotal: pricing.discountedSubtotal,
        total: pricing.total,
      }),
    [pricing, shipMethod, shippingSettings, selectedPromotions],
  );

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center pb-32 pt-8 text-center">
        <HoverIcon name="cart" size={112} className="mb-6 opacity-40" alt="" />
        <p className="mb-2 text-[16px] font-medium text-black">購物袋是空的</p>
        <a
          href="/products"
          className="mt-4 text-[13px] tracking-widest text-[#2a514d] underline underline-offset-4 hover:opacity-60"
        >
          繼續購物
        </a>
      </div>
    );
  }

  const reachedFreeShip =
    pricing.needForFreeShip === 0 && pricing.discountedSubtotal > 0;
  const productFreeShipping = Boolean(pricing.productFreeShipping);

  return (
    <>
    <div className="mx-auto max-w-[640px] px-5 pb-16 pt-2 md:px-8">
      <div className="divide-y divide-[#e8e8e8] border-y border-[#e8e8e8]">
        {items.map((it) => {
          const { color, size } = getItemMeta(it);
          const variant =
            (it.variant && String(it.variant).replace(/\s*\/\s*/g, " / ")) ||
            (it.options &&
              Object.values(it.options)
                .filter(Boolean)
                .join(" / ")) ||
            [size, color].filter(Boolean).join(" / ");
          const lineTotal = Number(it.price) * (Number(it.qty) || 1);

          return (
            <div key={it.id} className="flex items-start gap-3 py-4">
              <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden bg-[#f5f5f3]">
                <CartThumbImg
                  src={it.image || it.img || "/images/hover/product-1.jpg"}
                  width={72}
                  height={72}
                  loading="eager"
                  className="h-full w-full object-cover"
                  alt={it.name || it.title}
                />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium leading-snug text-black">
                      {it.name || it.title}
                    </p>
                    <p className="mt-1 text-[12px] text-[#555]">
                      {[
                        variant || null,
                        Number(it.qty) > 1 ? `${it.qty}` : null,
                      ]
                        .filter(Boolean)
                        .join(" / ") || "—"}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="移除"
                    onClick={() =>
                      setPendingRemove({
                        id: it.id || it.wcProductId,
                        name: it.name || it.title || "此商品",
                      })
                    }
                    className="shrink-0 text-[#bbb] transition-colors hover:text-black"
                  >
                    <X className="h-[14px] w-[14px]" strokeWidth={1.5} />
                  </button>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <div className="flex h-8 w-[100px] items-center border border-black bg-white">
                    <button
                      type="button"
                      className="flex h-full w-8 items-center justify-center text-black transition-colors hover:bg-[#f0f0f0]"
                      onClick={() =>
                        onUpdateQty(it.id || it.wcProductId, it.qty - 1)
                      }
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-8 text-center text-[13px] font-medium">
                      {it.qty}
                    </span>
                    <button
                      type="button"
                      disabled={it.maxQty != null && it.qty >= it.maxQty}
                      className={`flex h-full w-8 items-center justify-center text-black transition-colors ${
                        it.maxQty != null && it.qty >= it.maxQty
                          ? "cursor-not-allowed opacity-40"
                          : "hover:bg-[#f0f0f0]"
                      }`}
                      onClick={() =>
                        onUpdateQty(it.id || it.wcProductId, it.qty + 1)
                      }
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <p className="shrink-0 text-[14px] font-medium text-black">
                    {currency(lineTotal)}
                  </p>
                </div>
                {it.maxQty != null && it.qty >= it.maxQty && (
                  <p className="mt-1 text-[11px] text-[#c90000]">已達庫存上限</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <PromotionOffers
        promotions={promotions}
        selectedPromotions={selectedPromotions}
        cartItems={items}
        onToggle={onTogglePromotion}
        onQuantity={onPromotionQuantity}
        onSelectVariant={onSelectPromotionVariant}
      />

      <div className="mt-8">
        <OrderSummaryRows
          summary={orderSummary}
          labelClassName="text-black"
          valueClassName="text-black"
          discountLabelClassName="text-black"
          discountValueClassName="text-[#c90000]"
          freeShipValueClassName="text-[#2a514d]"
          totalLabelClassName="text-[15px] font-semibold text-black"
          totalValueClassName="text-[18px] font-bold text-black"
          rowClassName="flex items-center justify-between gap-3"
          containerClassName="space-y-3 text-[14px]"
          showTotalDivider
          totalRowClassName="flex items-center justify-between"
        />

        {reachedFreeShip ? (
          <div className="mt-4 flex h-10 items-center justify-center bg-[#edf4f3] text-[13px] text-[#2a514d]">
            {productFreeShipping ? "✓ 本商品免運費" : "✓ 已達免運門檻"}
          </div>
        ) : pricing.needForFreeShip > 0 ? (
          <p className="mt-4 text-center text-[12px] text-[#888]">
            再消費 {currency(pricing.needForFreeShip)} 即可享免運費
          </p>
        ) : null}

        <button
          type="button"
          onClick={onNext}
          className="mt-4 flex h-[48px] w-full items-center justify-center bg-[#2a514d] text-[14px] tracking-widest text-white transition-colors hover:bg-[#1e3d3a] active:scale-[0.98]"
        >
          前往結帳
        </button>

        <a
          href="/products"
          className="mt-4 block text-center text-[13px] text-[#555] transition-opacity hover:opacity-70"
        >
          繼續購物 →
        </a>
      </div>
    </div>

    <ConfirmDialog
      open={Boolean(pendingRemove)}
      title="移除商品"
      message={`確定要從購物袋移除「${pendingRemove?.name || "此商品"}」嗎？`}
      confirmLabel="確定移除"
      cancelLabel="取消"
      onCancel={() => setPendingRemove(null)}
      onConfirm={() => {
        if (pendingRemove?.id != null) onRemove(pendingRemove.id);
        setPendingRemove(null);
      }}
    />
    </>
  );
}

// ✅ Cart Step 2 (Checkout)
function CheckoutStep({
  items,
  selectedPromotions = [],
  pricing,
  contact,
  setContact,
  addr,
  setAddr,
  shipMethod,
  setShipMethod,
  payMethod,
  setPayMethod,
  onPrev,
  onRequireLogin,
  onClearCart,
  membership,
  isLoggedIn,
  shippingSettings = DEFAULT_SHIPPING,
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [invoiceType, setInvoiceType] = useState("cloud");
  const [carrierCode, setCarrierCode] = useState("");
  const [invoiceTitle, setInvoiceTitle] = useState("");
  const [invoiceTaxId, setInvoiceTaxId] = useState("");
  const [donateCode, setDonateCode] = useState("");
  const [donateListOpen, setDonateListOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [discountCode, setDiscountCode] = useState("");
  const [couponError, setCouponError] = useState("");
  const [couponApplying, setCouponApplying] = useState(false);
  const [shipInfoOpen, setShipInfoOpen] = useState(false);
  const [myCouponsOpen, setMyCouponsOpen] = useState(false);
  const [myCoupons, setMyCoupons] = useState([]);
  const [myCouponsLoading, setMyCouponsLoading] = useState(false);
  const [myCouponsLoaded, setMyCouponsLoaded] = useState(false);
  const [copiedCouponCode, setCopiedCouponCode] = useState("");
  const myCouponsFetchRef = useRef(0);
  const MY_COUPONS_CACHE_KEY = "hover_usable_coupons_v1";

  const displayName = [addr.lastName, addr.firstName]
    .filter(Boolean)
    .join("")
    .trim();
  const setDisplayName = (v) =>
    setAddr({ ...addr, lastName: v, firstName: "" });

  const storeDisplay =
    addr.storeName || addr.storeId
      ? `${addr.storeName || "門市"}${addr.storeId ? ` (${addr.storeId})` : ""}`
      : "尚未選擇門市";
  const homeAddressDisplay = [addr.city, addr.district, addr.street]
    .filter(Boolean)
    .join("")
    .trim();

  const checkoutPricing = useMemo(() => {
    // 方案 B：合作夥伴優惠以原價計算時，取得商品原價小計
    const originalBaseSubtotal = items.reduce((sum, it) => {
      const unitPrice = Number(it.price) || 0;
      const regPrice = Number(it.regularPrice) || 0;
      const orig = regPrice > unitPrice ? regPrice : unitPrice;
      return sum + orig * (Number(it.qty) || 0);
    }, 0);
    return buildCheckoutPricing(
      pricing,
      shipMethod,
      appliedCoupon?.discount || 0,
      shippingSettings,
      appliedCoupon?.basis === "original" ? originalBaseSubtotal : null,
    );
  }, [pricing, items, shipMethod, appliedCoupon, shippingSettings]);

  const orderSummary = useMemo(
    () =>
      buildCartOrderSummary({
        subtotal: checkoutPricing.baseSubtotal ?? checkoutPricing.subtotal,
        extraRows: buildAddonSummaryRows(selectedPromotions),
        memberDiscountAmount: checkoutPricing.memberDiscountAmount,
        couponDiscount: checkoutPricing.couponDiscount,
        couponLabel: appliedCoupon
          ? appliedCoupon.isPartner
            ? `專屬優惠（${String(appliedCoupon.code || "").toUpperCase()}）`
            : `折扣（${appliedCoupon.code || appliedCoupon.label || "折扣碼"}）`
          : undefined,
        shipMethod,
        shippingSettings,
        finalSubtotal:
          (checkoutPricing.baseSubtotal ?? checkoutPricing.subtotal) -
          (checkoutPricing.memberDiscountAmount || 0) -
          (checkoutPricing.couponDiscount || 0) +
          (checkoutPricing.promotionTotal || 0),
        total: checkoutPricing.total,
      }),
    [
      checkoutPricing,
      shipMethod,
      shippingSettings,
      appliedCoupon,
      selectedPromotions,
    ],
  );

  const loadMyCoupons = useCallback(async () => {
    const refCode = readRefFromDocumentCookie();
    if (!isLoggedIn && !refCode) {
      setMyCoupons([]);
      setMyCouponsLoaded(true);
      try {
        sessionStorage.removeItem(MY_COUPONS_CACHE_KEY);
      } catch {
        /* ignore */
      }
      return;
    }

    const fetchId = ++myCouponsFetchRef.current;
    // 沒有現成清單才顯示 loading；有快取時維持可見、背景刷新
    setMyCoupons((current) => {
      if (current.length === 0) setMyCouponsLoading(true);
      return current;
    });
    try {
      const subtotalAfterMember = Math.max(
        0,
        Number(pricing?.subtotal || 0) - Number(pricing?.memberDiscountAmount || 0),
      );
      const qs = new URLSearchParams({
        subtotalAfterMember: String(subtotalAfterMember),
      });
      if (refCode) qs.set("ref", refCode);
      const res = await fetch(`/api/account/coupons/available?${qs}`, {
        cache: "no-store",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (fetchId !== myCouponsFetchRef.current) return;
      // available 已依門檻篩過；coupons 作備援時再濾 usable
      const list = (
        Array.isArray(data.available)
          ? data.available
          : Array.isArray(data.coupons)
            ? data.coupons.filter((c) => String(c?.status || "usable") === "usable")
            : []
      );
      setMyCoupons(list);
      try {
        sessionStorage.setItem(
          MY_COUPONS_CACHE_KEY,
          JSON.stringify({ at: Date.now(), coupons: list }),
        );
      } catch {
        /* ignore */
      }
    } catch {
      if (fetchId !== myCouponsFetchRef.current) return;
    } finally {
      if (fetchId === myCouponsFetchRef.current) {
        setMyCouponsLoading(false);
        setMyCouponsLoaded(true);
      }
    }
  }, [isLoggedIn, pricing?.subtotal, pricing?.memberDiscountAmount]);

  // 進結帳步驟先還原 session 快取，下拉可立刻顯示
  useEffect(() => {
    if (!isLoggedIn) return;
    try {
      const raw = sessionStorage.getItem(MY_COUPONS_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const coupons = Array.isArray(parsed?.coupons) ? parsed.coupons : [];
      const age = Date.now() - Number(parsed?.at || 0);
      if (coupons.length && age >= 0 && age < 10 * 60 * 1000) {
        setMyCoupons(coupons);
        setMyCouponsLoaded(true);
        setMyCouponsLoading(false);
      }
    } catch {
      /* ignore */
    }
  }, [isLoggedIn]);

  useEffect(() => {
    const refCode = readRefFromDocumentCookie();
    if (!isLoggedIn && !refCode) {
      setMyCoupons([]);
      setMyCouponsLoaded(false);
      setMyCouponsOpen(false);
      setMyCouponsLoading(false);
      return;
    }
    loadMyCoupons();
  }, [isLoggedIn, loadMyCoupons]);

  const handleCopyCouponCode = async (code) => {
    const value = String(code || "").toUpperCase();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCouponCode(value);
      window.setTimeout(() => {
        setCopiedCouponCode((prev) => (prev === value ? "" : prev));
      }, 1800);
    } catch {
      /* ignore clipboard errors */
    }
  };

  const handleApplyCoupon = async (codeOverride, { silent = false } = {}) => {
    const code = String(codeOverride ?? discountCode).trim();
    if (!code) {
      setCouponError("請輸入折扣碼");
      setAppliedCoupon(null);
      return;
    }

    const saleSubtotal = pricing.baseSubtotal ?? pricing.subtotal;
    const originalSubtotal = items.reduce((sum, it) => {
      const unitPrice = Number(it.price) || 0;
      const regPrice = Number(it.regularPrice) || 0;
      const orig = regPrice > unitPrice ? regPrice : unitPrice;
      return sum + orig * (Number(it.qty) || 0);
    }, 0);
    const subtotalAfterMember = Math.max(
      0,
      saleSubtotal - (pricing.memberDiscountAmount || 0),
    );

    if (!silent) setDiscountCode(code.toUpperCase());
    setCouponApplying(true);
    setCouponError("");
    try {
      const res = await fetch("/api/checkout/validate-coupon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          code,
          subtotalAfterMember,
          saleSubtotal,
          originalSubtotal,
          hasMemberDiscount: (pricing.memberDiscountAmount || 0) > 0,
          hasSaleItems: items.some((it) => Boolean(it.onSale)),
        }),
      });
      const data = await res.json();
      if (!data.valid) {
        if (silent) return;
        setCouponError(data.message || "折扣碼無效或已過期");
        setAppliedCoupon(null);
        return;
      }
      const isPartner = Boolean(data.isPartner);
      const normalizedCode = isPartner
        ? String(data.code || code).toUpperCase()
        : data.code;
      if (silent || isPartner) setDiscountCode(String(normalizedCode || code).toUpperCase());
      setAppliedCoupon({
        code: normalizedCode,
        label: data.label || `折 ${currency(data.amount)}`,
        discount: data.amount,
        isPartner,
        basis: data.basis || "sale",
      });
      setCouponError("");
      setMyCouponsOpen(false);
    } catch {
      if (silent) return;
      setCouponError("驗證失敗，請稍後再試");
      setAppliedCoupon(null);
    } finally {
      setCouponApplying(false);
    }
  };

  // KOL 專屬連結（?ref=CODE）帶入的優惠碼：只自動嘗試一次，無效時不打擾
  const refAutoApplyTried = useRef(false);
  useEffect(() => {
    if (refAutoApplyTried.current || appliedCoupon || discountCode) return;
    if (!(pricing?.subtotal > 0)) return;
    const refCode = readRefFromDocumentCookie();
    if (!refCode) return;
    refAutoApplyTried.current = true;
    handleApplyCoupon(refCode, { silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricing?.subtotal, appliedCoupon, discountCode]);

  const handleSelectMyCoupon = async (coupon) => {
    const code = String(coupon?.code || "").trim();
    if (!code) return;
    setDiscountCode(code);
    setCouponError("");
    // 點選即套用，不必再複製貼上
    await handleApplyCoupon(code);
  };

  // 🚨 【護城河 1】：前往地圖前，強制手動儲存至 sessionStorage
  const saveStateBeforeMap = () => {
    sessionStorage.setItem("checkout_contact", JSON.stringify(contact));
    sessionStorage.setItem("checkout_addr", JSON.stringify(addr));
    sessionStorage.setItem("checkout_shipMethod", shipMethod);
    sessionStorage.setItem("checkout_payMethod", payMethod);
    sessionStorage.setItem("checkout_step", "2");
    sessionStorage.setItem("checkout_items", JSON.stringify(items));
  };

  const openEzShipMap = () => {
    saveStateBeforeMap();
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "https://map.ezship.com.tw/ezship_map_web.jsp";
    const params = {
      su_id: "uflow_service",
      processID: `UFLOW${Date.now()}`,
      rtURL: `${window.location.origin}/api/logistics/ezship-callback`,
    };
    Object.entries(params).forEach(([k, v]) => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = k;
      input.value = v;
      form.appendChild(input);
    });
    document.body.appendChild(form);
    form.submit();
  };

  const openEcpayCvsMap = (subType) => {
    saveStateBeforeMap();
    const mode = String(process.env.NEXT_PUBLIC_ECPAY_ENV || "stage")
      .trim()
      .toLowerCase();
    const isProd = mode === "production" || mode === "prod" || mode === "live";
    const merchantID = isProd
      ? process.env.NEXT_PUBLIC_ECPAY_PROD_MERCHANT_ID ||
        process.env.NEXT_PUBLIC_ECPAY_MERCHANT_ID
      : process.env.NEXT_PUBLIC_ECPAY_STAGE_MERCHANT_ID ||
        process.env.NEXT_PUBLIC_ECPAY_MERCHANT_ID;
    if (!merchantID) return alert("錯誤：讀取不到綠界物流 MerchantID");
    const actionUrl = isProd
      ? "https://logistics.ecpay.com.tw/Express/map"
      : "https://logistics-stage.ecpay.com.tw/Express/map";
    const form = document.createElement("form");
    form.method = "POST";
    form.action = actionUrl;
    const params = {
      MerchantID: merchantID,
      LogisticsSubType: subType,
      MerchantTradeNo: `H${Date.now()}`,
      LogisticsType: "CVS",
      IsCollection: "N",
      ServerReplyURL: `${window.location.origin}/api/logistics/ecpay-callback`,
    };
    Object.entries(params).forEach(([k, v]) => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = k;
      input.value = v;
      form.appendChild(input);
    });
    document.body.appendChild(form);
    form.submit();
  };

  const openStoreMap = () => {
    if (shipMethod === "711") openEcpayCvsMap("UNIMARTC2C");
    else if (shipMethod === "CVS") openEcpayCvsMap("FAMIC2C");
  };

  const validate = () => {
    const e = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!contact.email || !emailRegex.test(contact.email.trim()))
      e.email = "請輸入有效的電子郵件格式";

    if (!displayName) e.name = "請填寫姓名";

    const phoneRegex = /^09\d{8}$/;
    if (!addr.phone || !phoneRegex.test(addr.phone.trim())) {
      e.phone = "請輸入有效的台灣手機號碼 (09開頭共10碼)";
    }

    if (shipMethod === "000") {
      if (!addr.city) e.city = "請選擇縣市";
      if (!addr.district) e.district = "請選擇區域";
      if (!addr.street || !addr.street.trim())
        e.street = "請填寫街道門牌等詳細地址";
    } else {
      if (!addr.storeId) e.store = "請選擇配送門市";
    }

    if (invoiceType === "carrier") {
      if (!isValidMobileCarrier(carrierCode)) {
        e.invoice = "請輸入正確手機條碼（/ 開頭共 8 碼）";
      }
    } else if (invoiceType === "triple") {
      const taxId = normalizeTwTaxId(invoiceTaxId);
      if (!String(invoiceTitle || "").trim()) e.invoice = "請填寫發票抬頭";
      else if (taxId.length !== 8) {
        e.invoice = "統一編號須為 8 碼數字";
      } else if (!isValidTwTaxId(taxId)) {
        e.invoice = "統一編號檢查碼不正確，請確認後再試";
      }
    } else if (invoiceType === "donate") {
      if (!isValidLoveCode(donateCode)) {
        e.invoice = "請輸入正確愛心碼（3～7 位數字）";
      }
    }

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    if (onRequireLogin && !(await onRequireLogin())) return;
    if (!validate()) {
      window.scrollTo({ top: 0, behavior: pageScrollBehavior() });
      return;
    }

    setIsSubmitting(true);

    const line1 =
      shipMethod === "000"
        ? `${addr.city}${addr.district}${addr.street.trim()}`
        : `${addr.storeName} (${addr.storeId}) - ${addr.storeAddr}`;

    const payload = {
      // 🚀 關鍵防護：確保 wcProductId 絕對有值
      items: items.map((it) => ({
        wcProductId: it.wcProductId || it.id,
        wcVariationId: it.wcVariationId || undefined,
        qty: it.qty,
        price: it.price,
        title: it.name || it.title,
        onSale: Boolean(it.onSale),
        // 尺寸／顏色寫入訂單 meta，完成信件才能穩定顯示
        options: it.options || undefined,
      })),
      promotions: selectedPromotions.map((promotion) => ({
        id: promotion.id,
        qty:
          promotion.type === "gift"
            ? promotion.rewardQty
            : promotion.selectedQty || 1,
        productId: promotion.selectedProductId || undefined,
        variationId: promotion.selectedVariationId || undefined,
      })),
      contact: { email: contact.email.trim() },
      addr: {
        firstName: addr.firstName.trim(),
        lastName: addr.lastName.trim() || displayName,
        line1: line1,
        phone: addr.phone.trim(),
        storeId: addr.storeId,
        storeName: addr.storeName,
        storeAddr: addr.storeAddr,
      },
      shipMethod,
      payMethod,
      coupon: appliedCoupon
        ? { code: appliedCoupon.code, discount: appliedCoupon.discount }
        : null,
      total: checkoutPricing.total,
      memberDiscount: checkoutPricing.memberDiscountAmount,
      couponDiscount: checkoutPricing.couponDiscount,
      invoice: {
        type: invoiceType,
        carrierCode:
          invoiceType === "carrier"
            ? normalizeMobileCarrier(carrierCode)
            : undefined,
        companyName:
          invoiceType === "triple"
            ? String(invoiceTitle || "").trim()
            : undefined,
        taxId:
          invoiceType === "triple"
            ? String(invoiceTaxId || "").trim()
            : undefined,
        loveCode:
          invoiceType === "donate"
            ? String(donateCode || "").trim()
            : undefined,
      },
    };

    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 401 && onRequireLogin) {
          await onRequireLogin();
          setIsSubmitting(false);
          return;
        }
        alert(data.message || "建立訂單失敗");
        setIsSubmitting(false);
        return;
      }
      onClearCart();
      // session 清理由 onClearCart（wipeCheckoutAfterOrder）負責，避免再被 persist effect 寫回

      if (data.redirectUrl) {
        setIsSubmitting(false);
        alert("尚未串接 LINE Pay");
        return;
      }
      if (data.html) {
        const div = document.createElement("div");
        div.innerHTML = data.html;
        document.body.appendChild(div);
        document.getElementById("_form_ecpay")?.submit();
        return;
      }
      window.location.href = `/thank-you?orderId=${data.orderId}`;
    } catch (err) {
      setIsSubmitting(false);
      alert("連線失敗，請稍後再試");
    }
  };

  return (
    <div className="mx-auto max-w-[1300px] px-4 pb-20 md:px-8">
      <h1 className="mb-12 text-center text-[18px] font-bold tracking-[0.12em] text-black md:text-[20px]">
        填寫配送資料
      </h1>

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-2 lg:gap-20">
        {/* 左欄 */}
        <div className="space-y-10">
          <section>
            <CheckoutSectionTitle>配送地區</CheckoutSectionTitle>
            <HoverRadio
              name="region"
              checked
              onChange={() => {}}
              label="台灣本島"
            />
            <p className="mt-3 text-[11px] leading-[1.7] text-[#888]">
              * 目前配送範圍以台灣本島為主。 離島地區如有訂購需求,請先聯繫 HOVER
              客服,我們將協助確認配送方式與運費。
            </p>
          </section>

          <section>
            <CheckoutSectionTitle>運送方式</CheckoutSectionTitle>
            <div className="space-y-3">
              <HoverRadio
                name="ship"
                checked={shipMethod === "711"}
                onChange={() => {
                  setShipMethod("711");
                  setAddr({
                    ...addr,
                    storeId: "",
                    storeName: "",
                    storeAddr: "",
                  });
                }}
                label="7-11超商僅取貨"
              />
              <HoverRadio
                name="ship"
                checked={shipMethod === "CVS"}
                onChange={() => {
                  setShipMethod("CVS");
                  setAddr({
                    ...addr,
                    storeId: "",
                    storeName: "",
                    storeAddr: "",
                  });
                }}
                label="全家超商僅取貨"
              />
            </div>
          </section>

          <section>
            <CheckoutSectionTitle>訂購人資料</CheckoutSectionTitle>
            <div className="space-y-5">
              <HoverUnderlineInput
                placeholder="姓名"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                error={errors.name}
                autoComplete="name"
              />
              <HoverUnderlineInput
                type="tel"
                inputMode="tel"
                placeholder="0912345678"
                maxLength={10}
                value={addr.phone}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, "");
                  setAddr({ ...addr, phone: val });
                }}
                error={errors.phone}
                autoComplete="tel"
              />
              <HoverUnderlineInput
                type="email"
                inputMode="email"
                placeholder="service@hoverofficial.com"
                value={contact.email}
                onChange={(e) =>
                  setContact({ ...contact, email: e.target.value })
                }
                error={errors.email}
                readOnly={isLoggedIn}
                autoComplete="email"
              />
              <HoverUnderlineInput
                placeholder="地址"
                value={addr.street}
                onChange={(e) => setAddr({ ...addr, street: e.target.value })}
                autoComplete="street-address"
              />
            </div>
          </section>

          {shipMethod !== "000" && (
            <section>
              <CheckoutSectionTitle>收件地址</CheckoutSectionTitle>
              <div className="flex items-center justify-between gap-4 border-b border-[#bbb] pb-3">
                <p className="text-[14px] text-black">
                  {addr.storeName || "請選擇取貨門市"}
                </p>
                <button
                  type="button"
                  onClick={openStoreMap}
                  className="shrink-0 bg-[#2a514d] px-5 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#1e3d3a]"
                >
                  選擇門市
                </button>
              </div>
              {addr.storeAddr && (
                <p className="mt-3 text-[13px] leading-relaxed text-[#555]">
                  {addr.storeAddr}
                </p>
              )}
              {errors.store && (
                <p className="mt-2 text-[11px] text-red-600">{errors.store}</p>
              )}
            </section>
          )}

          <section>
            <h2 className="mb-3 text-[15px] font-bold text-black">
              收件 / 配送資訊
            </h2>
            <div className="divide-y divide-[#f0f0f0]">
              <CheckoutReviewRow label="收件人">
                {displayName || "—"}
              </CheckoutReviewRow>
              <CheckoutReviewRow label="手機">
                {formatCheckoutPhone(addr.phone)}
              </CheckoutReviewRow>
              <CheckoutReviewRow label="配送方式">
                {checkoutShipLabel(shipMethod)}
              </CheckoutReviewRow>
              {shipMethod === "000" ? (
                <CheckoutReviewRow label="地址">
                  {homeAddressDisplay || "—"}
                </CheckoutReviewRow>
              ) : (
                <CheckoutReviewRow label="門市">{storeDisplay}</CheckoutReviewRow>
              )}
              {shipInfoOpen ? (
                <>
                  <CheckoutReviewRow label="Email">
                    {contact.email?.trim() || "—"}
                  </CheckoutReviewRow>
                  <CheckoutReviewRow label="付款方式">
                    {checkoutPayLabel(payMethod)}
                  </CheckoutReviewRow>
                  <CheckoutReviewRow label="發票方式">
                    {checkoutInvoiceLabel(invoiceType)}
                  </CheckoutReviewRow>
                  {invoiceType === "carrier" && carrierCode ? (
                    <CheckoutReviewRow label="載具條碼">
                      {carrierCode}
                    </CheckoutReviewRow>
                  ) : null}
                  {invoiceType === "triple" ? (
                    <>
                      <CheckoutReviewRow label="發票抬頭">
                        {invoiceTitle || "—"}
                      </CheckoutReviewRow>
                      <CheckoutReviewRow label="統一編號">
                        {invoiceTaxId || "—"}
                      </CheckoutReviewRow>
                    </>
                  ) : null}
                  {invoiceType === "donate" && donateCode ? (
                    <CheckoutReviewRow label="愛心碼">
                      {donateCode}
                    </CheckoutReviewRow>
                  ) : null}
                  {shipMethod !== "000" && addr.storeAddr ? (
                    <CheckoutReviewRow label="門市地址">
                      {addr.storeAddr}
                    </CheckoutReviewRow>
                  ) : null}
                </>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setShipInfoOpen((v) => !v)}
              className="mt-3 flex w-full items-center justify-center gap-1 text-[13px] text-[#666] transition-colors hover:text-black"
            >
              {shipInfoOpen ? "收合" : "查看全部"}
              <ChevronDown
                className={`h-4 w-4 transition-transform ${
                  shipInfoOpen ? "rotate-180" : ""
                }`}
                strokeWidth={1.5}
              />
            </button>
          </section>

          <button
            type="button"
            onClick={onPrev}
            className="flex items-center gap-1 text-[13px] text-[#888] transition-colors hover:text-black"
          >
            <ChevronLeft className="h-4 w-4" />
            返回購物袋
          </button>
        </div>

        {/* 右欄 */}
        <div className="space-y-10">
          <section>
            <CheckoutSectionTitle>付款方式</CheckoutSectionTitle>
            <div className="space-y-3">
              <HoverRadio
                name="pay"
                checked={payMethod === "card"}
                onChange={() => setPayMethod("card")}
                label="信用卡一次付清(CreditCard)"
              />
              <HoverRadio
                name="pay"
                checked={payMethod === "atm"}
                onChange={() => setPayMethod("atm")}
                label="ATM 虛擬轉帳"
              />
            </div>
            {payMethod === "atm" && (
              <ul className="mt-4 space-y-2 text-[11px] leading-[1.75] text-[#888]">
                <li>
                  *
                  訂單成立並於綠界頁取得繳費帳號後，系統會產生銀行代碼、虛擬帳號、金額與繳費期限。關閉付款頁後，可至「會員中心 → 訂單查詢」點入該筆訂單查看匯款資訊，無需重新下單。
                </li>
                <li>
                  *
                  請於繳費期限內完成支付，若逾期未付款，訂單將自動取消，請重新下單。
                </li>
                <li>* 可透過網路銀行、手機銀行或 ATM 機台完成轉帳。</li>
                <li>
                  * 付款完成後，系統將自動更新訂單狀態，無需另外回報匯款後五碼。
                </li>
              </ul>
            )}
          </section>

          <section>
            <CheckoutSectionTitle>發票方式</CheckoutSectionTitle>
            <div className="flex flex-wrap gap-x-5 gap-y-3">
              {[
                { id: "cloud", label: "雲端電子發票" },
                { id: "carrier", label: "手機載具" },
                { id: "triple", label: "三聯式發票" },
                { id: "donate", label: "捐贈發票" },
              ].map((opt) => (
                <HoverRadio
                  key={opt.id}
                  name="invoice"
                  checked={invoiceType === opt.id}
                  onChange={() => {
                    setInvoiceType(opt.id);
                    setDonateListOpen(false);
                    if (errors.invoice) {
                      setErrors((prev) => {
                        const next = { ...prev };
                        delete next.invoice;
                        return next;
                      });
                    }
                  }}
                  label={opt.label}
                />
              ))}
            </div>
            {errors.invoice && (
              <p className="mt-2 text-[12px] text-red-600">{errors.invoice}</p>
            )}

            {invoiceType === "cloud" && (
              <p className="mt-4 text-[12px] text-[#888]">
                發票將會寄送到您的信箱
              </p>
            )}

            {invoiceType === "carrier" && (
              <div className="mt-4">
                <HoverUnderlineInput
                  placeholder="請輸入手機條碼（例：/ABC+123）"
                  value={carrierCode}
                  onChange={(e) => setCarrierCode(e.target.value)}
                />
              </div>
            )}

            {invoiceType === "triple" && (
              <div className="mt-4 space-y-4">
                <HoverUnderlineInput
                  placeholder="發票抬頭"
                  value={invoiceTitle}
                  onChange={(e) => setInvoiceTitle(e.target.value)}
                />
                <HoverUnderlineInput
                  placeholder="統一編號（8 碼）"
                  value={invoiceTaxId}
                  inputMode="numeric"
                  maxLength={8}
                  autoComplete="off"
                  onChange={(e) =>
                    setInvoiceTaxId(normalizeTwTaxId(e.target.value))
                  }
                />
              </div>
            )}

            {invoiceType === "donate" && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setDonateListOpen((open) => !open)}
                  className="flex w-full items-center justify-between border-b border-[#bbb] pb-2 text-left text-[13px] text-[#888]"
                >
                  <span>
                    {donateCode
                      ? INVOICE_DONATE_OPTIONS.find(
                          (o) => o.code === donateCode,
                        )?.name || `愛心碼 ${donateCode}`
                      : "推薦愛心碼參考"}
                  </span>
                  <ChevronRight
                    className={`h-4 w-4 text-[#bbb] transition-transform ${
                      donateListOpen ? "rotate-90" : ""
                    }`}
                  />
                </button>

                {donateListOpen && (
                  <div className="mt-3 border border-[#ddd] bg-white">
                    {INVOICE_DONATE_OPTIONS.map((opt) => (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => {
                          setDonateCode(opt.code);
                          setDonateListOpen(false);
                        }}
                        className={`block w-full border-b border-[#eee] px-4 py-3 text-left text-[13px] transition-colors last:border-b-0 hover:bg-[#f8f8f8] ${
                          donateCode === opt.code
                            ? "bg-[#f5f5f5] font-medium"
                            : ""
                        }`}
                      >
                        {opt.name} | {opt.code}
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-4">
                  <HoverUnderlineInput
                    placeholder="請輸入愛心碼"
                    value={donateCode}
                    onChange={(e) => setDonateCode(e.target.value)}
                  />
                </div>

                <p className="mt-3 text-[11px] leading-[1.7] text-[#888]">
                  *
                  發票一經捐贈後，將無法改為個人發票或公司戶發票，請於送出訂單前再次確認。
                </p>
              </div>
            )}
          </section>

          <section>
            <CheckoutSectionTitle>商品資訊</CheckoutSectionTitle>
            <div className="space-y-4">
              {items.map((it) => {
                const { color, size } = getItemMeta(it);
                const name = it.name || it.title;
                const unitPrice = Number(it.price) || 0;
                const regPrice = Number(it.regularPrice) || 0;
                const displayUnit =
                  appliedCoupon?.basis === "original" && regPrice > unitPrice
                    ? regPrice
                    : unitPrice;
                const lineAmount = displayUnit * (Number(it.qty) || 0);
                return (
                  <div key={it.id} className="text-[13px] text-black">
                    <div className="md:hidden">
                      <div className="flex items-start justify-between gap-3">
                        <span className="min-w-0 flex-1 leading-snug">
                          {name}
                        </span>
                        <span className="shrink-0 whitespace-nowrap font-semibold">
                          {currency(lineAmount)}
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] text-[#555]">
                        {[color || "—", size || "—", it.qty].join("／")}
                      </p>
                    </div>
                    <div className="hidden grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] items-center gap-x-3 md:grid md:gap-x-4">
                      <span className="min-w-0">{name}</span>
                      <span>{color || "—"}</span>
                      <span>{size || "—"}</span>
                      <span>{it.qty}</span>
                      <span className="whitespace-nowrap">
                        {currency(lineAmount)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedPromotions.length > 0 && (
              <div className="mt-5 space-y-4 border-t border-[#e8e8e8] pt-5">
                {[...selectedPromotions]
                  .sort(
                    (a, b) =>
                      (a.type === "addon" ? 0 : 1) -
                      (b.type === "addon" ? 0 : 1),
                  )
                  .map((promotion) => {
                    const qty =
                      promotion.type === "gift"
                        ? Number(promotion.rewardQty) || 1
                        : promotion.selectedQty || 1;
                    const lineTotal =
                      promotion.type === "addon"
                        ? promotion.purchasePrice * qty
                        : 0;
                    const chosen =
                      findPromotionVariant(
                        promotion,
                        promotion.selectedProductId,
                        promotion.selectedVariationId,
                      ) || promotion.product;
                    return (
                      <div
                        key={`promotion-${promotion.id}`}
                        className="flex items-start justify-between gap-3 text-[13px] text-black"
                      >
                        <div className="min-w-0 flex-1 leading-snug">
                          <p>{checkoutPromotionTitle(promotion, chosen)}</p>
                          <p className="mt-1 text-[12px] text-[#666]">
                            {checkoutPromotionDetail(promotion, chosen, qty)}
                          </p>
                        </div>
                        <span className="shrink-0 whitespace-nowrap font-semibold">
                          {currency(lineTotal)}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}

            <div className="mt-8 border-t border-[#e8e8e8] pt-6">
              <div className="flex items-end justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <input
                    type="text"
                    value={discountCode}
                    onChange={(e) => {
                      setDiscountCode(e.target.value);
                      if (couponError) setCouponError("");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleApplyCoupon();
                      }
                    }}
                    placeholder="輸入折扣碼"
                    className="w-full border-0 border-b border-[#bbb] bg-transparent pb-2 pt-1 text-[14px] text-black placeholder-[#aaa] outline-none transition-colors focus:border-black"
                  />
                  {couponError && (
                    <p className="mt-1 text-[11px] text-red-600">{couponError}</p>
                  )}
                  {appliedCoupon && !couponError && (
                    <p className="mt-1 text-[11px] text-[#2a514d]">
                      已套用：{appliedCoupon.label}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleApplyCoupon()}
                  disabled={couponApplying}
                  className="shrink-0 bg-[#2a514d] px-6 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-[#1e3d3a] disabled:opacity-60 md:px-8"
                >
                  {couponApplying ? "驗證中..." : "套用"}
                </button>
              </div>

              {isLoggedIn || Boolean(readRefFromDocumentCookie()) ? (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !myCouponsOpen;
                      setMyCouponsOpen(next);
                      if (next && !myCouponsLoaded) loadMyCoupons();
                    }}
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2a514d] transition-opacity hover:opacity-80"
                  >
                    查看可用優惠券
                    {myCouponsOpen ? (
                      <ChevronUp size={16} strokeWidth={1.75} />
                    ) : (
                      <ChevronDown size={16} strokeWidth={1.75} />
                    )}
                  </button>

                  {myCouponsOpen ? (
                    <div className="mt-3 border border-[#ddd] bg-[#fafafa]">
                      {myCouponsLoading && myCoupons.length === 0 ? (
                        <p className="px-4 py-5 text-center text-[13px] text-[#888]">
                          讀取中…
                        </p>
                      ) : myCoupons.length === 0 ? (
                        <p className="px-4 py-5 text-center text-[13px] text-[#888]">
                          目前沒有可使用的優惠券。
                        </p>
                      ) : (
                        <ul className="max-h-[280px] divide-y divide-[#e5e5e5] overflow-y-auto">
                          {myCoupons.map((c) => {
                            const code = String(c.code || "").toUpperCase();
                            const name = c.kindLabel || "專屬優惠";
                            const isPromoCode =
                              c.entryType === "code" ||
                              c.entryTypeLabel === "優惠碼";
                            const typeLabel = isPromoCode ? "優惠碼" : "優惠券";
                            const minAmt = Number(c.minimumAmount || 0) || 0;
                            const expiresLabel = c.expires
                              ? new Date(c.expires).toLocaleDateString("zh-TW", {
                                  year: "numeric",
                                  month: "2-digit",
                                  day: "2-digit",
                                })
                              : "無期限";
                            const amountLabel =
                              c.discountType === "percent"
                                ? `${Number(c.amount) || 0}% OFF`
                                : currency(Number(c.amount) || 0);
                            const copied = copiedCouponCode === code;
                            return (
                              <li key={code} className="bg-white px-4 py-3">
                                <div className="flex items-start justify-between gap-3">
                                  <button
                                    type="button"
                                    onClick={() => handleSelectMyCoupon(c)}
                                    disabled={couponApplying}
                                    className="min-w-0 flex-1 text-left disabled:opacity-60"
                                  >
                                    <p className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={`inline-block px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${
                                          isPromoCode
                                            ? "bg-[#2a514d]/10 text-[#2a514d]"
                                            : "bg-[#c0392b]/10 text-[#c0392b]"
                                        }`}
                                      >
                                        {typeLabel}
                                      </span>
                                      <span className="text-[14px] font-semibold text-black">
                                        {name}
                                      </span>
                                      <span className="text-[13px] font-bold text-[#c0392b]">
                                        {amountLabel}
                                      </span>
                                    </p>
                                    <p className="mt-1 font-mono text-[13px] font-bold tracking-wide text-[#2a514d]">
                                      {code}
                                    </p>
                                    <p className="mt-1 text-[12px] leading-relaxed text-[#666]">
                                      門檻：
                                      {minAmt > 0
                                        ? `單筆滿 ${currency(minAmt)}`
                                        : "無低消限制"}
                                      <span className="mx-1.5 text-[#ccc]">｜</span>
                                      效期：{expiresLabel}
                                    </p>
                                    <p className="mt-1 text-[11px] text-[#888]">
                                      {c.kind === "kol"
                                        ? "合作夥伴專屬優惠，點選即可套用"
                                        : isPromoCode
                                          ? "公開活動優惠碼 · 點選即可套用"
                                          : "會員專屬優惠券 · 點選即可套用"}
                                    </p>
                                  </button>
                                  <button
                                    type="button"
                                    title="複製代碼"
                                    onClick={() => handleCopyCouponCode(code)}
                                    className="relative shrink-0 border border-[#ccc] bg-white p-2 text-[#555] transition-colors hover:border-[#2a514d] hover:text-[#2a514d]"
                                  >
                                    <Copy size={15} />
                                    <span
                                      className={`pointer-events-none absolute -top-7 right-0 whitespace-nowrap text-[11px] text-[#2a514d] transition-opacity ${
                                        copied ? "opacity-100" : "opacity-0"
                                      }`}
                                    >
                                      已複製
                                    </span>
                                  </button>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="mt-3 text-[12px] text-[#888]">
                  登入後可查看會員優惠券與可用活動優惠碼；訪客也可直接輸入優惠碼套用。
                </p>
              )}
            </div>
          </section>

          <section className="mt-10">
            <h2 className="mb-5 text-[15px] font-bold text-black">訂單明細</h2>
            <OrderSummaryRows
              summary={orderSummary}
              totalLabel="訂單總額"
              labelClassName="text-black"
              valueClassName="text-black"
              discountLabelClassName="text-black"
              discountValueClassName="text-[#c90000]"
              freeShipValueClassName="text-[#2a514d]"
              totalLabelClassName="text-[15px] font-semibold text-black"
              totalValueClassName="text-[18px] font-bold text-black"
              rowClassName="flex items-center justify-between gap-3"
              containerClassName="space-y-3 text-[14px]"
              showTotalDivider
              totalRowClassName="flex items-center justify-between"
            />
          </section>
        </div>
      </div>

      <div className="mt-12 grid grid-cols-1 lg:mt-14 lg:grid-cols-2 lg:gap-20">
        <div aria-hidden className="hidden lg:block" />
        <button
          type="button"
          onClick={submit}
          disabled={isSubmitting}
          className="w-full bg-[#2a514d] py-4 text-[14px] font-semibold tracking-[0.08em] text-white transition-colors hover:bg-[#1e3d3a] disabled:opacity-50"
        >
          {isSubmitting ? "處理中..." : "前往付款"}
        </button>
      </div>
    </div>
  );
}

// ✅ Main Cart Content
function CartContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const storeItems = useCartStore((state) => state.items);
  const storeUpdateQty = useCartStore((state) => state.updateQty);
  const storeRemoveItem = useCartStore((state) => state.removeItem);
  const storeClearCart = useCartStore((state) => state.clearCart);
  const storeSyncStock = useCartStore((state) => state.syncStock);

  const [items, setItems] = useState([]);
  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [step, setStep] = useState(1);

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const shippingSettings = useShippingSettings();

  const [pricing, setPricing] = useState({
    subtotal: 0,
    memberDiscountAmount: 0,
    couponDiscount: 0,
    discountedSubtotal: 0,
    shipping: 0,
    total: 0,
    needForFreeShip: 2000,
    freeShipThreshold: 2000,
  });

  const [contact, setContact] = useState({ email: "" });
  const [addr, setAddr] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    city: "",
    district: "",
    street: "",
    storeId: "",
    storeName: "",
    storeAddr: "",
  });

  const [shipMethod, setShipMethod] = useState("711");
  const [payMethod, setPayMethod] = useState("atm");
  const [membership, setMembership] = useState(null);
  const [discountRate, setDiscountRate] = useState(1);
  const [promotions, setPromotions] = useState([]);
  const [selectedPromotionChoices, setSelectedPromotionChoices] = useState([]);
  const selectedPromotions = useMemo(
    () =>
      selectedPromotionChoices
        .map((choice) => {
          const promotion = promotions.find((row) => row.id === choice.id);
          if (!promotion?.eligible) return null;
          const chosen = findPromotionVariant(
            promotion,
            choice.productId,
            choice.variationId,
          );
          return {
            ...promotion,
            selectedQty: choice.qty || 1,
            selectedProductId:
              choice.productId || chosen?.productId || promotion.product?.productId,
            selectedVariationId:
              choice.variationId ||
              chosen?.variationId ||
              promotion.product?.variationId ||
              0,
          };
        })
        .filter(Boolean),
    [promotions, selectedPromotionChoices],
  );
  const promotionTotal = useMemo(
    () =>
      selectedPromotions.reduce(
        (sum, promotion) =>
          sum +
          (promotion.type === "addon"
            ? Number(promotion.purchasePrice || 0) *
              Number(promotion.selectedQty || 1)
            : 0),
        0,
      ),
    [selectedPromotions],
  );
  /** 下單成功後禁止把舊表單再寫回 sessionStorage（否則跳轉綠界前 effect 會還原草稿） */
  const skipCheckoutPersist = useRef(false);

  // 清空後若使用者又加商品進購物袋，恢復草稿寫入（選店返回需要）
  useEffect(() => {
    if (items.length > 0) skipCheckoutPersist.current = false;
  }, [items.length]);

  const emptyAddr = useMemo(
    () => ({
      firstName: "",
      lastName: "",
      phone: "",
      city: "",
      district: "",
      street: "",
      storeId: "",
      storeName: "",
      storeAddr: "",
    }),
    [],
  );

  // 🚨 【護城河 2】：載入資料與 URL 判定完美融合
  useEffect(() => {
    // 優先處理跳轉回來的資料還原
    let _addr = { ...emptyAddr };
    let _contact = { email: "" };
    let _ship = "711";
    let _pay = "atm";
    let _step = 1;
    let _items = [];

    try {
      const sAddr = sessionStorage.getItem("checkout_addr");
      if (sAddr) _addr = { ..._addr, ...JSON.parse(sAddr) };
      const sContact = sessionStorage.getItem("checkout_contact");
      if (sContact) _contact = { ..._contact, ...JSON.parse(sContact) };
      const sShip = sessionStorage.getItem("checkout_shipMethod");
      // 已停用宅配：舊 session 的 000 改回超商預設
      if (sShip && sShip !== "000") _ship = sShip;
      const sPay = sessionStorage.getItem("checkout_payMethod");
      if (sPay) _pay = sPay;
      const sStep = sessionStorage.getItem("checkout_step");
      if (sStep) _step = parseInt(sStep, 10);

      // ✅ 從 SessionStorage 撈回原本的商品清單
      const sItems = sessionStorage.getItem("checkout_items");
      if (sItems) {
        _items = JSON.parse(sItems);
      }
      const sPromotions = sessionStorage.getItem("checkout_promotions");
      if (sPromotions) {
        const parsed = JSON.parse(sPromotions);
        if (Array.isArray(parsed)) setSelectedPromotionChoices(parsed);
      }
    } catch (e) {}

    // 如果 Zustand 有資料，就用 Zustand 的 (代表沒有刷新頁面)
    if (storeItems && storeItems.length > 0) {
      _items = storeItems;
    }

    // 檢查是否從地圖跳轉回來
    const sId = searchParams.get("storeId");
    const sName = searchParams.get("storeName");
    const sAddrUrl = searchParams.get("storeAddr");
    const prov = searchParams.get("provider");
    const urlStep = searchParams.get("step");

    if (sId && sName) {
      _ship = prov === "711" ? "711" : "CVS";
      _addr = {
        ..._addr,
        storeId: sId,
        storeName: sName,
        storeAddr: sAddrUrl || "",
      };
      _step = 2; // 強制進入第二步

      // 清理 URL
      const newUrl = new URL(window.location.href);
      newUrl.searchParams.delete("storeName");
      newUrl.searchParams.delete("storeId");
      newUrl.searchParams.delete("storeAddr");
      newUrl.searchParams.delete("provider");
      window.history.replaceState({}, "", newUrl.toString());
    } else if (urlStep) {
      _step = parseInt(urlStep, 10);
    }

    setContact(_contact);
    setAddr(_addr);
    setShipMethod(_ship === "000" ? "711" : _ship);
    setPayMethod(_pay);
    setStep(_step);
    setItems(_items);

    setItemsLoaded(true);

    // 先用 authStore 快速判定登入，讓優惠券可立刻開始預載
    void (async () => {
      try {
        const loggedIn = await checkAuth();
        if (loggedIn) setIsLoggedIn(true);
      } catch {
        /* ignore */
      }
    })();

    // 🌟 修正會員資料抓取，同步寫入 Email／會員折扣
    const fetchProfile = async () => {
      try {
        const res = await fetch("/api/account/profile", {
          cache: "no-store",
          credentials: "include",
        });
        const data = await res.json();
        if (data.loggedIn) {
          setIsLoggedIn(true);

          if (data.customer?.email) {
            setContact((prev) => ({ ...prev, email: data.customer.email }));
          }

          if (data.membership) {
            setMembership(data.membership);
            const rate =
              data.membership.discountRate ??
              TIER_DISCOUNTS[data.membership.tierName] ??
              1;
            setDiscountRate(data.membership.exclusiveActive ? rate : 1);
          }
        } else if (_step >= 2) {
          setIsLoggedIn(false);
          setStep(1);
          sessionStorage.setItem("checkout_step", "1");
        }
      } catch (e) {}
    };
    fetchProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requireLogin = useCallback(async () => {
    const loggedIn = await checkAuth({ force: true });
    setIsLoggedIn(loggedIn);
    if (loggedIn) return true;
    router.push(`/login?next=${encodeURIComponent("/cart")}`);
    return false;
  }, [checkAuth, router]);

  // 🚨 當全域的 Zustand 真的有更新時（例如打開另一個分頁加了商品），才同步覆蓋本地
  useEffect(() => {
    if (itemsLoaded && storeItems && storeItems.length > 0) {
      setItems(storeItems);
    }
  }, [storeItems, itemsLoaded]);

  // 對齊 WooCommerce 即時庫存（含禁止無庫存下單）
  useEffect(() => {
    if (!itemsLoaded || !storeItems?.length) return;
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch("/api/stock/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: storeItems.map((it) => ({
              wcProductId: it.wcProductId || it.id,
              wcVariationId: it.wcVariationId,
              qty: it.qty,
              name: it.name,
            })),
          }),
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!data?.results?.length || cancelled) return;

        for (const r of data.results) {
          const match = storeItems.find(
            (it) =>
              Number(it.wcProductId || it.id) === Number(r.productId) &&
              Number(it.wcVariationId || 0) === Number(r.variationId || 0),
          );
          if (!match) continue;
          storeSyncStock(match.id, {
            manageStock: r.manageStock,
            stockQuantity: r.stockQuantity,
            stockStatus: r.stockStatus,
            backorders: r.backorders,
            maxQty: r.maxQty,
          });
          if (r.maxQty != null && match.qty > r.maxQty && r.maxQty > 0) {
            storeUpdateQty(match.id, r.maxQty);
          }
        }
      } catch (e) {
        console.error("stock sync failed", e);
      }
    })();

    return () => {
      cancelled = true;
    };
    // 只在購物袋載入／品項組成變化時重查（不跟 qty，避免每次加減都打 API）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    itemsLoaded,
    storeItems
      .map((it) => `${it.wcProductId || it.id}:${it.wcVariationId || 0}`)
      .join("|"),
  ]);

  useEffect(() => {
    if (!itemsLoaded || !items.length) {
      setPromotions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/promotions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: items.map((item) => ({
              wcProductId: item.wcProductId || item.id,
              wcVariationId: item.wcVariationId,
              price: item.price,
              qty: item.qty,
            })),
          }),
        });
        const data = await response.json();
        if (cancelled || !response.ok) return;
        const next = Array.isArray(data?.promotions) ? data.promotions : [];
        setPromotions(next);
        setSelectedPromotionChoices((current) =>
          current.filter((choice) =>
            next.some(
              (promotion) =>
                promotion.id === choice.id && promotion.eligible,
            ),
          ),
        );
      } catch (error) {
        if (!cancelled) console.error("promotion sync failed", error);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    itemsLoaded,
    items
      .map(
        (item) =>
          `${item.wcProductId || item.id}:${item.wcVariationId || 0}:${item.qty}:${item.price}`,
      )
      .join("|"),
  ]);

  // 🚨 【護城河 3】：任何輸入狀態改變，立刻同步至 SessionStorage
  useEffect(() => {
    if (!itemsLoaded || skipCheckoutPersist.current) return;
    sessionStorage.setItem("checkout_contact", JSON.stringify(contact));
    sessionStorage.setItem("checkout_addr", JSON.stringify(addr));
    sessionStorage.setItem("checkout_shipMethod", shipMethod);
    sessionStorage.setItem("checkout_payMethod", payMethod);
    sessionStorage.setItem("checkout_step", step.toString());
    sessionStorage.setItem("checkout_items", JSON.stringify(items));
    sessionStorage.setItem(
      "checkout_promotions",
      JSON.stringify(selectedPromotionChoices),
    );
  }, [
    contact,
    addr,
    shipMethod,
    payMethod,
    step,
    items,
    selectedPromotionChoices,
    itemsLoaded,
  ]);

  useEffect(() => {
    if (!itemsLoaded) return;
    setPricing(
      calcPricing(
        items,
        shippingSettings,
        shipMethod,
        0,
        discountRate,
        promotionTotal,
      ),
    );
  }, [
    items,
    itemsLoaded,
    discountRate,
    shipMethod,
    shippingSettings,
    promotionTotal,
  ]);

  const togglePromotion = useCallback((promotion, variantChoice = {}) => {
    if (!promotion?.eligible) return;
    setSelectedPromotionChoices((current) => {
      if (current.some((choice) => choice.id === promotion.id)) {
        return current.filter((choice) => choice.id !== promotion.id);
      }
      const chosen =
        findPromotionVariant(
          promotion,
          variantChoice.productId,
          variantChoice.variationId,
        ) || promotion.product;
      const next = {
        id: promotion.id,
        qty: promotion.type === "gift" ? promotion.rewardQty : 1,
        productId: chosen?.productId || 0,
        variationId: chosen?.variationId || 0,
      };
      if (
        !promotion.stackable ||
        current.some((choice) => {
          const selected = promotions.find((row) => row.id === choice.id);
          return selected && !selected.stackable;
        })
      ) {
        return [next];
      }
      return [...current, next];
    });
  }, [promotions]);

  const updatePromotionQuantity = useCallback(
    (id, qty) => {
      const promotion = promotions.find((row) => row.id === id);
      if (!promotion || promotion.type !== "addon") return;
      const safeQty = Math.max(
        1,
        Math.min(promotion.limitQty, Math.round(Number(qty) || 1)),
      );
      setSelectedPromotionChoices((current) =>
        current.map((choice) =>
          choice.id === id ? { ...choice, qty: safeQty } : choice,
        ),
      );
    },
    [promotions],
  );

  const selectPromotionVariant = useCallback(
    (promotion, productId, variationId) => {
      if (!promotion || promotion.type !== "addon") return;
      const chosen = findPromotionVariant(promotion, productId, variationId);
      if (!chosen) return;
      setSelectedPromotionChoices((current) => {
        const exists = current.some((choice) => choice.id === promotion.id);
        if (!exists) {
          return current;
        }
        return current.map((choice) =>
          choice.id === promotion.id
            ? {
                ...choice,
                productId: chosen.productId,
                variationId: chosen.variationId || 0,
              }
            : choice,
        );
      });
    },
    [],
  );

  // ✅ 修正數量增減與移除，先更新 Local State，再更新 Store
  const updateQty = (id, newQty) => {
    if (newQty < 1) return;
    setItems((prev) =>
      prev.map((it) =>
        it.id === id || it.wcProductId === id ? { ...it, qty: newQty } : it,
      ),
    );
    if (typeof storeUpdateQty === "function") storeUpdateQty(id, newQty);
  };

  const removeItem = (id) => {
    setItems((prev) =>
      prev.filter((it) => it.id !== id && it.wcProductId !== id),
    );
    if (typeof storeRemoveItem === "function") storeRemoveItem(id);
  };

  const clearCart = useCallback(() => {
    skipCheckoutPersist.current = true;
    setItems([]);
    setStep(1);
    setContact({ email: "" });
    setAddr(emptyAddr);
    setShipMethod("711");
    setPayMethod("atm");
    setSelectedPromotionChoices([]);
    clearCheckoutSession();
    if (typeof storeClearCart === "function") storeClearCart();
  }, [emptyAddr, storeClearCart]);

  const goToStep = (targetStep) => {
    if (targetStep >= step) return;
    if (!skipCheckoutPersist.current) {
      sessionStorage.setItem("checkout_step", String(targetStep));
    }
    setStep(targetStep);
  };

  if (!itemsLoaded)
    return (
      <div className="flex h-[60vh] items-center justify-center bg-white">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#dfe0e5] border-t-[#2a514d]" />
      </div>
    );

  return (
    <div className="min-h-screen bg-white">
      {items.length > 0 && (
        <CartBreadcrumb currentStep={step} onStepClick={goToStep} />
      )}
      <main>
        <AnimatePresence mode="wait">
          {step === 1 ? (
            <motion.div
              key="step1"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              <CartStep
                items={items}
                pricing={pricing}
                shipMethod={shipMethod}
                shippingSettings={shippingSettings}
                promotions={promotions}
                selectedPromotions={selectedPromotions}
                onTogglePromotion={togglePromotion}
                onPromotionQuantity={updatePromotionQuantity}
                onSelectPromotionVariant={selectPromotionVariant}
                onUpdateQty={updateQty}
                onRemove={removeItem}
                onNext={async () => {
                  if (!(await requireLogin())) return;
                  sessionStorage.setItem("checkout_step", "2");
                  setStep(2);
                }}
                membership={membership}
              />
            </motion.div>
          ) : (
            <motion.div
              key="step2"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              <CheckoutStep
                items={items}
                selectedPromotions={selectedPromotions}
                pricing={pricing}
                contact={contact}
                setContact={setContact}
                addr={addr}
                setAddr={setAddr}
                shipMethod={shipMethod}
                setShipMethod={setShipMethod}
                payMethod={payMethod}
                setPayMethod={setPayMethod}
                onRequireLogin={requireLogin}
                onPrev={() => {
                  sessionStorage.setItem("checkout_step", "1");
                  setStep(1);
                }}
                onClearCart={clearCart}
                membership={membership}
                isLoggedIn={isLoggedIn}
                shippingSettings={shippingSettings}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

export default function CartPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-white">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#dfe0e5] border-t-[#2a514d]" />
        </div>
      }
    >
      <CartContent />
    </Suspense>
  );
}
