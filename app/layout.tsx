import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Transformation Command Center",
  description: "Personal workout and transformation tracking PWA",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "TCC"
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#07100d"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const initialDate = new Date().toISOString().slice(0, 10);
  return (
    <html lang="en" data-tcc-initial-date={initialDate}>
      <body>{children}</body>
    </html>
  );
}
