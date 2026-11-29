// app/admin/customers/[id]/page.tsx
"use client";

import HeaderBox from "@/components/HeaderBox";
import Modal from "@/components/Modal";
import {
	IconAlertCircle,
	IconArrowLeft,
	IconCheck,
	IconEye,
	IconEyeOff,
	IconLoader2,
	IconRefresh,
	IconX,
} from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";

const CUSTOMERS_ROUTE = "/customers";

interface Customer {
	_id: string;
	firstName: string;
	lastName: string;
	otherName?: string;
	phone?: string;
	email?: string;
	isEmailVerified?: boolean;
	savingsBalance?: number;
	totalInvestment?: number;
	totalLoans?: number;
	totalAuctions?: number;
	createdAt?: string;
	updatedAt?: string;
	bvn?: string;
	dob?: string;
	gender?: string;
	kycCompleted?: boolean;
	membershipApplicationDate?: string;
	membershipApprovalDate?: string;
	membershipLevel?: string;
	membershipStatus?: string;
	profession?: string;
	source_of_income?: string;
	address?: string;
	// The customer list uses account_number and bank_name
	account_number?: string;
	accountNumber?: string;
	bank_name?: string;
	bank?: string;
}

interface MoneyRecord {
	_id: string;
	amount?: number;
	status: string;
	createdAt: string;
	updatedAt?: string;
	notes?: string;
}

interface Saving extends MoneyRecord {
	reason?: string;
	targetAmount?: number;
	verifiedAt?: string;
	rejectedAt?: string;
	rejectionReason?: string;
}

interface Withdrawal extends MoneyRecord {
	accountName?: string;
	bankName?: string;
	accountNumber?: string;
}

type RecordKind = "saving" | "withdrawal";
type Decision = "approve" | "reject";

type Dialog =
	| { mode: "decide"; decision: Decision; kind: "saving"; record: Saving }
	| {
			mode: "decide";
			decision: Decision;
			kind: "withdrawal";
			record: Withdrawal;
	  }
	| { mode: "view"; kind: "saving"; record: Saving }
	| { mode: "view"; kind: "withdrawal"; record: Withdrawal };

/* ---------- Formatting ---------- */

const currencyFormatter = new Intl.NumberFormat("en-NG", {
	style: "currency",
	currency: "NGN",
});

const formatCurrency = (amount?: number | null) =>
	amount === undefined || amount === null
		? "—"
		: currencyFormatter.format(amount);

// Missing or invalid dates show a dash, not 1 January 1970
const formatDate = (
	value?: string,
	options: Intl.DateTimeFormatOptions = {},
) => {
	if (!value) return "—";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "—";
	return date.toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
		...options,
	});
};

const formatDateTime = (value?: string) =>
	formatDate(value, { hour: "2-digit", minute: "2-digit" });

const getAmount = (record: Saving | Withdrawal) =>
	record.amount || (record as Saving).targetAmount || 0;

/* ---------- Data loading ---------- */

const selectCustomer = (body: { data: Customer }): Customer => {
	if (!body?.data) throw new Error("Customer missing from response");
	return body.data;
};

const selectSavings = (body: {
	status?: string;
	data?: { savings?: Saving[] };
}): Saving[] => {
	if (body?.status !== "success") throw new Error("Invalid savings response");
	return body.data?.savings ?? [];
};

const selectWithdrawals = (body: {
	withdrawals?: Withdrawal[];
}): Withdrawal[] => {
	if (!Array.isArray(body?.withdrawals)) {
		throw new Error("Invalid withdrawals response");
	}
	return body.withdrawals;
};

// `select` must be defined outside the component so it stays the same
function useResource<T, Body>(
	url: string | null,
	token: string | undefined,
	select: (body: Body) => T,
) {
	const [result, setResult] = useState<{ url: string; data: T } | null>(null);
	const [error, setError] = useState<{ url: string; status?: number } | null>(
		null,
	);
	const [isLoading, setIsLoading] = useState(true);
	const [version, setVersion] = useState(0);

	useEffect(() => {
		// Wait until the session has provided a token
		if (!url || !token) return;

		const controller = new AbortController();

		const load = async () => {
			setIsLoading(true);
			setError(null);
			let status: number | undefined;

			try {
				const response = await fetch(url, {
					headers: { Authorization: `Bearer ${token}` },
					cache: "no-store",
					signal: controller.signal,
				});
				status = response.status;
				if (!response.ok) throw new Error(`Request failed (${status})`);

				setResult({ url, data: select((await response.json()) as Body) });
			} catch (err) {
				if (controller.signal.aborted) return;
				console.error("Error loading data:", (err as Error).message);
				setError({ url, status });
			}
			setIsLoading(false);
		};

		load();

		return () => controller.abort();
	}, [url, token, select, version]);

	return {
		// Never show one customer's data on another customer's page
		data: result && result.url === url ? result.data : null,
		error: error && error.url === url ? error : null,
		isLoading,
		reload: () => setVersion((v) => v + 1),
	};
}

/* ---------- Small components ---------- */

const cardClass = "rounded-2xl border border-slate-200 bg-white";
const buttonClass =
	"inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton = `${buttonClass} border border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50`;

const STATUS_STYLES: Record<string, string> = {
	approved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	verified: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
	rejected: "bg-red-50 text-red-700 ring-red-600/20",
	suspended: "bg-red-50 text-red-700 ring-red-600/20",
};

function StatusBadge({ status = "none" }: { status?: string }) {
	return (
		<span
			className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${
				STATUS_STYLES[status] || "bg-slate-100 text-slate-600 ring-slate-500/20"
			}`}>
			<span
				aria-hidden="true"
				className="h-1.5 w-1.5 rounded-full bg-current"
			/>
			{status}
		</span>
	);
}

// Hides all but the last four characters until the admin chooses to see them
function SensitiveValue({ value, label }: { value?: string; label: string }) {
	const [isVisible, setIsVisible] = useState(false);
	if (!value) return <>—</>;

	const masked = `••••••${String(value).slice(-4)}`;

	return (
		<span className="inline-flex items-center gap-2 tabular-nums">
			{isVisible ? value : masked}
			<button
				type="button"
				onClick={() => setIsVisible((prev) => !prev)}
				aria-label={`${isVisible ? "Hide" : "Show"} ${label}`}
				className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
				{isVisible ? <IconEyeOff size={16} /> : <IconEye size={16} />}
			</button>
		</span>
	);
}

function DetailList({ items }: { items: [string, ReactNode][] }) {
	return (
		<dl className="divide-y divide-slate-100">
			{items.map(([label, value]) => (
				<div key={label} className="flex justify-between gap-4 py-3 text-sm">
					<dt className="shrink-0 text-slate-500">{label}</dt>
					<dd className="min-w-0 break-words text-right font-medium text-slate-900">
						{value || "—"}
					</dd>
				</div>
			))}
		</dl>
	);
}

function InfoCard({
	title,
	items,
}: {
	title: string;
	items: [string, ReactNode][];
}) {
	return (
		<section className={`${cardClass} p-5`}>
			<h2 className="mb-1 text-base font-semibold text-slate-900">{title}</h2>
			<DetailList items={items} />
		</section>
	);
}

function ErrorBanner({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<div
			role="alert"
			className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
			<IconAlertCircle size={18} aria-hidden="true" />
			<p className="flex-1">{message}</p>
			<button type="button" onClick={onRetry} className={secondaryButton}>
				Try again
			</button>
		</div>
	);
}

function RecordsTable<T extends MoneyRecord>({
	records,
	detailHeading,
	renderDetail,
	canAct,
	onDecide,
	onView,
	approveLabel,
}: {
	records: T[];
	detailHeading: string;
	renderDetail: (record: T) => ReactNode;
	canAct: boolean;
	onDecide: (decision: Decision, record: T) => void;
	onView: (record: T) => void;
	approveLabel: string;
}) {
	return (
		<div className="overflow-x-auto rounded-xl border border-slate-200">
			<table className="w-full text-sm">
				<thead className="bg-slate-50 text-xs text-slate-500">
					<tr>
						{["Amount", detailHeading, "Date", "Status", "Actions"].map(
							(heading) => (
								<th
									key={heading}
									scope="col"
									className={`whitespace-nowrap px-4 py-3 font-medium ${
										heading === "Actions" ? "text-right" : "text-left"
									}`}>
									{heading}
								</th>
							),
						)}
					</tr>
				</thead>
				<tbody className="divide-y divide-slate-100">
					{records.map((record) => {
						const usesTarget =
							!record.amount && Boolean((record as Saving).targetAmount);

						return (
							<tr key={record._id} className="hover:bg-slate-50">
								<td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-slate-900">
									{formatCurrency(getAmount(record))}
									{usesTarget && (
										<span className="block text-xs font-normal text-slate-500">
											Target amount
										</span>
									)}
								</td>
								<td className="min-w-[160px] px-4 py-3 text-slate-700">
									{renderDetail(record)}
								</td>
								<td className="whitespace-nowrap px-4 py-3 text-slate-600">
									{formatDateTime(record.createdAt)}
								</td>
								<td className="px-4 py-3">
									<StatusBadge status={record.status} />
								</td>
								<td className="px-4 py-3">
									<div className="flex justify-end gap-2">
										{record.status === "pending" ? (
											<>
												<button
													type="button"
													disabled={!canAct}
													onClick={() => onDecide("approve", record)}
													className={`${buttonClass} bg-emerald-700 text-white enabled:hover:bg-emerald-800`}>
													<IconCheck size={16} aria-hidden="true" />
													{approveLabel}
												</button>
												<button
													type="button"
													disabled={!canAct}
													onClick={() => onDecide("reject", record)}
													className={`${buttonClass} border border-red-200 bg-white text-red-700 enabled:hover:bg-red-50`}>
													<IconX size={16} aria-hidden="true" />
													Reject
												</button>
											</>
										) : (
											<button
												type="button"
												onClick={() => onView(record)}
												className={secondaryButton}>
												<IconEye size={16} aria-hidden="true" />
												View
											</button>
										)}
									</div>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}

/* ---------- Page ---------- */

export default function CustomerDetailsPage() {
	const params = useParams();
	const id = params?.id as string | undefined;
	const { data: session, status } = useSession();
	const accessToken = (session as { accessToken?: string } | null)?.accessToken;
	const userParam = id ? encodeURIComponent(id) : "";

	const customerRes = useResource(
		id ? `/api/admin/customers/${userParam}` : null,
		accessToken,
		selectCustomer,
	);
	const savingsRes = useResource(
		id ? `/api/admin/savings?userId=${userParam}&status=all` : null,
		accessToken,
		selectSavings,
	);
	const withdrawalsRes = useResource(
		id ? `/api/admin/withdrawals?userId=${userParam}&status=all` : null,
		accessToken,
		selectWithdrawals,
	);

	const [activeTab, setActiveTab] = useState<RecordKind>("saving");
	const [dialog, setDialog] = useState<Dialog | null>(null);
	const [reason, setReason] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	// Blocks a second request even before the button has re-rendered as disabled
	const submitLock = useRef(false);

	const isRefreshing =
		customerRes.isLoading || savingsRes.isLoading || withdrawalsRes.isLoading;

	const refreshAll = () => {
		customerRes.reload();
		savingsRes.reload();
		withdrawalsRes.reload();
	};

	const openDialog = (next: Dialog) => {
		setReason("");
		setDialog(next);
	};

	const closeDialog = () => {
		if (!isSubmitting) setDialog(null);
	};

	const handleDecision = async (event: FormEvent) => {
		event.preventDefault();
		if (dialog?.mode !== "decide" || submitLock.current) return;

		const { kind, decision, record } = dialog;
		const isSaving = kind === "saving";

		if (decision === "reject" && !reason.trim()) {
			toast.error("Enter a reason for rejecting this request.");
			return;
		}

		submitLock.current = true;
		setIsSubmitting(true);

		const unknownOutcome =
			"We couldn't confirm the result. Check the request's status before trying again.";

		try {
			const response = await fetch(
				isSaving ? "/api/admin/savings" : "/api/admin/withdrawals",
				{
					method: "PATCH",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${accessToken}`,
					},
					body: JSON.stringify({
						[isSaving ? "savingId" : "withdrawalId"]: record._id,
						action:
							decision === "reject"
								? "reject"
								: isSaving
									? "verify"
									: "approve",
						...(decision === "reject" && { notes: reason.trim() }),
					}),
				},
			);

			const body = await response.json().catch(() => null);

			if (response.ok && body?.status === "success") {
				const noun = isSaving ? "Savings request" : "Withdrawal";
				const done =
					decision === "reject"
						? "rejected"
						: isSaving
							? "verified"
							: "approved";
				toast.success(`${noun} ${done}.`);
			} else if (response.status >= 500 || !body) {
				toast.error(unknownOutcome);
			} else {
				toast.error(body.error || "The request couldn't be completed.");
			}
		} catch (err) {
			console.error("Error updating request:", (err as Error).message);
			toast.error(unknownOutcome);
		} finally {
			// Whatever happened, close and reload so the latest status is shown
			submitLock.current = false;
			setIsSubmitting(false);
			setDialog(null);
			refreshAll();
		}
	};

	const customer = customerRes.data;

	if (!customer) {
		let content: ReactNode;

		if (
			status === "unauthenticated" ||
			(status === "authenticated" && !accessToken)
		) {
			content = (
				<p className="text-sm text-slate-600">
					Sign in again to view this customer.
				</p>
			);
		} else if (customerRes.error?.status === 404) {
			content = <p className="text-sm text-slate-600">Customer not found.</p>;
		} else if (customerRes.error) {
			content = (
				<ErrorBanner
					message="Couldn't load this customer."
					onRetry={customerRes.reload}
				/>
			);
		} else {
			content = (
				<div role="status" className="flex h-64 items-center justify-center">
					<IconLoader2 className="animate-spin text-[#126aa1]" />
					<span className="sr-only">Loading customer</span>
				</div>
			);
		}

		return (
			<>
				<HeaderBox title="Customer details" />
				<div className="p-4 font-inter sm:p-6">{content}</div>
			</>
		);
	}

	const fullName =
		[customer.firstName, customer.otherName, customer.lastName]
			.filter(Boolean)
			.join(" ") || "Unnamed customer";

	const activeRes = activeTab === "saving" ? savingsRes : withdrawalsRes;
	// No decisions on data that is loading or may be out of date
	const canAct =
		!activeRes.isLoading &&
		!activeRes.error &&
		!customerRes.isLoading &&
		!customerRes.error;

	const countPending = (records: MoneyRecord[] | null) =>
		records?.filter((record) => record.status === "pending").length ?? 0;

	const tabs = [
		{
			key: "saving",
			label: "Savings requests",
			pending: countPending(savingsRes.data),
		},
		{
			key: "withdrawal",
			label: "Withdrawal requests",
			pending: countPending(withdrawalsRes.data),
		},
	] as const;

	const getDialogTitle = (current: Dialog) => {
		const noun = current.kind === "saving" ? "savings request" : "withdrawal";
		if (current.mode === "view") {
			return current.kind === "saving"
				? "Savings details"
				: "Withdrawal details";
		}
		if (current.decision === "reject") return `Reject ${noun}`;
		return `${current.kind === "saving" ? "Verify" : "Approve"} ${noun}`;
	};

	const getDialogItems = (current: Dialog) => {
		const items: [string, ReactNode][] = [
			["Customer", fullName],
			["Amount", formatCurrency(getAmount(current.record))],
			["Requested", formatDateTime(current.record.createdAt)],
		];

		if (current.kind === "saving") {
			const record = current.record;
			if (!record.amount && record.targetAmount) {
				items.splice(1, 1, [
					"Target amount",
					formatCurrency(record.targetAmount),
				]);
			}
			items.push(["Reason", record.reason]);
			if (record.verifiedAt) {
				items.push(["Verified", formatDateTime(record.verifiedAt)]);
			}
			if (record.rejectedAt) {
				items.push(["Rejected", formatDateTime(record.rejectedAt)]);
			}
			if (record.rejectionReason) {
				items.push(["Rejection reason", record.rejectionReason]);
			}
		} else {
			// Shown in full so the admin can check where the money is going
			items.push(
				["Account name", current.record.accountName],
				["Bank", current.record.bankName],
				["Account number", current.record.accountNumber],
			);
		}

		if (current.mode === "view") items.push(["Status", current.record.status]);
		if (current.record.notes) items.push(["Notes", current.record.notes]);

		return items;
	};

	return (
		<>
			<HeaderBox title="Customer details" />
			<div className="space-y-5 p-4 font-inter sm:p-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<Link
						href={CUSTOMERS_ROUTE}
						className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
						<IconArrowLeft size={16} aria-hidden="true" />
						All customers
					</Link>
					<button
						type="button"
						onClick={refreshAll}
						disabled={isRefreshing}
						className={secondaryButton}>
						<IconRefresh
							size={16}
							aria-hidden="true"
							className={isRefreshing ? "animate-spin" : ""}
						/>
						Refresh
					</button>
				</div>

				{customerRes.error && (
					<ErrorBanner
						message="Couldn't refresh this customer. These details may be out of date."
						onRetry={refreshAll}
					/>
				)}

				{/* Profile and balances */}
				<section className={`${cardClass} overflow-hidden`}>
					<div className="flex flex-wrap items-center gap-4 p-5">
						<span
							aria-hidden="true"
							className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-1 text-lg font-semibold uppercase text-white">
							{`${customer.firstName?.[0] ?? ""}${customer.lastName?.[0] ?? ""}` ||
								"?"}
						</span>
						<div className="min-w-0 flex-1">
							<h2 className="text-xl font-semibold capitalize tracking-tight text-slate-900">
								{fullName}
							</h2>
							<p className="break-words text-sm text-slate-500">
								{[customer.email, customer.phone].filter(Boolean).join(", ")}
							</p>
						</div>
						<StatusBadge status={customer.membershipStatus} />
					</div>

					<dl className="grid grid-cols-1 gap-px border-t border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-4">
						{[
							["Savings balance", formatCurrency(customer.savingsBalance)],
							["Total investments", formatCurrency(customer.totalInvestment)],
							["Total loans", formatCurrency(customer.totalLoans)],
							["Total auctions", customer.totalAuctions ?? "—"],
						].map(([label, value]) => (
							<div key={label} className="bg-white p-5">
								<dt className="text-sm text-slate-500">{label}</dt>
								<dd className="mt-1 break-words text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
									{value}
								</dd>
							</div>
						))}
					</dl>
				</section>

				{/* Requests come first: they're what needs action */}
				<section className={`${cardClass} p-5`}>
					<h2 className="text-base font-semibold text-slate-900">Requests</h2>

					<div className="mt-3 flex gap-1 overflow-x-auto border-b border-slate-200">
						{tabs.map(({ key, label, pending }) => (
							<button
								key={key}
								type="button"
								aria-pressed={activeTab === key}
								onClick={() => setActiveTab(key)}
								className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${
									activeTab === key
										? "border-[#126aa1] text-[#126aa1]"
										: "border-transparent text-slate-500 hover:text-slate-800"
								}`}>
								{label}
								{pending > 0 && (
									<span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
										{pending} pending
									</span>
								)}
							</button>
						))}
					</div>

					<div className="mt-4 space-y-3">
						{activeRes.error && (
							<ErrorBanner
								message={
									activeRes.data
										? "Couldn't refresh requests. This list may be out of date."
										: "Couldn't load requests."
								}
								onRetry={activeRes.reload}
							/>
						)}

						{!activeRes.data ? (
							!activeRes.error && (
								<div role="status" className="flex justify-center py-8">
									<IconLoader2 className="animate-spin text-[#126aa1]" />
									<span className="sr-only">Loading requests</span>
								</div>
							)
						) : activeRes.data.length === 0 ? (
							<p className="py-8 text-center text-sm text-slate-500">
								{activeTab === "saving"
									? "No savings requests yet."
									: "No withdrawal requests yet."}
							</p>
						) : activeTab === "saving" ? (
							<RecordsTable
								records={savingsRes.data ?? []}
								detailHeading="Reason"
								renderDetail={(saving) => saving.reason || "—"}
								approveLabel="Verify"
								canAct={canAct}
								onDecide={(decision, record) =>
									openDialog({
										mode: "decide",
										decision,
										kind: "saving",
										record,
									})
								}
								onView={(record) =>
									openDialog({ mode: "view", kind: "saving", record })
								}
							/>
						) : (
							<RecordsTable
								records={withdrawalsRes.data ?? []}
								detailHeading="Bank details"
								renderDetail={(withdrawal) => (
									<>
										<span className="block font-medium text-slate-900">
											{withdrawal.accountName || "—"}
										</span>
										<span className="block text-slate-500">
											{[withdrawal.bankName, withdrawal.accountNumber]
												.filter(Boolean)
												.join(", ")}
										</span>
									</>
								)}
								approveLabel="Approve"
								canAct={canAct}
								onDecide={(decision, record) =>
									openDialog({
										mode: "decide",
										decision,
										kind: "withdrawal",
										record,
									})
								}
								onView={(record) =>
									openDialog({ mode: "view", kind: "withdrawal", record })
								}
							/>
						)}
					</div>
				</section>

				<div className="grid gap-5 lg:grid-cols-2">
					<InfoCard
						title="Personal information"
						items={[
							["Gender", customer.gender],
							// Birth dates are read as UTC so the day doesn't shift by time zone
							["Date of birth", formatDate(customer.dob, { timeZone: "UTC" })],
							["Address", customer.address],
							[
								"BVN",
								<SensitiveValue
									key={`bvn-${id}`}
									value={customer.bvn}
									label="BVN"
								/>,
							],
							["Profession", customer.profession],
							["Source of income", customer.source_of_income],
						]}
					/>
					<InfoCard
						title="Membership"
						items={[
							["Level", customer.membershipLevel],
							[
								"Application date",
								formatDate(customer.membershipApplicationDate),
							],
							["Approval date", formatDate(customer.membershipApprovalDate)],
							["KYC completed", customer.kycCompleted ? "Yes" : "No"],
						]}
					/>
					<InfoCard
						title="Bank details"
						items={[
							["Bank", customer.bank_name || customer.bank],
							[
								"Account number",
								<SensitiveValue
									key={`account-${id}`}
									value={customer.account_number || customer.accountNumber}
									label="account number"
								/>,
							],
						]}
					/>
					<InfoCard
						title="Account activity"
						items={[
							["Email verified", customer.isEmailVerified ? "Yes" : "No"],
							["Created", formatDateTime(customer.createdAt)],
							["Last updated", formatDateTime(customer.updatedAt)],
						]}
					/>
				</div>
			</div>

			{dialog && (
				<Modal isOpen onClose={closeDialog} title={getDialogTitle(dialog)}>
					<form
						onSubmit={handleDecision}
						className="max-h-[75vh] w-full overflow-y-auto px-1 pt-2 font-inter md:w-[460px]">
						<DetailList items={getDialogItems(dialog)} />

						{dialog.mode === "decide" && dialog.decision === "approve" && (
							<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
								{dialog.kind === "saving"
									? "Verifying adds this saving to the customer's account."
									: "Approving deducts this amount from the customer's account."}
							</p>
						)}

						{dialog.mode === "decide" && dialog.decision === "reject" && (
							<label className="mt-3 block text-sm font-medium text-slate-700">
								Reason for rejection
								<textarea
									required
									rows={3}
									value={reason}
									onChange={(e) => setReason(e.target.value)}
									className="mt-1.5 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal text-slate-900 outline-none focus:border-[#126aa1] focus:ring-4 focus:ring-[#126aa1]/10"
								/>
							</label>
						)}

						<div className="mt-5 flex justify-end gap-3 border-t border-slate-200 pt-4">
							<button
								type="button"
								onClick={closeDialog}
								disabled={isSubmitting}
								className={secondaryButton}>
								{dialog.mode === "view" ? "Close" : "Cancel"}
							</button>
							{dialog.mode === "decide" && (
								<button
									type="submit"
									disabled={isSubmitting}
									className={`${buttonClass} text-white ${
										dialog.decision === "reject"
											? "bg-red-600 enabled:hover:bg-red-700"
											: "bg-emerald-700 enabled:hover:bg-emerald-800"
									}`}>
									{isSubmitting && (
										<IconLoader2 size={16} className="animate-spin" />
									)}
									{isSubmitting ? "Please wait..." : getDialogTitle(dialog)}
								</button>
							)}
						</div>
					</form>
				</Modal>
			)}
		</>
	);
}
