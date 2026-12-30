import type { Metadata } from "next";
import { ToastProvider } from "@/components/ToastProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Yahweh Consolidated Services Limited",
  description: "Yahweh Consolidated Services Limited business portal.",
  icons: {
    icon: "/images/new%20RE-%20YAHWEH%20LOGO.jpg%20(3).jpeg",
    shortcut: "/images/new%20RE-%20YAHWEH%20LOGO.jpg%20(3).jpeg",
    apple: "/images/new%20RE-%20YAHWEH%20LOGO.jpg%20(3).jpeg",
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
        <ToastProvider>
          {children}
          <footer className="global-footer">
            <span>© 2026 Yahweh</span>
          </footer>
        </ToastProvider>
      </body>
    </html>
  );
}
