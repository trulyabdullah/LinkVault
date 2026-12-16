"use client";

import { useEffect, useState } from "react";
import type { Vault } from "../types/vault";
import { loadVault } from "../services/vaultStorage";
import { saveChanges, type VaultSession } from "../services/vaultSession";
import { Dashboard } from "./Dashboard";
import { VaultAccess, type AccessScreen } from "./VaultAccess";
import { exampleVault } from "./examples";

type Screen =
	| { kind: AccessScreen }
	| { kind: "demo"; vault: Vault }
	| { kind: "open"; session: VaultSession };

const IDLE_TIMEOUT = 15 * 60 * 1000;

export default function Home() {
	const [screen, setScreen] = useState<Screen>({ kind: "checking" });

	useEffect(() => {
		if (screen.kind !== "checking") return;
		let cancelled = false;

		async function checkStorage() {
			try {
				if (!window.crypto.subtle) throw new Error("Web Crypto unavailable");
				const stored = await loadVault();
				if (!cancelled) setScreen({ kind: stored ? "locked" : "create" });
			} catch {
				// A failed read must never send the user through new vault creation.
				if (!cancelled) setScreen({ kind: "unavailable" });
			}
		}

		void checkStorage();
		return () => { cancelled = true; };
	}, [screen.kind]);

	// A locked screen holds neither the vault key nor the decrypted bookmarks.
	function lock() {
		setScreen({ kind: "checking" });
	}

	useEffect(() => {
		if (screen.kind !== "open") return;
		let lastActivity = Date.now();
		let timer = window.setTimeout(lock, IDLE_TIMEOUT);

		function resetTimer() {
			if (Date.now() - lastActivity >= IDLE_TIMEOUT) return lock();
			lastActivity = Date.now();
			window.clearTimeout(timer);
			timer = window.setTimeout(lock, IDLE_TIMEOUT);
		}

		function checkTimeout() {
			if (Date.now() - lastActivity >= IDLE_TIMEOUT) lock();
		}

		const events = ["keydown", "pointerdown", "wheel", "touchmove"];
		for (const event of events) window.addEventListener(event, resetTimer, { passive: true });
		document.addEventListener("visibilitychange", checkTimeout);
		window.addEventListener("pagehide", lock);
		return () => {
			window.clearTimeout(timer);
			for (const event of events) window.removeEventListener(event, resetTimer);
			document.removeEventListener("visibilitychange", checkTimeout);
			window.removeEventListener("pagehide", lock);
		};
	}, [screen.kind]);

	if (screen.kind === "demo") {
		return <Dashboard vault={screen.vault} onExit={lock}
			onChange={async vault => setScreen({ kind: "demo", vault })} />;
	}

	if (screen.kind === "open") {
		return <Dashboard vault={screen.session.vault} onExit={lock}
			backups={{
				snapshot: screen.session.snapshot,
				onRestored: session => setScreen(current => current === screen ? { kind: "open", session } : current),
			}}
			onChange={async next => {
				const session = await saveChanges(screen.session, next);
				// A delayed write must never reopen a locked screen.
				setScreen(current => current === screen ? { kind: "open", session } : current);
			}} />;
	}

	return <VaultAccess key={screen.kind} mode={screen.kind}
		onOpen={session => setScreen({ kind: "open", session })}
		onDemo={() => setScreen({ kind: "demo", vault: exampleVault() })}
		onRetry={lock} />;
}
