import type { Metadata, Viewport } from "next";
import { Caveat, Fraunces } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  display: "swap",
});

// Pencilled addresses and the postal worker's handwriting.
const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
  display: "swap",
});

// TODO(online): add Pixelify_Sans as --font-pixelify for the console's printed
// lettering. Left out while the build machine was offline; --font-pixel in
// globals.css falls back to a monospace stack until then.

export const metadata: Metadata = {
  title: {
    default: "You're safe right now",
    template: "%s",
  },
  description: "This isn't ideal. Jump into the rabbit hole.",
};

export const viewport: Viewport = {
  themeColor: "#fff1cb",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${caveat.variable}`}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
