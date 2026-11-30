import type { Metadata, Viewport } from "next";
import { Fraunces, IM_Fell_English, Pixelify_Sans } from "next/font/google";
import "./globals.css";

// Body and display text. Not preloaded: the 404's first frame doesn't use it.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

// 8-bit lettering: the console, dialogue boxes, title cards.
const pixelify = Pixelify_Sans({
  variable: "--font-pixelify",
  subsets: ["latin"],
  weight: ["500", "700"],
  display: "swap",
});

// Engraving-era type: the storybook opening's narrator and letter, and level 3.
// Preloaded because the 404's first screen speaks in it.
const fell = IM_Fell_English({
  variable: "--font-fell",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
});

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
    <html lang="en" className={`${fraunces.variable} ${pixelify.variable} ${fell.variable}`}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
