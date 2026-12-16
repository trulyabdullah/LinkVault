"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Vault } from "../types/vault";
import { loadVault } from "../services/vaultStorage";
import { saveChanges, type VaultSession } from "../services/vaultSession";
import { Dashboard } from "./Dashboard";
import { useAccount } from "./Account";
import { VaultAccess, type AccessScreen } from "./VaultAccess";
import { exampleVault } from "./examples";

type Screen =
	| { kind: AccessScreen; hasRecovery?: boolean }
	| { kind: "demo"; vault: Vault }
	| { kind: "open"; session: VaultSession };

const IDLE_TIMEOUT = 15 * 60 * 1000;

export default function Home() {
	const [screen, setScreen] = useState<Screen>({ kind: "checking" });
	const securityChannel = useRef<BroadcastChannel | null>(null);

	useEffect(() => {
		if (!window.BroadcastChannel) return;
		let channel: BroadcastChannel;
		try {
			channel = new BroadcastChannel("linkvault-security");
		} catch {
			// Storage checks still reject stale saves if the browser blocks tab messaging.
			return;
		}
		securityChannel.current = channel;
		channel.onmessage = event => {
			if (event.data === "credentials-changed") {
				setScreen(current => current.kind === "demo" ? current : { kind: "checking" });
			}
		};
		return () => {
			securityChannel.current = null;
			channel.close();
		};
	}, []);

	useEffect(() => {
		if (screen.kind !== "checking") return;
		let cancelled = false;

		async function checkStorage() {
			try {
				if (!window.crypto.subtle) throw new Error("Web Crypto unavailable");
				const stored = await loadVault();
				if (!cancelled) setScreen({ kind: stored ? "locked" : "create", hasRecovery: !!stored?.recoveryWrap });
			} catch {
				// A failed read must never send the user through new vault creation.
				if (!cancelled) setScreen({ kind: "unavailable" });
			}
		}

		void checkStorage();
		return () => { cancelled = true; };
	}, [screen.kind]);

	// A locked screen holds neither the vault key nor the decrypted bookmarks.
	const lock = useCallback(() => {
		setScreen({ kind: "checking" });
	}, []);
	const account = useAccount(lock);

	function open(session: VaultSession) {
		// A delayed unlock or write must never reopen a locked screen.
		setScreen(current => current === screen ? { kind: "open", session } : current);
	}

	function credentialsChanged(session: VaultSession) {
		securityChannel.current?.postMessage("credentials-changed");
		open(session);
	}

	useEffect(() => {
		// Setup, recovery and restore can also hold a decrypted session before confirmation.
		if (screen.kind === "checking" || screen.kind === "demo" || screen.kind === "unavailable") return;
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
	}, [screen.kind, lock]);

	if (screen.kind === "demo") {
		return <Dashboard vault={screen.vault} onExit={lock}
			onChange={async vault => setScreen({ kind: "demo", vault })} />;
	}

	if (screen.kind === "open") {
		return <Dashboard vault={screen.session.vault} onExit={lock}
			local={{
				account,
				snapshot: screen.session.snapshot,
				onUpdated: credentialsChanged,
			}}
			onChange={async next => {
				open(await saveChanges(screen.session, next));
			}} />;
	}

	return <VaultAccess key={screen.kind} mode={screen.kind} hasRecovery={!!screen.hasRecovery} account={account}
		onOpen={open} onUpdated={credentialsChanged}
		onDemo={() => setScreen({ kind: "demo", vault: exampleVault() })}
		onRetry={lock} />;
}
