import type { Metadata, Viewport } from "next";
import { MiniApp } from "./MiniApp";

export const metadata: Metadata = {
  title: "Спица — мини-приложение",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function TelegramMiniAppPage() {
  return <MiniApp />;
}
