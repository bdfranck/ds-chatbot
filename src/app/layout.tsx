import type { Metadata } from "next";
import "./globals.css";
import GoaInit from "./goa-init";

export const metadata: Metadata = {
  title: "GoA Design System Chat",
  description: "Chat UI backed by the Government of Alberta Design System MCP.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <GoaInit />
        {children}
      </body>
    </html>
  );
}
