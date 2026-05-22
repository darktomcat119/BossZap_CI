import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { notFound } from "next/navigation";
import { Toaster } from "sonner";
import { routing } from "@/i18n/routing";
import { AuthProvider } from "@/hooks/use-auth";
import "../globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "BossZap",
  description: "Seu assistente de negócios no WhatsApp",
  applicationName: "BossZap",
  // Installable as a PWA — Janete + Junior can "Add to Home Screen" on
  // Chrome/Safari and the app launches standalone (no URL bar) with
  // the splash + theme color below. Big visual cue that this isn't
  // just a website. (Mobile UX pass, May 21.)
  manifest: "/manifest.json",
  icons: {
    // Properly sized icons (May 21 fix — Janete's screenshot showed
    // "BossZa…" being cut off in the launcher / splash because the
    // original logo had text touching the bottom edge with no safe
    // zone. New icons sit centered with whitespace padding so no
    // mask shape can crop them.
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: {
    capable: true,
    title: "BossZap",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  // Lock browser zoom-on-rotate / pinch-zoom inside the app — every
  // input is already touch-sized (globals.css min-h:48px floor). Note:
  // does NOT block accessibility zoom; it just prevents accidental
  // jiggle when typing on iOS.
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0F9B6E",
};

type Props = {
  children: React.ReactNode;
  params: { locale: string };
};

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as any)) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html lang={locale} className={inter.variable}>
      <body className="min-h-screen bg-background font-sans">
        <NextIntlClientProvider messages={messages}>
          <AuthProvider>
            {children}
            <Toaster position="top-right" richColors closeButton />
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
