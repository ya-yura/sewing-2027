import type { Viewport } from "next";
import "./station.css";

export const viewport: Viewport = { themeColor: "#103e37", viewportFit: "cover" };

export default function TerminalLayout({ children }: { children: React.ReactNode }) {
  return <main className="station">{children}</main>;
}
