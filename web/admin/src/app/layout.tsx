import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "إدارة زاد",
  description: "لوحة الإدارة المركزية لمنظومة زاد",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
