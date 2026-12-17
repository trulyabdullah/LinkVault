import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import "./globals.css";
import "./privacy.css";

export const viewport: Viewport = { colorScheme: "dark", themeColor: "#000000" };

export const metadata: Metadata = {
	title: "LinkVault — Private bookmarks",
	icons: { icon: "/mark.svg" },
	description: "Save links in an encrypted vault. Sort by site, search with tags and sync across your devices.",
	referrer: "no-referrer",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return <html lang="en"><body>{children}</body></html>;
}
