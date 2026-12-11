import type { Metadata, Viewport } from "next";
import { BottomNav } from "@/components/BottomNav";
import { PwaRegister } from "@/components/PwaRegister";
import { ReminderManager } from "@/components/ReminderManager";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "همراه برنامه‌ریزی | دستیار هوشمند شخصی",
    template: "%s | همراه برنامه‌ریزی",
  },
  description:
    "دستیار شخصی هوشمند برنامه‌ریزی و پیگیری با حافظه بلندمدت و بازچینی بدون سرزنش از همین لحظه",
  applicationName: "همراه برنامه‌ریزی",
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/icon-192.svg",
    apple: "/icons/icon-192.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "همراه برنامه‌ریزی",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#0f766e",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@300;400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-dvh bg-slate-50 text-slate-900 antialiased selection:bg-teal-100 selection:text-teal-900">
        <PwaRegister />
        <ReminderManager />
        <div className="mx-auto min-h-dvh max-w-md bg-slate-50 pb-24">
          {children}
        </div>
        <BottomNav />
      </body>
    </html>
  );
}
