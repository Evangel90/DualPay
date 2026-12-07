import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import { NavigationProgress } from "@/components/site/NavigationProgress";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import "./globals.css";
import { Providers } from "./providers";

const geistSans = localFont({ src: "./fonts/GeistVF.woff", variable: "--font-geist-sans", weight: "100 900" });
const geistMono = localFont({ src: "./fonts/GeistMonoVF.woff", variable: "--font-geist-mono", weight: "100 900" });

const bricolage = localFont({ src: "./fonts/BricolageGrotesque.woff2", variable: "--font-bricolage", weight: "200 800" });

const description =
  "Checkout for humans and AI agents. Get paid in tUSD8 on your online store, your own site or a payment link, and by AI agents over HTTP 402. The money goes straight to your address.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: { default: "DualPay · Checkout for humans and AI agents", template: "%s · DualPay" },
  description,
  openGraph: { siteName: "DualPay", title: "DualPay · Checkout for humans and AI agents", description, type: "website" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} ${bricolage.variable} flex min-h-screen flex-col antialiased`}>
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow-lift"
        >
          Skip to content
        </a>
        <Providers>
          <SiteHeader />
          <div id="main" className="flex flex-1 flex-col">
            {children}
          </div>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
