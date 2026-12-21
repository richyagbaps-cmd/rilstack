import type { MetadataRoute } from "next";

// Lets staff put the work app on a phone's home screen or a computer's desktop. It opens at the staff login.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/staff",
    name: "Rick Investments Staff",
    short_name: "Rick Staff",
    description: "Orders, documents and accounts for Rick Investments Limited staff.",
    start_url: "/staff",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#ffffff",
    theme_color: "#2b0f3a",
    icons: [
      { src: "/icons/app-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/app-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/app-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
