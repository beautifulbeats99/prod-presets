import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import { PwaServiceWorkerRegister } from "./_components/PwaServiceWorkerRegister";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;
const GTM_ID = "GTM-TV27VQPF";

export const metadata: Metadata = {
  title: "Virtual Presets",
  description:
    "Audition and download chart-ready Analog Lab, Serum, and Vital presets directly in your browser.",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "Virtual Presets",
    statusBarStyle: "black-translucent",
  },
  openGraph: {
    title: "Virtual Presets",
    description:
      "Play every Analog Lab, Serum, and Vital preset live in your browser before spending a single credit.",
    url: "https://www.virtualpresets.com",
    siteName: "Virtual Presets",
    images: [
      {
        url: "/logo-wide.png",
        width: 1200,
        height: 630,
        alt: "Virtual Presets",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Virtual Presets",
    description:
      "Play every Analog Lab, Serum, and Vital preset live in your browser before spending a single credit.",
    images: ["/logo-wide.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="dark bg-[#09090b]"
      style={{ backgroundColor: "#09090b", colorScheme: "dark" }}
    >
      <body
        className={`${geistSans.variable} ${geistMono.variable} bg-[#09090b] text-zinc-100 antialiased`}
        style={{ backgroundColor: "#09090b", colorScheme: "dark" }}
      >
        <Script
          id="gtm-init"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
              function gtag(){window.dataLayer.push(arguments);}
              gtag('js', new Date());
            `,
          }}
        />
        <Script
          id="gtm-script"
          strategy="afterInteractive"
          src={`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`}
        />
        <noscript>
          <iframe
            src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
            height="0"
            width="0"
            style={{ display: "none", visibility: "hidden" }}
          />
        </noscript>
        {PIXEL_ID && (
          <>
            <Script
              id="meta-pixel-base"
              strategy="afterInteractive"
              dangerouslySetInnerHTML={{
                __html: `
                  !function(f,b,e,v,n,t,s)
                  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
                  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
                  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
                  n.queue=[];t=b.createElement(e);t.async=!0;
                  t.src=v;s=b.getElementsByTagName(e)[0];
                  s.parentNode.insertBefore(t,s)}(window, document,'script',
                  'https://connect.facebook.net/en_US/fbevents.js');
                  fbq('init', '${PIXEL_ID}');
                  fbq('track', 'PageView');
                `,
              }}
            />
            <noscript>
              <img
                height="1"
                width="1"
                style={{ display: "none" }}
                src={`https://www.facebook.com/tr?id=${PIXEL_ID}&ev=PageView&noscript=1`}
                alt=""
              />
            </noscript>
          </>
        )}
        <PwaServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
