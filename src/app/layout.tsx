import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "./globals.css";
import "./privacy.css";

export const metadata: Metadata = {
	title: "LinkVault",
	description: "Save links and organize them by website, folder and tag.",
	referrer: "no-referrer",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return <html lang="en"><body>{children}</body></html>;
}
