import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "بوابة الكباتن | زاد",
  description: "تسجيل الكباتن ومتابعة اعتماد الحساب ومهام التوصيل على زاد",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
