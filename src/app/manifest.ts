import type { MetadataRoute } from "next";

// Lets "Add to Home screen" open it full-screen like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Companion",
    short_name: "Companion",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [],
  };
}
