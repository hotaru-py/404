import type { NextConfig } from "next";

// Baseline hardening headers. CSP is deliberately out of scope.
// accelerometer/gyroscope/magnetometer are NOT denied: the tilt-to-steer
// controls in app/_rabbit/steer.tsx and app/_counter/game-slot.tsx use
// DeviceOrientationEvent.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=()",
  },
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
