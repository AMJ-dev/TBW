import { useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useFlutterwave, closePaymentModal } from "flutterwave-react-v3";
import { Check, CheckCircle2, Copy, CreditCard, Download, Eye, RefreshCw, Search, Upload, Wallet } from "lucide-react";
import { toast } from "sonner";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Link } from "@/components/router-link";
import { Input } from "@/components/ui/input";
import UserContext from "@/lib/userContext";
import { comp_name } from "@/lib/constants";
import { generate_tx_ref } from "@/lib/functions";
import { http, type Resp } from "@/lib/httpClient";

type InvoiceOption = {
	id: string;
	invoice_number: string;
	category: string;
	balance: number;
	currency: string;
	display_status: string;
	shipment_reference: string | null;
	bill_of_lading: string | null;
};
type PaymentReceipt = {
	id: string;
	payment_reference: string;
	receipt_number: string;
	invoice_id: string | null;
	invoice_number: string | null;
	credit_application_id?: string | null;
	credit_tier_name?: string | null;
	amount: number;
	currency: string;
	method: string;
	bank_reference: string | null;
	status: string;
	received_at: string;
	proof_available?: boolean;
};
type BankAccount = {
	id?: string;
	country?: string;
	bank_name?: string;
	account_name?: string;
	account_number?: string;
	currency?: string;
	swift_code?: string;
	routing_number?: string;
	bank_code?: string;
	branch_name?: string;
	branch_address?: string;
	bank_address?: string;
	account_type?: string;
	intermediary_bank?: string;
	intermediary_swift_code?: string;
	intermediary_bank_address?: string;
};
type PortalFinancePayload = {
	invoices?: InvoiceOption[];
	payments?: PaymentReceipt[];
	bank_accounts?: BankAccount[];
	payment_options?: { bank_transfer_enabled?: boolean; card_enabled?: boolean; flutterwave_public_key?: string };
};
type CreditApplication = {
	id: string;
	tier_name: string | null;
	requested_limit: number;
	status: string;
	created_at: string;
	payment_terms: string | null;
	paid_amount: number;
	pending_amount: number;
	balance_due: number;
	available_to_pay: number;
};

const normaliseBankAccount = (raw: unknown): BankAccount => {
	const record = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
	const value = (...keys: string[]) => {
		const match = keys.map((key) => record[key]).find((item) => item !== undefined && item !== null && String(item).trim() !== "");
		return match === undefined || match === null ? "" : String(match);
	};
	return {
		id: value("id"),
		country: (value("country") || "NG").toUpperCase(),
		bank_name: value("bank_name", "bankName"),
		account_name: value("account_name", "accountName"),
		account_number: value("account_number", "accountNumber"),
		currency: "NGN",
		bank_code: value("bank_code", "bankCode"),
		routing_number: value("routing_number", "routingNumber"),
		swift_code: value("swift_code", "swiftCode"),
		branch_name: value("branch_name", "branchName"),
		branch_address: value("branch_address", "branchAddress"),
		bank_address: value("bank_address", "bankAddress"),
		account_type: value("account_type", "accountType"),
		intermediary_bank: value("intermediary_bank", "intermediary_bank_name", "intermediaryBank", "intermediaryBankName"),
		intermediary_swift_code: value("intermediary_swift_code", "intermediarySwiftCode"),
		intermediary_bank_address: value("intermediary_bank_address", "intermediaryBankAddress"),
	};
};

const money = (amount: number, currency = "NGN") =>
	new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
const date = (value: string) => {
	const parsed = new Date(value.includes("T") ? value : value.replace(" ", "T"));
	return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString("en-NG", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const methodName = (value: string) => ({ BANK_TRANSFER: "Bank transfer", CARD: "Card" }[value] ?? value.replaceAll("_", " "));
const statusName = (value: string) => ({ RECONCILED: "Reconciled", PENDING: "Pending review", UNALLOCATED: "Unallocated", FAILED: "Failed" }[value] ?? value);
const localDateTime = () => {
	const now = new Date();
	now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
	return now.toISOString().slice(0, 16);
};

function CopyAccountField({ label, value }: { label: string; value?: string | undefined }) {
	const [copied, setCopied] = useState(false);
	if (!value?.trim()) return null;

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(value);
			setCopied(true);
			toast.success(`${label} copied`);
			window.setTimeout(() => setCopied(false), 1600);
		} catch {
			toast.error(`Could not copy ${label.toLowerCase()}`);
		}
	};

	return (
		<div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-line/70 bg-paper px-3 py-2.5">
			<div className="min-w-0">
				<p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">{label}</p>
				<p className="mt-1 break-all font-mono text-sm font-semibold text-ink">{value}</p>
			</div>
			<Button unstyled type="button" onClick={() => void copy()} aria-label={`Copy ${label}`} title={`Copy ${label}`} className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-soft transition hover:bg-sand hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">
				{copied ? <Check className="size-4 text-teal-deep" /> : <Copy className="size-4" />}
			</Button>
		</div>
	);
}

export default function PortalPaymentsRoute() {
	const { my_details } = useContext(UserContext);
	const location = useLocation();
	const navigate = useNavigate();
	const { creditApplicationId } = useParams<{ creditApplicationId?: string }>();
	const [searchParams] = useSearchParams();
	const isCreditRemittance = Boolean(creditApplicationId);
	const isRemittancePage = location.pathname.includes("/remittance");
	const [payments, setPayments] = useState<PaymentReceipt[]>([]);
	const [invoices, setInvoices] = useState<InvoiceOption[]>([]);
	const [creditApplication, setCreditApplication] = useState<CreditApplication | null>(null);
	const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
	const [cardEnabled, setCardEnabled] = useState(false);
	const [flutterwavePublicKey, setFlutterwavePublicKey] = useState("");
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [verifyingCard, setVerifyingCard] = useState(false);
	const [error, setError] = useState("");
	const [formError, setFormError] = useState("");
	const [cardResult, setCardResult] = useState("");
	const [cardReturn, setCardReturn] = useState<{ txRef: string; transactionId: string } | null>(null);
	const [search, setSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState("ALL");
	const [selectedReceipt, setSelectedReceipt] = useState<PaymentReceipt | null>(null);
	const [formInvoice, setFormInvoice] = useState("");
	const [formAmount, setFormAmount] = useState("");
	const [formMethod, setFormMethod] = useState("BANK_TRANSFER");
	const [formRef, setFormRef] = useState("");
	const [formReceivedAt, setFormReceivedAt] = useState(localDateTime);
	const [proofFile, setProofFile] = useState<File | null>(null);
	const [cardTxRef, setCardTxRef] = useState(() => generate_tx_ref("ORG"));
	const verificationRef = useRef("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const [response, creditResponse] = await Promise.all([
				http.get("/portal/finance/"),
				creditApplicationId ? http.get(`/portal/credit/?application_id=${encodeURIComponent(creditApplicationId)}`) : Promise.resolve(null),
			]);
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not load your payment ledger.");
			const payload = (result.code ?? {}) as PortalFinancePayload;
			if (creditResponse) {
				const creditResult = creditResponse.data as Resp;
				if (creditResult.error) throw new Error(typeof creditResult.message === "string" ? creditResult.message : "Could not load this credit application.");
				const creditPayload = (creditResult.code ?? {}) as { application?: CreditApplication };
				setCreditApplication(creditPayload.application ?? null);
			} else setCreditApplication(null);
			setPayments(Array.isArray(payload.payments) ? payload.payments : []);
			setInvoices(Array.isArray(payload.invoices) ? payload.invoices : []);
			setBankAccounts(Array.isArray(payload.bank_accounts) ? payload.bank_accounts.map(normaliseBankAccount) : []);
			setCardEnabled(Boolean(payload.payment_options?.card_enabled));
			setFlutterwavePublicKey(String(payload.payment_options?.flutterwave_public_key ?? ""));
			if (!payload.payment_options?.card_enabled) setFormMethod("BANK_TRANSFER");
		} catch (reason) {
			setPayments([]);
			setInvoices([]);
			setBankAccounts([]);
			setCreditApplication(null);
			setError(reason instanceof Error ? reason.message : "Could not load your payment ledger.");
		} finally {
			setLoading(false);
		}
	}, [creditApplicationId]);

	useEffect(() => { void load(); }, [load]);
	useEffect(() => {
		if (my_details?.id) setCardTxRef(generate_tx_ref(my_details.id));
	}, [my_details?.id]);

	const runCardVerification = useCallback(async (txRef: string, transactionId: string) => {
		if (!txRef || !transactionId || verificationRef.current === txRef) return;
		verificationRef.current = txRef;
		setCardReturn({ txRef, transactionId });
		setVerifyingCard(true);
		setCardResult("");
		const form = new FormData();
		form.set("tx_ref", txRef);
		form.set("transaction_id", transactionId);
		try {
			const response = await http.post("/portal/finance/verify/", form);
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Flutterwave payment could not be verified.");
			setCardResult(isCreditRemittance ? "Card payment verified and applied to your credit application." : "Card payment verified and applied to your invoice.");
			setCardReturn(null);
			setCardTxRef(generate_tx_ref(my_details?.id ?? "ORG"));
			await load();
		} catch (reason) {
			verificationRef.current = "";
			setCardResult(reason instanceof Error ? reason.message : "Flutterwave payment could not be verified.");
		} finally {
			setVerifyingCard(false);
			navigate(isCreditRemittance ? `/portal/payments/remittance/${creditApplicationId}` : "/portal/payments/remittance", { replace: true });
		}
	}, [creditApplicationId, isCreditRemittance, load, my_details?.id, navigate]);

	useEffect(() => {
		const txRef = searchParams.get("tx_ref") ?? "";
		const transactionId = searchParams.get("transaction_id") ?? "";
		const resultStatus = searchParams.get("status") ?? "";
		if (!isRemittancePage || (!txRef && !resultStatus)) return;
		if ((!txRef || !transactionId) && resultStatus && resultStatus.toLowerCase() !== "successful") {
			setCardResult("Card payment was not completed. You can retry with Flutterwave.");
			 navigate(isCreditRemittance ? `/portal/payments/remittance/${creditApplicationId}` : "/portal/payments/remittance", { replace: true });
			return;
		}
		if (txRef && transactionId) void runCardVerification(txRef, transactionId);
	}, [creditApplicationId, isCreditRemittance, isRemittancePage, navigate, runCardVerification, searchParams]);

	useEffect(() => {
		const invoiceId = searchParams.get("invoice_id");
		if (!isCreditRemittance && invoiceId && invoices.some((invoice) => invoice.id === invoiceId)) {
			setFormInvoice(invoiceId);
			if (!isRemittancePage) navigate("/portal/payments/remittance?invoice_id=" + encodeURIComponent(invoiceId), { replace: true });
		}
	}, [invoices, isCreditRemittance, searchParams, isRemittancePage, navigate]);

	const filtered = useMemo(() => {
		const query = search.trim().toLowerCase();
		return payments.filter((payment) => {
			const searchable = [payment.receipt_number, payment.payment_reference, payment.invoice_number, payment.credit_tier_name, payment.credit_application_id, payment.bank_reference, payment.method].join(" ").toLowerCase();
			return searchable.includes(query) && (statusFilter === "ALL" || payment.status === statusFilter);
		});
	}, [payments, search, statusFilter]);
	const settled = payments.filter((payment) => payment.status === "RECONCILED");
	const pending = payments.filter((payment) => payment.status === "PENDING" || payment.status === "UNALLOCATED");
	const selectedInvoice = invoices.find((invoice) => invoice.id === formInvoice);
	const availableToPay = isCreditRemittance ? Number(creditApplication?.available_to_pay ?? 0) : Number(selectedInvoice?.balance ?? 0);
	const payableCurrency = isCreditRemittance ? "NGN" : selectedInvoice?.currency || "NGN";
	const creditCanPay = creditApplication?.status === "APPROVED" && availableToPay > 0;
	const amountToPay = formMethod === "CARD" ? availableToPay : Number(formAmount || 0);
	useEffect(() => {
		if (formMethod === "CARD" && availableToPay > 0) {
			const payable = String(availableToPay);
			setFormAmount((current) => current === payable ? current : payable);
		}
	}, [availableToPay, formMethod]);
	const flutterwaveConfig = useMemo(() => ({
		public_key: flutterwavePublicKey,
		tx_ref: cardTxRef,
		amount: amountToPay,
		currency: payableCurrency,
		payment_options: "card,mobilemoney,ussd",
		customer: {
			email: my_details?.email || "",
			phone_number: my_details?.phone || "",
			name: my_details?.full_name || "",
		},
		customizations: {
			title: comp_name,
			description: `${comp_name} Bonded Terminal`,
			logo: "/logo.png",
		},
	}), [amountToPay, cardTxRef, flutterwavePublicKey, my_details?.email, my_details?.full_name, my_details?.phone, payableCurrency]);
	const handleFlutterPayment = useFlutterwave(flutterwaveConfig);

	const submitRemittance = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSaving(true);
		setFormError("");
		const targetIsPayable = isCreditRemittance
			? creditApplication?.status === "APPROVED" && availableToPay > 0
			: Boolean(selectedInvoice && selectedInvoice.balance > 0);
		if (!targetIsPayable || !Number.isFinite(amountToPay) || amountToPay <= 0 || amountToPay > availableToPay) {
			setFormError(isCreditRemittance ? "This approved credit application has no amount available to pay." : "Choose an open invoice and enter an amount within its remaining balance.");
			setSaving(false);
			return;
		}
		try {
			if (formMethod === "CARD") {
				if (!cardEnabled) throw new Error("Card payment is currently unavailable.");
				if (payableCurrency !== "NGN") throw new Error("Flutterwave card payments are available for Naira payments only.");
				if (!flutterwavePublicKey) throw new Error("The Flutterwave public key is not configured.");
				if (!my_details?.email) throw new Error("Your account needs a valid email address before you can pay by card.");
				const checkout = new FormData();
				if (isCreditRemittance && creditApplicationId) checkout.set("credit_application_id", creditApplicationId);
				else if (selectedInvoice) checkout.set("invoice_id", selectedInvoice.id);
				checkout.set("amount", String(amountToPay));
				checkout.set("tx_ref", cardTxRef);
				const response = await http.post("/portal/finance/checkout/", checkout);
				const result = response.data as Resp;
				if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not start secure card payment.");
				const checkoutCode = (result.code ?? {}) as { tx_ref?: string; payment_reference?: string };
				const txRef = String(checkoutCode.tx_ref ?? checkoutCode.payment_reference ?? "");
				if (!txRef || txRef !== cardTxRef) throw new Error("The payment reference could not be confirmed. Please retry.");
				handleFlutterPayment({
					callback: (paymentResponse) => {
						closePaymentModal();
						if (String(paymentResponse?.status ?? "").toLowerCase() !== "successful") {
							setCardResult("Flutterwave did not report a successful payment. You can try again.");
							return;
						}
						const returnedTxRef = String(paymentResponse?.tx_ref ?? txRef);
						const transactionId = String(paymentResponse?.transaction_id ?? "");
						void runCardVerification(returnedTxRef, transactionId);
					},
					onClose: () => setCardTxRef(generate_tx_ref(my_details?.id ?? "ORG")),
				});
				return;
			}

			if (payableCurrency !== "NGN") throw new Error("Only Nigerian Naira bank accounts are configured. Contact terminal finance about this payment.");
			if (!proofFile) throw new Error("Upload proof of payment for your bank transfer.");
			const form = new FormData();
			if (isCreditRemittance && creditApplicationId) form.set("credit_application_id", creditApplicationId);
			else if (selectedInvoice) form.set("invoice_id", selectedInvoice.id);
			form.set("amount", String(amountToPay));
			form.set("method", "BANK_TRANSFER");
			form.set("bank_reference", formRef.trim());
			form.set("received_at", formReceivedAt);
			form.set("proof_of_payment", proofFile);
			const response = await http.post("/portal/finance/", form);
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not submit this remittance.");
			setFormInvoice("");
			setFormAmount("");
			setFormRef("");
			setProofFile(null);
			setCardResult(isCreditRemittance ? "Transfer proof submitted for this credit application. A terminal finance operator must approve it." : "Transfer proof submitted. A terminal finance operator must approve it.");
			await load();
			navigate("/portal/payments");
		} catch (reason) {
			setFormError(reason instanceof Error ? reason.message : "Could not submit this payment.");
		} finally {
			setSaving(false);
		}
	};

	const exportCsv = () => {
		const columns = ["Receipt", "Payment reference", "Invoice / credit application", "Method", "Amount", "Received", "Bank reference", "Status"];
		const rows = filtered.map((payment) => [payment.receipt_number, payment.payment_reference, payment.credit_application_id ? `${payment.credit_tier_name || "Credit application"} · ${payment.credit_application_id}` : payment.invoice_number, methodName(payment.method), payment.amount, payment.received_at, payment.bank_reference, statusName(payment.status)]);
		const csv = [columns, ...rows].map((row) => row.map((value) => "\"" + String(value ?? "").replaceAll("\"", "\"\"") + "\"").join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = "trinu-payment-ledger-" + new Date().toLocaleDateString("en-CA") + ".csv";
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	const closeRemittancePage = () => navigate("/portal/payments");
	const remittanceForm = (
		<form onSubmit={submitRemittance} className="space-y-5">
			{isCreditRemittance ? (
				creditApplication ? <section className="rounded-xl border border-line bg-sand/50 p-4">
					<div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">Approved credit application</p><h2 className="mt-1 font-display text-lg font-bold text-ink">{creditApplication.tier_name || "Credit application"}</h2><p className="mt-1 font-mono text-[11px] text-ink-soft">Application {creditApplication.id}</p></div><span className="rounded-full border border-line bg-paper px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink">{creditApplication.status.replaceAll("_", " ")}</span></div>
					<div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-lg bg-paper p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Approved amount</p><p className="mt-1 font-mono text-sm font-bold text-ink">{money(creditApplication.requested_limit)}</p></div><div className="rounded-lg bg-paper p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Paid</p><p className="mt-1 font-mono text-sm font-bold text-ink">{money(creditApplication.paid_amount)}</p></div><div className="rounded-lg bg-paper p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Still due</p><p className="mt-1 font-mono text-sm font-bold text-orange-deep">{money(creditApplication.balance_due)}</p></div></div>
					{creditApplication.payment_terms && <p className="mt-3 text-xs text-ink-soft">Approved terms · {creditApplication.payment_terms}</p>}
					{creditApplication.available_to_pay <= 0 && creditApplication.balance_due > 0 && <p role="status" className="mt-3 rounded-lg border border-orange/25 bg-orange/10 p-3 text-xs leading-5 text-orange-deep">A payment for this application is awaiting finance review. You can submit another payment after the pending transfer is reviewed.</p>}
					{creditApplication.balance_due <= 0 && <p role="status" className="mt-3 rounded-lg border border-teal/25 bg-teal/10 p-3 text-xs leading-5 text-teal-deep">This approved credit application has been paid in full.</p>}
				</section> : <p role="alert" className="rounded-lg bg-coral/5 p-3 text-sm text-coral">The requested credit application could not be found.</p>
			) : <label className="block text-xs font-semibold text-ink-soft">
				Invoice
				<select required value={formInvoice} onChange={(event) => {
					const nextInvoice = invoices.find((invoice) => invoice.id === event.target.value);
					setFormInvoice(event.target.value);
					if (formMethod === "CARD" && nextInvoice) setFormAmount(String(nextInvoice.balance));
					if (nextInvoice?.currency !== "NGN") setFormMethod("BANK_TRANSFER");
				}} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink">
					<option value="">Select an open invoice</option>
					{invoices.filter((invoice) => invoice.balance > 0 && invoice.display_status !== "Void").map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.invoice_number} · {invoice.shipment_reference || "shipment"} · B/L {invoice.bill_of_lading || "—"} · {money(invoice.balance, invoice.currency)} due</option>)}
				</select>
			</label>}
			{((!isCreditRemittance && selectedInvoice) || (isCreditRemittance && creditApplication?.status === "APPROVED" && availableToPay > 0)) && (
				<div className="rounded-lg border border-line bg-sand/50 p-4">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div><p className="text-xs font-semibold text-ink">{isCreditRemittance ? `${creditApplication?.tier_name || "Approved credit"} payment` : `${selectedInvoice?.invoice_number} · ${selectedInvoice?.category}`}</p><p className="mt-1 text-xs text-ink-soft">{isCreditRemittance ? "Available to pay" : "Remaining balance"}</p></div>
						<p className="font-mono text-sm font-semibold text-ink">{money(availableToPay, payableCurrency)}</p>
					</div>
					<div className="mt-3 grid gap-3 sm:grid-cols-2">
						<label className="block text-xs font-semibold text-ink-soft">{formMethod === "CARD" ? `Amount (fixed · ${payableCurrency})` : `Amount (${payableCurrency})`}<Input required min="0.01" max={availableToPay} step="0.01" type="number" value={formMethod === "CARD" ? String(availableToPay) : formAmount} onChange={(event) => setFormAmount(event.target.value)} disabled={formMethod === "CARD"} className="mt-1.5 border-line bg-paper disabled:cursor-not-allowed disabled:bg-sand" /></label>
						<label className="block text-xs font-semibold text-ink-soft">Payment method<select value={formMethod} onChange={(event) => {
							const method = event.target.value;
							setFormMethod(method);
							if (method === "CARD") setFormAmount(String(availableToPay));
						}} className="mt-1.5 h-10 w-full rounded-md border border-line bg-paper px-3 text-sm text-ink"><option value="BANK_TRANSFER">Bank transfer</option>{cardEnabled && payableCurrency === "NGN" && <option value="CARD">Card · Flutterwave</option>}</select></label>
					</div>
				</div>
			)}
			{formMethod === "BANK_TRANSFER" && (!isCreditRemittance || creditCanPay) && (
				<>
					<section className="space-y-3 rounded-xl border border-line bg-paper p-4">
						<div>
							<h3 className="text-sm font-semibold text-ink">Company bank account</h3>
							<p className="mt-1 text-xs leading-5 text-ink-soft">Use the labeled details below to make your bank transfer. This account accepts Nigerian Naira (NGN).</p>
						</div>
						{payableCurrency !== "NGN" && <p role="note" className="rounded-md border border-orange/30 bg-orange/10 p-3 text-xs leading-5 text-orange-deep">This payment is in {payableCurrency}. The configured bank account accepts NGN only; contact terminal finance for payment instructions.</p>}
						{bankAccounts.filter((account) => account.currency === "NGN").length ? bankAccounts.filter((account) => account.currency === "NGN").map((account, index) => (
							<article key={account.id ?? index} className="rounded-lg bg-sand/60 p-4">
								<div className="flex flex-wrap items-start justify-between gap-3">
									<div>
										<p className="font-semibold text-ink">{account.bank_name || "Nigerian bank account"}</p>
										<p className="mt-1 text-xs text-ink-soft">Company collection account · NGN</p>
									</div>
									<Button unstyled type="button" onClick={async () => {
										const details = [
											["Country", "Nigeria"], ["Settlement currency", "Nigerian Naira (NGN)"],
											["Bank name", account.bank_name], ["Account name", account.account_name], ["Account number", account.account_number],
											["Bank code", account.bank_code], ["Routing number", account.routing_number], ["SWIFT / BIC code", account.swift_code],
											["Branch name", account.branch_name], ["Branch address", account.branch_address], ["Bank address", account.bank_address],
											["Account type", account.account_type], ["Intermediary bank", account.intermediary_bank],
											["Intermediary SWIFT / BIC code", account.intermediary_swift_code], ["Intermediary bank address", account.intermediary_bank_address]
										].filter(([, value]) => Boolean(value?.trim())).map(([label, value]) => `${label}: ${value}`).join("\n");
										try { await navigator.clipboard.writeText(details); toast.success("Bank account details copied"); }
										catch { toast.error("Could not copy bank account details"); }
									}} className="inline-flex items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2 text-xs font-semibold text-ink transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">
										<Copy className="size-4" /> Copy all details
									</Button>
								</div>
								<div className="mt-4 grid gap-2 sm:grid-cols-2">
									<CopyAccountField label="Country" value="Nigeria" />
									<CopyAccountField label="Settlement currency" value="Nigerian Naira (NGN)" />
									<CopyAccountField label="Bank name" value={account.bank_name} />
									<CopyAccountField label="Account name" value={account.account_name} />
									<CopyAccountField label="Account number" value={account.account_number} />
									<CopyAccountField label="Bank code" value={account.bank_code} />
									<CopyAccountField label="Routing number" value={account.routing_number} />
									<CopyAccountField label="SWIFT / BIC code" value={account.swift_code} />
									<CopyAccountField label="Branch name" value={account.branch_name} />
									<CopyAccountField label="Branch address" value={account.branch_address} />
									<CopyAccountField label="Bank address" value={account.bank_address} />
									<CopyAccountField label="Account type" value={account.account_type} />
									<CopyAccountField label="Intermediary bank" value={account.intermediary_bank} />
									<CopyAccountField label="Intermediary SWIFT / BIC code" value={account.intermediary_swift_code} />
									<CopyAccountField label="Intermediary bank address" value={account.intermediary_bank_address} />
								</div>
							</article>
						)) : <p className="rounded-lg bg-orange/10 p-3 text-xs leading-5 text-orange-deep">No Nigerian Naira bank account is configured yet. Contact terminal finance before making a transfer.</p>}
					</section>
					<div className="grid gap-3 sm:grid-cols-2">
						<label className="block text-xs font-semibold text-ink-soft">Bank transfer reference <span className="text-coral">*</span><Input required maxLength={150} value={formRef} onChange={(event) => setFormRef(event.target.value)} placeholder="Reference shown by your bank" className="mt-1.5 border-line bg-sand" /></label>
						<label className="block text-xs font-semibold text-ink-soft">Transfer date and time<Input required type="datetime-local" value={formReceivedAt} onChange={(event) => setFormReceivedAt(event.target.value)} className="mt-1.5 border-line bg-sand" /></label>
					</div>
					<label className="block text-xs font-semibold text-ink-soft">Proof of payment <span className="text-coral">*</span><Input required type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setProofFile(event.target.files?.[0] ?? null)} className="mt-1.5 border-line bg-sand file:mr-3 file:rounded file:border-0 file:bg-paper file:px-2 file:py-1 file:text-xs" /><span className="mt-1 block font-normal text-ink-soft">PDF, JPEG, PNG, or WebP up to 10 MB. Finance staff can view it securely.</span></label>
					<p className="rounded-md bg-sand p-3 text-xs leading-5 text-ink-soft">Bank transfer payments stay pending until a terminal finance operator reviews your proof and approves the payment.</p>
				</>
			)}
			{formMethod === "CARD" && (!isCreditRemittance || creditCanPay) && <p className="rounded-md bg-sky/10 p-3 text-xs leading-5 text-sky-deep">You will continue to Flutterwave’s secure card checkout. The {isCreditRemittance ? "credit application" : "invoice"} is updated only after the server verifies the transaction with Flutterwave.</p>}
			{formError && <p role="alert" className="rounded-lg bg-coral/5 p-3 text-sm text-coral">{formError}</p>}
			{(!isCreditRemittance || creditCanPay) && <div className="flex justify-end gap-2 border-t border-line pt-4"><Button type="button" variant="outline" onClick={closeRemittancePage} disabled={saving}>Cancel</Button><Button type="submit" disabled={saving || loading || verifyingCard || (isCreditRemittance ? !creditCanPay : !selectedInvoice) || (formMethod === "CARD" && (!cardEnabled || payableCurrency !== "NGN")) || (formMethod === "BANK_TRANSFER" && payableCurrency !== "NGN")} className="bg-orange text-white hover:bg-orange-deep">{saving ? "Submitting…" : formMethod === "CARD" ? "Continue to Flutterwave" : "Submit transfer proof"}</Button></div>}
		</form>
	);

	return (
		<AppShell title="Payments" eyebrow="Stakeholder Receipts & Remittances">
			<WorkspacePageHeader eyebrow={isRemittancePage ? (isCreditRemittance ? "Credit · Payment" : "Treasury · New payment") : "Treasury & settlement desk"} title={isRemittancePage ? (isCreditRemittance ? "Pay approved credit" : "Pay an invoice") : "Payment receipts & remittances"} detail={isRemittancePage ? (isCreditRemittance ? "This payment is linked to the credit application you selected." : "Choose an operator-issued or overstay invoice, then pay by bank transfer or available card checkout.") : "Review receipts, submit transfer proof, and track payment approvals."} actions={isRemittancePage ? <Button variant="outline" onClick={closeRemittancePage} className="border-line bg-paper text-ink">Back to payments</Button> : <>
				<Button variant="outline" onClick={exportCsv} disabled={!filtered.length} className="border-line bg-paper text-ink"><Download className="size-4" /> Export CSV</Button>
				<Button variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh payments" className="border-line bg-paper text-ink"><RefreshCw className={"size-4 " + (loading ? "animate-spin" : "")} /></Button>
				<Link to="/portal/payments/remittance" className={"inline-flex h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold text-white " + (loading || !invoices.some((invoice) => invoice.balance > 0 && invoice.display_status !== "Void") ? "pointer-events-none bg-ink/30" : "bg-orange hover:bg-orange-deep")} aria-disabled={loading || !invoices.some((invoice) => invoice.balance > 0 && invoice.display_status !== "Void")}><Upload className="size-4" /> Pay an invoice</Link>
			</>} />
			{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" disabled={loading} onClick={() => void load()}>{loading ? "Retrying…" : "Retry"}</Button></div>}
			{cardResult && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal/30 bg-teal/5 p-4 text-sm text-teal-deep"><span>{verifyingCard ? "Verifying card payment…" : cardResult}</span>{cardReturn && <Button variant="outline" size="sm" disabled={verifyingCard} onClick={() => void runCardVerification(cardReturn.txRef, cardReturn.transactionId)}>Retry verification</Button>}</div>}
			{isRemittancePage ? <section className="mx-auto w-full max-w-3xl rounded-xl bg-paper p-5 ring-1 ring-line sm:p-7">{loading ? <p className="py-8 text-center text-sm text-ink-soft">{isCreditRemittance ? "Loading the selected credit application and payment accounts…" : "Loading invoices and payment accounts…"}</p> : isCreditRemittance ? creditApplication ? remittanceForm : <div className="py-10 text-center"><Wallet className="mx-auto size-8 text-ink-soft" /><h2 className="mt-3 font-semibold text-ink">Credit application unavailable</h2><p className="mt-1 text-sm text-ink-soft">This credit application could not be loaded for your organisation.</p><Button variant="outline" className="mt-4" onClick={() => void load()}>Retry</Button></div> : invoices.some((invoice) => invoice.balance > 0 && invoice.display_status !== "Void") ? remittanceForm : <div className="py-10 text-center"><Wallet className="mx-auto size-8 text-ink-soft" /><h2 className="mt-3 font-semibold text-ink">No open invoices</h2><p className="mt-1 text-sm text-ink-soft">When terminal or overstay charges are invoiced, you can pay them here.</p><Link to="/portal/invoices" className="mt-4 inline-flex text-sm font-semibold text-orange-deep">View invoices</Link></div>}</section> : <>
				<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Reconciled receipts" value={loading ? "…" : money(settled.reduce((sum, payment) => sum + payment.amount, 0))} detail={settled.length + " receipts applied"} tone="success" icon={CheckCircle2} /><Metric label="Awaiting review" value={loading ? "…" : money(pending.reduce((sum, payment) => sum + payment.amount, 0))} detail={pending.length + " pending or unallocated"} tone="warning" icon={Wallet} /><Metric label="Receipt count" value={loading ? "…" : String(payments.length)} detail="Saved payment records" icon={Wallet} /><Metric label="Open invoices" value={loading ? "…" : String(invoices.filter((invoice) => invoice.balance > 0).length)} detail="Available for payment" tone="info" icon={CreditCard} /></div>
				<section className="rounded-xl bg-paper ring-1 ring-line"><div className="flex flex-wrap items-center gap-2 border-b border-line p-4"><div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search receipt, invoice, or reference..." className="h-10 border-line bg-sand pl-9 text-sm" /></div><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-md border border-line bg-paper px-3 text-xs text-ink"><option value="ALL">All statuses</option>{["PENDING", "UNALLOCATED", "RECONCILED", "FAILED"].map((status) => <option key={status} value={status}>{statusName(status)}</option>)}</select></div>
					<div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"><th className="px-4 py-3 font-medium">Receipt</th><th className="px-4 py-3 font-medium">Invoice / credit application</th><th className="px-4 py-3 font-medium">Method / reference</th><th className="px-4 py-3 font-medium">Amount</th><th className="px-4 py-3 font-medium">Received</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3" /></tr></thead><tbody className="divide-y divide-line">{filtered.map((payment) => <tr key={payment.id} className="hover:bg-sand/50"><td className="px-4 py-3"><p className="font-mono text-xs font-semibold text-orange-deep">{payment.receipt_number}</p><p className="mt-1 font-mono text-[10px] text-ink-soft">{payment.payment_reference}</p></td><td className="px-4 py-3 font-mono text-xs text-ink">{payment.credit_application_id ? `${payment.credit_tier_name || "Credit application"} · ${payment.credit_application_id}` : payment.invoice_number || "Unallocated"}</td><td className="px-4 py-3 text-xs text-ink-soft">{methodName(payment.method)}<br /><span className="font-mono">{payment.bank_reference || "—"}</span></td><td className="px-4 py-3 font-mono text-xs font-semibold text-ink">{money(payment.amount, payment.currency)}</td><td className="px-4 py-3 text-xs text-ink-soft">{date(payment.received_at)}</td><td className="px-4 py-3"><StatusBadge label={statusName(payment.status)} tone={statusTone(statusName(payment.status))} /></td><td className="px-4 py-3 text-right"><Button variant="ghost" size="sm" onClick={() => setSelectedReceipt(payment)} aria-label={"View receipt " + payment.receipt_number}><Eye className="size-4" /></Button></td></tr>)}</tbody></table></div>
					{loading && <p className="p-10 text-center text-sm text-ink-soft">Loading payment records…</p>}{!loading && !error && !filtered.length && <p className="p-10 text-center text-sm text-ink-soft">No payments match your filters.</p>}<div className="border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft">Showing {filtered.length} of {payments.length} receipt records</div>
				</section>
			</>}
			{!isRemittancePage && selectedReceipt && <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(event) => event.target === event.currentTarget && setSelectedReceipt(null)}><div role="dialog" aria-modal="true" aria-labelledby="receipt-title" className="w-full max-w-md rounded-xl bg-paper p-6 shadow-2xl ring-1 ring-line"><div className="flex items-start justify-between"><div><p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">Receipt details</p><h3 id="receipt-title" className="mt-1 font-display text-xl font-bold text-ink">{selectedReceipt.receipt_number}</h3></div><Button variant="ghost" size="sm" onClick={() => setSelectedReceipt(null)}>Close</Button></div><div className="mt-5 space-y-3 text-sm"><Detail label="Payment reference" value={selectedReceipt.payment_reference} /><Detail label={selectedReceipt.credit_application_id ? "Credit application" : "Invoice"} value={selectedReceipt.credit_application_id ? `${selectedReceipt.credit_tier_name || "Approved credit"} · ${selectedReceipt.credit_application_id}` : selectedReceipt.invoice_number || "Unallocated"} /><Detail label="Amount" value={money(selectedReceipt.amount, selectedReceipt.currency)} /><Detail label="Method" value={methodName(selectedReceipt.method)} /><Detail label="Bank reference" value={selectedReceipt.bank_reference || "—"} /><Detail label="Received" value={date(selectedReceipt.received_at)} /><Detail label="Status" value={statusName(selectedReceipt.status)} />{selectedReceipt.proof_available && <Detail label="Payment proof" value="Submitted for finance review" />}</div></div></div>}
		</AppShell>
	);
}

function Detail({ label, value }: { label: string; value: string }) {
	return <div className="flex justify-between gap-4 border-b border-line pb-2"><span className="text-ink-soft">{label}</span><span className="text-right font-medium text-ink">{value}</span></div>;
}
