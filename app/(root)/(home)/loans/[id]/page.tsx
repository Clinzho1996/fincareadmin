// app/admin/loans/[id]/page.tsx
"use client";

import HeaderBox from "@/components/HeaderBox";
import Modal from "@/components/Modal";
import {
	IconAlertCircle,
	IconArrowLeft,
	IconCheck,
	IconCreditCard,
	IconLoader2,
	IconRefresh,
	IconUsers,
	IconX,
} from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
	FormEvent,
	ReactNode,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { toast } from "react-toastify";

const LOANS_ROUTE = "/admin/loans";

/* ---------- Types ---------- */

interface Loan {
	_id: string;
	borrowerDetails?: {
		fullName?: string;
		email?: string;
		phone?: string;
		gender?: string;
	};
	loanAmount: number;
	duration?: number | string;
	durationUnit?: "days" | "months";
	purpose?: string;
	status: string;
	createdAt: string;
	updatedAt: string;
	loanDetails?: Record<string, unknown>;
	guarantorDetails?: Array<{
		fullName?: string;
		email?: string;
		phone?: string;
		profession?: string;
		relationship?: string;
		coverage?: number;
		coverageAmount?: number;
		savingsBalance?: number;
		investmentsBalance?: number;
		totalAssets?: number;
		status?: string;
	}>;
	payments?: Array<{
		type?: string;
		date?: string;
		description?: string;
		amount?: number;
	}>;
}

interface Repayment {
	_id: string;
	amount: number;
	status: string;
	submittedAt: string;
	proofImage?: string;
}

interface LoanSettings {
	interestRate: number;
	processingFeeRate: number;
}

type Decision = "approve" | "reject";
type Dialog = { decision: Decision; record: Repayment };
type RepaymentTab = "pending" | "all";
type ProofModal = { url: string; amount: number; submittedAt: string };

/* ---------- Formatting ---------- */

const currencyFormatter = new Intl.NumberFormat("en-NG", {
	style: "currency",
	currency: "NGN",
});

const safeNumber = (value: unknown, fallback = 0): number => {
	const n = typeof value === "string" ? Number(value) : value;
	return typeof n === "number" && Number.isFinite(n) ? n : fallback;
};

const normalizeDuration = (raw: unknown, fallback = 12): number => {
	if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
	const parsed = parseInt(String(raw ?? "").replace(/[^\d]/g, ""), 10);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const formatCurrency = (amount?: number | null) =>
	amount === undefined || amount === null || !Number.isFinite(Number(amount))
		? "—"
		: currencyFormatter.format(Number(amount));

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

const calculateLoanAge = (createdAt?: string) => {
	if (!createdAt) return 0;
	const created = new Date(createdAt);
	const now = new Date();
	return (
		(now.getFullYear() - created.getFullYear()) * 12 +
		(now.getMonth() - created.getMonth())
	);
};

/* ---------- Data selectors ---------- */

const selectLoan = (body: { data: Loan }): Loan => {
	if (!body?.data) throw new Error("Loan missing from response");
	return body.data;
};

const selectRepayments = (body: {
	status?: string;
	repayments?: Repayment[];
}): Repayment[] => {
	if (body?.status !== "success")
		throw new Error("Invalid repayments response");
	return body.repayments ?? [];
};

/* ---------- Resource hook ---------- */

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
		data: result && result.url === url ? result.data : null,
		error: error && error.url === url ? error : null,
		isLoading,
		reload: () => setVersion((v) => v + 1),
	};
}

/* ---------- UI atoms ---------- */

const cardClass = "rounded-2xl border border-slate-200 bg-white";

const buttonClass =
	"inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton = `${buttonClass} border border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50`;

const STATUS_STYLES: Record<string, string> = {
	approved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
	pending_review: "bg-amber-50 text-amber-800 ring-amber-600/20",
	payment_pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
	rejected: "bg-red-50 text-red-700 ring-red-600/20",
	active: "bg-sky-50 text-sky-700 ring-sky-600/20",
	completed: "bg-violet-50 text-violet-700 ring-violet-600/20",
	liquidated: "bg-slate-100 text-slate-600 ring-slate-500/20",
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
			{status.replace(/_/g, " ")}
		</span>
	);
}

function FeeBadge({ paid }: { paid?: boolean }) {
	return paid ? (
		<span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
			<span
				aria-hidden="true"
				className="h-1.5 w-1.5 rounded-full bg-current"
			/>
			Paid
		</span>
	) : (
		<span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20">
			<span
				aria-hidden="true"
				className="h-1.5 w-1.5 rounded-full bg-current"
			/>
			Unpaid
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
						{value ?? "—"}
					</dd>
				</div>
			))}
		</dl>
	);
}

function InfoCard({
	title,
	items,
	icon,
}: {
	title: string;
	items: [string, ReactNode][];
	icon?: ReactNode;
}) {
	return (
		<section className={`${cardClass} p-5`}>
			<h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-slate-900">
				{icon}
				{title}
			</h2>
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

/* ---------- Page ---------- */

export default function LoanDetailsPage() {
	const params = useParams();
	const id = params?.id as string | undefined;
	const { data: session, status } = useSession();
	const accessToken = (session as { accessToken?: string } | null)?.accessToken;
	const loanParam = id ? encodeURIComponent(id) : "";

	const [repaymentTab, setRepaymentTab] = useState<RepaymentTab>("all");

	const loanRes = useResource(
		id ? `/api/admin/loans/${loanParam}` : null,
		accessToken,
		selectLoan,
	);
	const repaymentsRes = useResource(
		id
			? `/api/admin/loans/repayments?loanId=${loanParam}&status=${repaymentTab}`
			: null,
		accessToken,
		selectRepayments,
	);

	const [settings, setSettings] = useState<LoanSettings | null>(null);
	const [dialog, setDialog] = useState<Dialog | null>(null);
	const [proofModal, setProofModal] = useState<ProofModal | null>(null);
	const [reason, setReason] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const submitLock = useRef(false);

	useEffect(() => {
		if (!accessToken) return;
		fetch("/api/admin/settings", {
			headers: { Authorization: `Bearer ${accessToken}` },
			cache: "no-store",
		})
			.then((r) => (r.ok ? r.json() : null))
			.then((b) => {
				if (b?.status === "success") setSettings(b.data);
			})
			.catch((err) => console.error("Settings fetch error:", err));
	}, [accessToken]);

	const isRefreshing = loanRes.isLoading || repaymentsRes.isLoading;
	const refreshAll = () => {
		loanRes.reload();
		repaymentsRes.reload();
	};

	const closeDialog = () => {
		if (!isSubmitting) setDialog(null);
	};

	/* ---------- Derived loan figures (NaN-safe) ---------- */

	const computed = useMemo(() => {
		const loan = loanRes.data;
		if (!loan) return null;

		const details = (loan.loanDetails ?? {}) as Record<string, unknown>;
		const interestRatePct =
			typeof details.interestRate === "number" &&
			Number.isFinite(details.interestRate)
				? details.interestRate * 100
				: (settings?.interestRate ?? 10);
		const processingFeePct = settings?.processingFeeRate ?? 1;

		const duration = normalizeDuration(loan.duration);
		const principalAmount = safeNumber(
			details.principalAmount,
			safeNumber(loan.loanAmount),
		);

		const fallbackInterest =
			principalAmount * (interestRatePct / 100) * (duration / 12);
		const interestAmount = safeNumber(details.interestAmount, fallbackInterest);

		const totalLoanAmount = safeNumber(
			details.totalLoanAmount,
			principalAmount + interestAmount,
		);

		const monthlyInstallment = safeNumber(
			details.monthlyInstallment,
			duration > 0 ? totalLoanAmount / duration : 0,
		);

		const remainingBalance = safeNumber(
			details.remainingBalance,
			totalLoanAmount,
		);

		const processingFee = safeNumber(
			details.processingFee,
			principalAmount * (processingFeePct / 100),
		);

		const feePaid = details.processingFeePaid === true;
		const upfrontDeduction = safeNumber(details.upfrontInterestDeduction, 0);

		return {
			loan,
			duration,
			durationUnit: loan.durationUnit === "days" ? "days" : "months",
			interestRatePct,
			processingFeePct,
			principalAmount,
			interestAmount,
			totalLoanAmount,
			monthlyInstallment,
			remainingBalance,
			processingFee,
			feePaid,
			upfrontDeduction,
		};
	}, [loanRes.data, settings]);

	/* ---------- Actions ---------- */

	const handleRepaymentDecision = async (event: FormEvent) => {
		event.preventDefault();
		if (!dialog || submitLock.current) return;

		const { decision, record } = dialog;
		if (decision === "reject" && !reason.trim()) {
			toast.error("Enter a reason for rejecting this payment.");
			return;
		}

		submitLock.current = true;
		setIsSubmitting(true);

		try {
			// Uses the existing PATCH /api/admin/loans/repayments route
			const response = await fetch("/api/admin/loans/repayments", {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({
					repaymentId: record._id,
					status: decision === "approve" ? "approved" : "rejected",
					...(decision === "reject" && { reviewNotes: reason.trim() }),
				}),
			});

			const body = await response.json().catch(() => null);

			if (response.ok && body?.status === "success") {
				toast.success(
					decision === "approve"
						? `Payment approved${body.isFullyPaid ? " — loan fully paid!" : ""}`
						: "Payment rejected.",
				);
			} else {
				toast.error(body?.error || "The payment couldn't be processed.");
			}
		} catch (err) {
			console.error("Error processing payment:", (err as Error).message);
			toast.error("We couldn't confirm the result. Check the status.");
		} finally {
			submitLock.current = false;
			setIsSubmitting(false);
			setDialog(null);
			refreshAll();
		}
	};

	const handleLoanStatus = async (newStatus: string) => {
		if (!id || isSubmitting) return;
		setIsSubmitting(true);
		try {
			const response = await fetch("/api/admin/loans", {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({ loanId: id, status: newStatus }),
			});
			if (!response.ok) throw new Error("Failed to update loan status");
			toast.success(`Loan ${newStatus}.`);
			loanRes.reload();
		} catch (err) {
			console.error("Error updating loan status:", (err as Error).message);
			toast.error("Failed to update loan status");
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleProcessingFee = async (paid: boolean) => {
		if (!id || isSubmitting) return;
		setIsSubmitting(true);
		try {
			const response = await fetch("/api/admin/loans", {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({
					loanId: id,
					action: "update-processing-fee",
					processingFeePaid: paid,
				}),
			});
			if (!response.ok) throw new Error("Failed to update processing fee");
			toast.success(`Processing fee marked as ${paid ? "paid" : "unpaid"}`);
			loanRes.reload();
		} catch (err) {
			console.error("Error updating fee:", (err as Error).message);
			toast.error("Failed to update processing fee status");
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleLiquidation = async () => {
		if (!id || isSubmitting) return;
		setIsSubmitting(true);
		try {
			const response = await fetch("/api/admin/loans", {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({ loanId: id, action: "liquidate" }),
			});
			if (!response.ok) {
				const errorData = await response.json().catch(() => ({}));
				throw new Error(errorData.error || "Failed to process liquidation");
			}
			const result = await response.json();
			toast.success(
				`Loan liquidated. Credit: ${formatCurrency(safeNumber(result.creditAmount))}`,
			);
			loanRes.reload();
		} catch (err) {
			console.error("Error processing liquidation:", (err as Error).message);
			toast.error((err as Error).message || "Failed to process liquidation");
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleResendEmail = async () => {
		if (!id || isSubmitting) return;
		setIsSubmitting(true);
		try {
			const response = await fetch("/api/admin/loans", {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({ loanId: id, action: "resend-email" }),
			});
			if (!response.ok) throw new Error("Failed to resend email");
			toast.success("Email resent successfully");
		} catch (err) {
			console.error("Error resending email:", (err as Error).message);
			toast.error("Failed to resend email");
		} finally {
			setIsSubmitting(false);
		}
	};

	/* ---------- Loading / error ---------- */

	if (!loanRes.data || !computed) {
		let content: ReactNode;

		if (
			status === "unauthenticated" ||
			(status === "authenticated" && !accessToken)
		) {
			content = (
				<p className="text-sm text-slate-600">
					Sign in again to view this loan.
				</p>
			);
		} else if (loanRes.error?.status === 404) {
			content = <p className="text-sm text-slate-600">Loan not found.</p>;
		} else if (loanRes.error) {
			content = (
				<ErrorBanner
					message="Couldn't load this loan."
					onRetry={loanRes.reload}
				/>
			);
		} else {
			content = (
				<div role="status" className="flex h-64 items-center justify-center">
					<IconLoader2 className="animate-spin text-[#126aa1]" />
					<span className="sr-only">Loading loan</span>
				</div>
			);
		}

		return (
			<>
				<HeaderBox title="Loan details" />
				<div className="p-4 font-inter sm:p-6">{content}</div>
			</>
		);
	}

	const {
		loan,
		duration,
		durationUnit,
		interestRatePct,
		processingFeePct,
		principalAmount,
		interestAmount,
		totalLoanAmount,
		monthlyInstallment,
		remainingBalance,
		processingFee,
		feePaid,
		upfrontDeduction,
	} = computed;

	const durationDisplay =
		durationUnit === "days"
			? `${duration} days${
					duration > 30
						? ` (${Math.ceil(duration / 30)} monthly payments)`
						: " (One-time payment)"
				}`
			: `${duration} months`;

	const age = calculateLoanAge(loan.createdAt);
	const repayments = repaymentsRes.data ?? [];
	const pendingCount = repayments.filter(
		(r) => r.status === "pending_review" || r.status === "pending",
	).length;

	/* ---------- Render ---------- */

	return (
		<>
			<HeaderBox title="Loan details" />
			<div className="space-y-5 p-4 font-inter sm:p-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<Link
						href={LOANS_ROUTE}
						className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
						<IconArrowLeft size={16} aria-hidden="true" />
						All loans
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

				{loanRes.error && (
					<ErrorBanner
						message="Couldn't refresh this loan. These details may be out of date."
						onRetry={refreshAll}
					/>
				)}

				<section className={`${cardClass} overflow-hidden`}>
					<div className="flex flex-wrap items-center gap-4 p-5">
						<span
							aria-hidden="true"
							className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-1 text-lg font-semibold uppercase text-white">
							{loan.borrowerDetails?.fullName?.[0] ?? "?"}
						</span>
						<div className="min-w-0 flex-1">
							<h2 className="text-xl font-semibold capitalize tracking-tight text-slate-900">
								{loan.borrowerDetails?.fullName || "Unnamed borrower"}
							</h2>
							<p className="break-words text-sm text-slate-500">
								{[loan.borrowerDetails?.email, loan.borrowerDetails?.phone]
									.filter(Boolean)
									.join(", ")}
							</p>
						</div>
						<StatusBadge status={loan.status} />
					</div>

					<dl className="grid grid-cols-1 gap-px border-t border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-4">
						{[
							["Principal", formatCurrency(principalAmount)],
							["Total amount", formatCurrency(totalLoanAmount)],
							["Remaining balance", formatCurrency(remainingBalance)],
							[
								durationUnit === "days" && duration <= 30
									? "One-time payment"
									: "Monthly payment",
								formatCurrency(monthlyInstallment),
							],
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

				{/* Repayments */}
				<section className={`${cardClass} p-5`}>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
							<IconCreditCard size={18} />
							Repayments
							{pendingCount > 0 && (
								<span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
									{pendingCount} pending
								</span>
							)}
						</h2>

						<div className="flex gap-1 rounded-lg border border-slate-200 p-0.5">
							{(["all", "pending"] as const).map((tab) => (
								<button
									key={tab}
									type="button"
									aria-pressed={repaymentTab === tab}
									onClick={() => setRepaymentTab(tab)}
									className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
										repaymentTab === tab
											? "bg-slate-900 text-white"
											: "text-slate-600 hover:bg-slate-100"
									}`}>
									{tab}
								</button>
							))}
						</div>
					</div>

					<div className="mt-3 space-y-3">
						{repaymentsRes.error && (
							<ErrorBanner
								message={
									repayments.length
										? "Couldn't refresh repayments. This list may be out of date."
										: "Couldn't load repayments."
								}
								onRetry={repaymentsRes.reload}
							/>
						)}

						{!repaymentsRes.data ? (
							!repaymentsRes.error && (
								<div role="status" className="flex justify-center py-8">
									<IconLoader2 className="animate-spin text-[#126aa1]" />
									<span className="sr-only">Loading repayments</span>
								</div>
							)
						) : repayments.length === 0 ? (
							<p className="py-8 text-center text-sm text-slate-500">
								{repaymentTab === "pending"
									? "No pending repayments for this loan."
									: "No repayments recorded for this loan yet."}
							</p>
						) : (
							<div className="space-y-3">
								{repayments.map((repayment) => {
									const isPending =
										repayment.status === "pending_review" ||
										repayment.status === "pending";

									return (
										<div
											key={repayment._id}
											className="rounded-xl border border-slate-200 p-4">
											<div className="flex flex-wrap items-start justify-between gap-2">
												<div>
													<h4 className="text-sm font-semibold text-slate-900">
														Payment: {formatCurrency(repayment.amount)}
													</h4>
													<p className="text-xs text-slate-500">
														Submitted: {formatDateTime(repayment.submittedAt)}
													</p>
												</div>
												<StatusBadge status={repayment.status} />
											</div>

											{repayment.proofImage && (
												<button
													type="button"
													onClick={() =>
														setProofModal({
															url: repayment.proofImage!,
															amount: repayment.amount,
															submittedAt: repayment.submittedAt,
														})
													}
													className={`${secondaryButton} mt-3`}>
													View proof of payment
												</button>
											)}

											{isPending && (
												<div className="mt-3 flex flex-wrap gap-2">
													<button
														type="button"
														disabled={isSubmitting}
														onClick={() =>
															setDialog({
																decision: "approve",
																record: repayment,
															})
														}
														className={`${buttonClass} bg-emerald-700 text-white enabled:hover:bg-emerald-800`}>
														<IconCheck size={16} aria-hidden="true" />
														Approve
													</button>
													<button
														type="button"
														disabled={isSubmitting}
														onClick={() =>
															setDialog({
																decision: "reject",
																record: repayment,
															})
														}
														className={`${buttonClass} border border-red-200 bg-white text-red-700 enabled:hover:bg-red-50`}>
														<IconX size={16} aria-hidden="true" />
														Reject
													</button>
												</div>
											)}
										</div>
									);
								})}
							</div>
						)}
					</div>
				</section>

				{/* Actions */}
				{(loan.status === "pending" ||
					loan.status === "approved" ||
					loan.status === "payment_pending") && (
					<section className={`${cardClass} p-5`}>
						<h2 className="mb-3 text-base font-semibold text-slate-900">
							Actions
						</h2>
						<div className="flex flex-wrap gap-2">
							{loan.status === "pending" && (
								<>
									<button
										type="button"
										disabled={isSubmitting}
										onClick={() => handleLoanStatus("approved")}
										className={`${buttonClass} bg-emerald-700 text-white enabled:hover:bg-emerald-800`}>
										<IconCheck size={16} aria-hidden="true" />
										Approve loan
									</button>
									<button
										type="button"
										disabled={isSubmitting}
										onClick={() => handleLoanStatus("rejected")}
										className={`${buttonClass} border border-red-200 bg-white text-red-700 enabled:hover:bg-red-50`}>
										<IconX size={16} aria-hidden="true" />
										Reject loan
									</button>
								</>
							)}
							{loan.status === "approved" && (
								<>
									<button
										type="button"
										disabled={isSubmitting}
										onClick={() => handleProcessingFee(!feePaid)}
										className={secondaryButton}>
										Mark fee as {feePaid ? "unpaid" : "paid"}
									</button>
									{age >= 6 && (
										<button
											type="button"
											disabled={isSubmitting}
											onClick={handleLiquidation}
											className={secondaryButton}>
											Process liquidation
										</button>
									)}
								</>
							)}
							<button
								type="button"
								disabled={isSubmitting}
								onClick={handleResendEmail}
								className={secondaryButton}>
								Resend email
							</button>
						</div>
					</section>
				)}

				{/* Details grid */}
				<div className="grid gap-5 lg:grid-cols-2">
					<InfoCard
						title="Applicant"
						items={[
							["Name", loan.borrowerDetails?.fullName],
							["Email", loan.borrowerDetails?.email],
							["Phone", loan.borrowerDetails?.phone],
							["Gender", loan.borrowerDetails?.gender],
						]}
					/>
					<InfoCard
						title="Loan terms"
						items={[
							["Principal", formatCurrency(principalAmount)],
							[
								`Interest (${interestRatePct.toFixed(2)}% p.a.)`,
								formatCurrency(interestAmount),
							],
							...(upfrontDeduction > 0
								? ([
										[
											"Upfront interest deducted",
											<span key="up" className="text-amber-600">
												−{formatCurrency(upfrontDeduction)}
											</span>,
										],
									] as [string, ReactNode][])
								: []),
							[
								`Processing fee (${processingFeePct.toFixed(2)}%)`,
								formatCurrency(processingFee),
							],
							["Total amount", formatCurrency(totalLoanAmount)],
							[
								durationUnit === "days" && duration <= 30
									? "One-time payment"
									: "Monthly installment",
								formatCurrency(monthlyInstallment),
							],
							["Remaining balance", formatCurrency(remainingBalance)],
							["Duration", durationDisplay],
							["Purpose", loan.purpose],
							["Fee paid", <FeeBadge key="fee" paid={feePaid} />],
						]}
					/>
					<InfoCard
						title="Timeline"
						items={[
							["Status", <StatusBadge key="s" status={loan.status} />],
							["Applied", formatDateTime(loan.createdAt)],
							["Last updated", formatDateTime(loan.updatedAt)],
							["Loan age", `${age} months`],
						]}
					/>

					{loan.guarantorDetails && loan.guarantorDetails.length > 0 && (
						<section className={`${cardClass} p-5`}>
							<h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-slate-900">
								<IconUsers size={18} />
								Guarantors ({loan.guarantorDetails.length})
							</h2>
							<div className="divide-y divide-slate-100">
								{loan.guarantorDetails.map((g, i) => (
									<div key={i} className="py-3 text-sm">
										<p className="font-medium text-slate-900">{g.fullName}</p>
										<p className="text-slate-500">{g.email}</p>
										<p className="text-slate-500">{g.phone}</p>
										<div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
											<span>
												<span className="font-medium">Profession:</span>{" "}
												{g.profession || "—"}
											</span>
											<span>
												<span className="font-medium">Relationship:</span>{" "}
												{g.relationship || "—"}
											</span>
											<span>
												<span className="font-medium">Coverage:</span>{" "}
												<span className="font-semibold text-emerald-700">
													{safeNumber(g.coverage)}%
												</span>
											</span>
											{safeNumber(g.coverageAmount) > 0 && (
												<span>
													<span className="font-medium">Coverage amount:</span>{" "}
													{formatCurrency(g.coverageAmount)}
												</span>
											)}
											<span>
												<span className="font-medium">Savings:</span>{" "}
												{formatCurrency(g.savingsBalance)}
											</span>
										</div>
										<div className="mt-1.5">
											<StatusBadge status={g.status} />
										</div>
									</div>
								))}
							</div>
						</section>
					)}

					{loan.payments && loan.payments.length > 0 && (
						<section className={`${cardClass} p-5 lg:col-span-2`}>
							<h2 className="mb-1 text-base font-semibold text-slate-900">
								Payment history
							</h2>
							<div className="divide-y divide-slate-100">
								{loan.payments.map((payment, i) => (
									<div
										key={i}
										className="flex items-start justify-between gap-4 py-3 text-sm">
										<div>
											<p className="font-medium text-slate-900">
												{payment.type}
											</p>
											<p className="text-xs text-slate-500">
												{formatDateTime(payment.date)}
											</p>
											{payment.description && (
												<p className="text-xs text-slate-400">
													{payment.description}
												</p>
											)}
										</div>
										<p className="shrink-0 font-semibold tabular-nums text-slate-900">
											{formatCurrency(payment.amount)}
										</p>
									</div>
								))}
							</div>
						</section>
					)}
				</div>
			</div>

			{/* Confirm dialog */}
			{dialog && (
				<Modal
					isOpen
					onClose={closeDialog}
					title={
						dialog.decision === "reject" ? "Reject payment" : "Approve payment"
					}>
					<form
						onSubmit={handleRepaymentDecision}
						className="max-h-[75vh] w-full overflow-y-auto px-1 pt-2 font-inter md:w-[460px]">
						<DetailList
							items={[
								["Borrower", loan.borrowerDetails?.fullName],
								["Amount", formatCurrency(dialog.record.amount)],
								["Submitted", formatDateTime(dialog.record.submittedAt)],
							]}
						/>

						{dialog.decision === "approve" ? (
							<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
								Approving marks this repayment as received and reduces the
								loan&apos;s remaining balance.
							</p>
						) : (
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
								Cancel
							</button>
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
								{isSubmitting
									? "Please wait..."
									: dialog.decision === "reject"
										? "Reject payment"
										: "Approve payment"}
							</button>
						</div>
					</form>
				</Modal>
			)}

			{/* Proof of payment modal — image loads only when opened */}
			{proofModal && (
				<Modal
					isOpen
					onClose={() => setProofModal(null)}
					title="Proof of payment">
					<div className="max-h-[75vh] w-full overflow-y-auto px-1 pt-2 font-inter md:w-[560px]">
						<DetailList
							items={[
								["Amount", formatCurrency(proofModal.amount)],
								["Submitted", formatDateTime(proofModal.submittedAt)],
							]}
						/>
						<div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
							<img
								src={proofModal.url}
								alt="Proof of payment"
								loading="lazy"
								className="mx-auto max-h-[60vh] w-auto object-contain"
							/>
						</div>
						<div className="mt-4 flex justify-end gap-3 border-t border-slate-200 pt-4">
							<a
								href={proofModal.url}
								target="_blank"
								rel="noopener noreferrer"
								className={secondaryButton}>
								Open in new tab
							</a>
							<button
								type="button"
								onClick={() => setProofModal(null)}
								className={secondaryButton}>
								Close
							</button>
						</div>
					</div>
				</Modal>
			)}
		</>
	);
}
