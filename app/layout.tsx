import type { Metadata } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: "Hanzi Grove",
  description: "Your Mandarin flashcards, six-step lessons and spaced reviews.",

  icons: { icon: "/favicon.svg", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "Hanzi Grove", statusBarStyle: "default" },
}
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
        <meta name="theme-color" content="#155c49" />
        <link rel="preload" href="/dm.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="stylesheet" href="/kai/kaiyuan-kai-sc.css" />
        <link rel="preload" href="/landscape.webp" media="(min-width:761px)" as="image" />
        <link rel="preload" href="/phone.webp" media="(max-width:760px)" as="image" />
      </head>
      <body>{children}</body>
    </html>
  )
}
