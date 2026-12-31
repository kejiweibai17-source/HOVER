// app/layout.tsx  — Server Component root layout (App Router)
import type { Metadata } from "next";
import { isConstructionModeEnabled } from "@/lib/siteConstruction";
import { resolveHomeHeroOgImage } from "@/lib/heroDefaults";
import {
  INDEXABLE_ROBOTS,
  NOINDEX_ROBOTS,
  SITE_NAME,
  getPublicPageSeo,
  getSiteUrl,
} from "@/lib/seo";
import GoogleTagManager from "@/components/GoogleTagManager";
import MetaPixel from "@/components/MetaPixel";
import "./fonts.css";
import "./globals.css";
import ClientLayout from "./ClientLayout";

export async function generateMetadata(): Promise<Metadata> {
  const constructionOn = isConstructionModeEnabled();
  const siteUrl = getSiteUrl();
  const home = getPublicPageSeo("/");
  // 全站預設社群預覽圖＝首頁主視覺（登入、註冊、會員中心等未自訂預覽圖的頁面都會沿用）
  const ogImage = await resolveHomeHeroOgImage();

  return {
    metadataBase: new URL(siteUrl),
    title: home.title,
    description: home.description,
    applicationName: SITE_NAME,
    // 建置中：不進搜尋；正式上線後全站預設允許收錄（私有頁可再覆寫 noindex）
    robots: constructionOn ? NOINDEX_ROBOTS : INDEXABLE_ROBOTS,
    openGraph: {
      type: "website",
      locale: "zh_TW",
      url: siteUrl,
      siteName: SITE_NAME,
      title: home.title,
      description: home.description,
      images: [
        {
          url: ogImage,
          alt: "HOVER 品牌主視覺",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: home.title,
      description: home.description,
      images: [ogImage],
    },
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
      ],
      shortcut: "/favicon.ico",
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
  };
}

// App Router 規定：<html> / <body> 只能放在 Server Component layout
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-Hant">
      <body className="min-h-screen bg-hover-bg font-sans text-slate-900 antialiased">
        <GoogleTagManager />
        <MetaPixel />
        <ClientLayout>{children}</ClientLayout>
      </body>
    </html>
  );
}
