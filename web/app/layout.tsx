import type { Metadata, Viewport } from "next";
import { Instrument_Sans } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

// One family. The width axis gives the condensed receipt-style figures (.figure)
// without loading a second typeface.
const instrument = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: { default: "RewardCard", template: "%s · RewardCard" },
  description: "Loyalty points for local businesses",
};

export const viewport: Viewport = {
  themeColor: "#2b3990",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${instrument.variable} h-full antialiased`}>
      <body className="min-h-full bg-bg font-sans text-ink">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
