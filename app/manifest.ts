import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ШвейПоток · Терминал швеи", short_name: "ШвейПоток", lang: "ru",
    start_url: "/terminal/work", scope: "/terminal/", display: "standalone",
    background_color: "#f5f4ee", theme_color: "#103e37",
    icons: [192, 512].map(size => ({ src: "/terminal/icon-" + size + ".png", sizes: size + "x" + size, type: "image/png" })),
  };
}
