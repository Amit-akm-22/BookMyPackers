import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { ScrollToTopManager } from "@/components/layout/ScrollToTopManager";

export const metadata: Metadata = {
  title: "Prowider | Enterprise Lead Management & Automatic Distribution Platform",
  description:
    "Prowider automatically matches valid customer service enquiries to exactly three eligible service providers with deterministic fair rotation and quota enforcement.",
  icons: {
    icon: "/icon.png",
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-surface-bg font-sans text-ink-main antialiased max-md:overflow-x-clip">
        <ScrollToTopManager />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
