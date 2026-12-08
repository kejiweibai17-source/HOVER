// app/ClientLayout.tsx  — Client Component (no <html>/<body> here)
"use client";

import "yakuhanjp";
import { ViewTransitions } from "next-view-transitions";
import HoverHeader from "@/components/hover/HoverHeader";
import HoverFooter from "@/components/hover/HoverFooter";
import LenisWrapper from "@/components/LenisWrapper";
import { useEffect } from "react";
import CartDrawer from "@/components/cart/CartDrawer";
import AuthProvider from "@/components/AuthProvider";
import AOS from "aos";
import "aos/dist/aos.css";
import GoTopButton from "@/components/hover/GoTopButton";
import HoverToast from "@/components/hover/HoverToast";
import SearchPanel from "@/components/hover/SearchPanel";
import CookieConsentBanner from "@/components/hover/CookieConsentBanner";
import AffiliateTracker from "@/components/hover/AffiliateTracker";
import { usePathname } from "next/navigation";

function ScrollToTopOnNav() {
  const pathname = usePathname();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);
  return null;
}

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isComingSoon = pathname === "/coming-soon";
  const hideAnnouncement =
    pathname === "/cart" ||
    pathname.startsWith("/product-preview/") ||
    (pathname.startsWith("/products/") && pathname !== "/products");

  useEffect(() => {
    // once: true — 避免捲動進出視野反覆觸發動畫造成卡頓
    AOS.init({ duration: 800, once: true, disableMutationObserver: true });
  }, []);

  if (isComingSoon) {
    return <>{children}</>;
  }

  return (
    <LenisWrapper>
      <AuthProvider>
      <ViewTransitions>
        <ScrollToTopOnNav />

        {/* Global HOVER header — fixed, always visible */}
        <HoverHeader hideAnnouncement={hideAnnouncement} />

        {/* Page content — offset for fixed header height (116px) */}
        {/* padding 過渡只在桌機：手機 header 高度變動若加 transition 會連內容一起晃 */}
        <main className="bg-hover-bg pt-[var(--hover-header-height,116px)] md:transition-[padding-top] md:duration-500 md:ease-out">
          {children}
        </main>

        <CartDrawer />
        <SearchPanel />
        <HoverToast />
        <GoTopButton />
        <CookieConsentBanner />
        <AffiliateTracker />

        {/* Global HOVER footer */}
        <HoverFooter />
      </ViewTransitions>
      </AuthProvider>
    </LenisWrapper>
  );
}
