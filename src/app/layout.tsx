import type { Metadata } from "next";
import "@/ui/tokens.css";
import "@/ui/base.css";

export const metadata: Metadata = {
  title: "Pungtaokong",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
