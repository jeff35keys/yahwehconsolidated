import type { Metadata } from "next";
import { ToastProvider } from "@/components/ToastProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Yahweh Consolidated Services Limited",
  description: "Yahweh Consolidated Services Limited business portal.",
  icons: {
    icon: "/images/RE-%20YAHWEH%20LOGO.jpg%20(2).jpeg",
    shortcut: "/images/RE-%20YAHWEH%20LOGO.jpg%20(2).jpeg",
    apple: "/images/RE-%20YAHWEH%20LOGO.jpg%20(2).jpeg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
