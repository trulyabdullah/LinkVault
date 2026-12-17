import { ArrowLeft } from "lucide-react";
import { Brand } from "./Brand";

export default function NotFound() {
	return <main className="missing">
		<Brand />
		<div className="empty-art" aria-hidden />
		<p>404</p>
		<h1>Page not found</h1>
		<a className="secondary" href="/"><ArrowLeft size={16} /> Back to LinkVault</a>
	</main>;
}
