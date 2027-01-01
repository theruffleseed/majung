import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppBootstrap } from "@/components/AppBootstrap";
import "./globals.css";

export const metadata: Metadata = {
  title: "Maju-ng",
  description: "Three-player Malaysian mahjong in the browser.",
  applicationName: "Maju-ng",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Maju-ng",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1f5a52",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppBootstrap>{children}</AppBootstrap>
      </body>
    </html>
  );
}
