import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import "./globals.css";
import "./privacy.css";

export const viewport: Viewport = { colorScheme: "light", themeColor: "#f5f6f8" };

export const metadata: Metadata = {
	title: "Can’t find a saved link? | LinkVault Bookmark Manager",
	icons: { icon: "/mark.svg" },
	description: "Links scattered across tabs, chats and apps? LinkVault organizes your bookmarks by website so you can search them all in one encrypted library.",
	referrer: "no-referrer",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return <html lang="en"><body>{children}</body></html>;
}
