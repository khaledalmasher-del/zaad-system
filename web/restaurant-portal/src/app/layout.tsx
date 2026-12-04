import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "بوابة المطاعم | زاد",
  description: "تسجيل المطاعم وإدارة الفروع والمنتجات على منصة زاد",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
