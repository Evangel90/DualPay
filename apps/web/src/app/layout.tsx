import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import { NavigationProgress } from "@/components/site/NavigationProgress";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import "./globals.css";
import { Providers } from "./providers";

const geistSans = localFont({ src: "./fonts/GeistVF.woff", variable: "--font-geist-sans", weight: "100 900" });
const geistMono = localFont({ src: "./fonts/GeistMonoVF.woff", variable: "--font-geist-mono", weight: "100 900" });

const description =
  "One invoice, payable by a person in a browser or by an AI agent over HTTP 402. Non-custodial checkout that settles in tUSD8 on QDay Aevum, straight to the merchant.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: { default: "DualPay · One invoice for people and AI agents", template: "%s · DualPay" },
  description,
  openGraph: { siteName: "DualPay", title: "DualPay · One invoice for people and AI agents", description, type: "website" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Hide landing page reveal blocks before first paint (ScrollReveal shows them). Skipped with reduced motion;
            if the page script never runs, everything is shown after 2.5 s. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(matchMedia("(prefers-reduced-motion: reduce)").matches||!("IntersectionObserver" in window))return;var r=document.documentElement;r.classList.add("js-reveal");setTimeout(function(){if(!r.dataset.revealReady)r.classList.remove("js-reveal")},2500)}catch(e){}})()`,
          }}
        />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} flex min-h-screen flex-col antialiased`}>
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
