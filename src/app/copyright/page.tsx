import { Contact, PolicyPage } from "../PolicyPage";

export const metadata = { title: "Copyright · LinkVault" };
export default function Copyright() {
	return (
		<PolicyPage title="Copyright and reports">
			<p>
				LinkVault stores private, encrypted bookmark collections. It has
				no public file hosting or sharing directory. We cannot read
				vault contents or remove content from another website.
			</p>
			<h2>Report an issue</h2>
			<p>
				Send copyright concerns to <Contact />. This is a general
				reporting address. We do not claim a registered US DMCA agent.
			</p>
			<p>
				Identify the work, the specific material or reference and how we
				can locate it on LinkVault. Include your name, contact address,
				phone, email and signature. Explain your good-faith belief that
				the use is unauthorized and state that the information is
				accurate and, under penalty of perjury, that you are authorized
				to act for the owner. Do not include vault credentials.
			</p>
			<h2>Review and response</h2>
			<p>
				We will review the report, ask for more details if necessary and
				act where appropriate. We may share relevant details with the
				affected user. If you believe your access was restricted by
				mistake, contact us to request review. We may terminate repeat
				infringers in appropriate circumstances.
			</p>
		</PolicyPage>
	);
}
