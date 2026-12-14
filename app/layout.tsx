import type { Metadata } from "next";
import { Noto_Sans_KR } from "next/font/google";
import "./globals.css";
import FloatingActions from "./components/FloatingActions";

const notoSansKR = Noto_Sans_KR({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-noto-sans-kr",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://내전.com"),
  title: "내전.GG",
  description: "내전을 더 재밌게 즐기자",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <head>
        {/* NGG_ADSENSE_V1 */}
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1247985291683890"
          crossOrigin="anonymous"
        />
      </head>
      <body className={notoSansKR.variable}>
        {children}
        <FloatingActions />
      </body>
    </html>
  );
}