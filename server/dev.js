import next from "next";
import { createServer } from "node:http";
import { serveAccount } from "./adapter.js";

const port = Number(process.env.PORT || 3000);
const hostname = "127.0.0.1";
const app = next({ dev: true, hostname, port });
const handle = app.getRequestHandler();
await app.prepare();
createServer((req, res) => {
	if (req.url === "/api/linkvault") {
		void serveAccount(req, res, process.env).catch(() => res.writeHead(500).end());
		return;
	}
	void handle(req, res);
}).listen(port, hostname, () => console.log("LinkVault running on http://localhost:" + port));
