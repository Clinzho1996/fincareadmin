// app/admin/loans/page.jsx
"use client";

import Modal from "@/components/Modal";
import {
	IconAlertCircle,
	IconCheck,
	IconChevronLeft,
	IconChevronRight,
	IconDots,
	IconDownload,
	IconEye,
	IconFileText,
	IconLoader2,
	IconMail,
	IconRefresh,
	IconSearch,
	IconTrash,
	IconUserDollar,
	IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";

/* ---------- Design tokens ---------- */

const CARD = "rounded-2xl border border-slate-200 bg-white";

const buttonBase =
	"inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-50";

const primaryButton = `${buttonBase} h-10 bg-primary-1 px-4 font-semibold text-white enabled:hover:brightness-110`;
const secondaryButton = `${buttonBase} h-9 border border-slate-200 bg-white px-3 text-slate-700 enabled:hover:bg-slate-50`;

const STATUS_STYLES = {
	approved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
	payment_pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
	rejected: "bg-red text-white ring-red-600/20",
	active: "bg-sky-50 text-sky-700 ring-sky-600/20",
	completed: "bg-violet-50 text-violet-700 ring-violet-600/20",
	liquidated: "bg-slate-100 text-slate-600 ring-slate-500/20",
};

const pageButtonClass =
	"inline-flex h-9 min-w-[36px] items-center justify-center rounded-lg border px-2 text-sm font-medium tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-40";
const idlePageClass =
	"border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50";

function StatusBadge({ status = "none" }) {
	return (
		<span
			className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${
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

function FeeBadge({ paid }) {
	return paid ? (
		<span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
			<span
				aria-hidden="true"
				className="h-1.5 w-1.5 rounded-full bg-current"
			/>
			Paid
		</span>
	) : (
		<span className="inline-flex items-center gap-1.5 rounded-full bg-red px-2.5 py-1 text-xs font-medium text-white ring-1 ring-inset ring-red-600/20">
			<span
				aria-hidden="true"
				className="h-1.5 w-1.5 rounded-full bg-current"
			/>
			Unpaid
		</span>
	);
}

function ErrorBanner({ message, onRetry }) {
	return (
		<div
			role="alert"
			className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red p-3 text-sm text-red-800">
			<IconAlertCircle size={18} aria-hidden="true" />
			<p className="flex-1">{message}</p>
			<button type="button" onClick={onRetry} className={secondaryButton}>
				Try again
			</button>
		</div>
	);
}

function MenuItem({ icon, children, onClick, tone = "default" }) {
	const toneClass =
		tone === "danger"
			? "text-red-600 hover:bg-red"
			: tone === "success"
				? "text-emerald-700 hover:bg-emerald-50"
				: "text-slate-700 hover:bg-slate-100";
	return (
		<button
			type="button"
			onClick={onClick}
			className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${toneClass}`}>
			<span aria-hidden="true" className="shrink-0">
				{icon}
			</span>
			{children}
		</button>
	);
}

function SelectAllCheckbox({ checked, indeterminate, onChange }) {
	return (
		<input
			type="checkbox"
			aria-label="Select all loans on this page"
			checked={checked}
			ref={(el) => {
				if (el) el.indeterminate = indeterminate;
			}}
			onChange={(e) => onChange(e.target.checked)}
			className="h-4 w-4 cursor-pointer rounded border-slate-300 text-[#126aa1] focus:ring-2 focus:ring-[#126aa1]/30"
		/>
	);
}

/* ---------- Formatters ---------- */

const formatCurrency = (amount) => {
	const n = Number(amount);
	if (!Number.isFinite(n)) return "—";
	return new Intl.NumberFormat("en-NG", {
		style: "currency",
		currency: "NGN",
	}).format(n);
};

const formatDate = (value) => {
	if (!value) return "—";
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
};

const calculateLoanAge = (createdAt) => {
	if (!createdAt) return 0;
	const created = new Date(createdAt);
	const now = new Date();
	return (
		(now.getFullYear() - created.getFullYear()) * 12 +
		(now.getMonth() - created.getMonth())
	);
};

const durationLabel = (loan) => {
	const n = Number(loan.duration) || 12;
	return loan.durationUnit === "days" ? `${n} days` : `${n} months`;
};

/* ---------- CSV export ---------- */

const csvEscape = (value) => {
	const text = value === undefined || value === null ? "" : String(value);
	if (/[",\n\r]|^\s|\s$/.test(text)) {
		return `"${text.replace(/"/g, '""')}"`;
	}
	return text;
};

const CSV_COLUMNS = [
	{ header: "Loan ID", value: (l) => l._id },
	{ header: "Applicant", value: (l) => l.borrowerDetails?.fullName },
	{ header: "Email", value: (l) => l.borrowerDetails?.email },
	{ header: "Phone", value: (l) => l.borrowerDetails?.phone },
	{ header: "Gender", value: (l) => l.borrowerDetails?.gender },
	{ header: "Loan amount", value: (l) => Number(l.loanAmount) || 0 },
	{
		header: "Interest",
		value: (l) => Number(l.loanDetails?.interestAmount) || 0,
	},
	{
		header: "Processing fee",
		value: (l) => Number(l.loanDetails?.processingFee) || 0,
	},
	{
		header: "Total amount",
		value: (l) => Number(l.loanDetails?.totalLoanAmount) || 0,
	},
	{
		header: "Monthly installment",
		value: (l) => Number(l.loanDetails?.monthlyInstallment) || 0,
	},
	{
		header: "Remaining balance",
		value: (l) => Number(l.loanDetails?.remainingBalance) || 0,
	},
	{
		header: "Fee paid",
		value: (l) => (l.loanDetails?.processingFeePaid === true ? "Yes" : "No"),
	},
	{ header: "Duration", value: (l) => durationLabel(l) },
	{ header: "Purpose", value: (l) => l.purpose },
	{ header: "Status", value: (l) => l.status },
	{ header: "Applied", value: (l) => l.createdAt },
	{ header: "Last updated", value: (l) => l.updatedAt },
];

function downloadLoansCsv(loans) {
	const header = CSV_COLUMNS.map((col) => csvEscape(col.header)).join(",");
	const rows = loans.map((loan) =>
		CSV_COLUMNS.map((col) => csvEscape(col.value(loan))).join(","),
	);
	const csv = "\uFEFF" + [header, ...rows].join("\r\n");

	const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	const stamp = new Date().toISOString().slice(0, 10);
	link.href = url;
	link.download = `loans-${stamp}.csv`;
	document.body.appendChild(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
}

/* ---------- Page ---------- */

const AdminLoansDashboard = () => {
	const [loans, setLoans] = useState([]);
	const [isLoading, setIsLoading] = useState(true);
	const [analytics, setAnalytics] = useState(null);
	const [searchTerm, setSearchTerm] = useState("");
	const [statusFilter, setStatusFilter] = useState("all");
	const [processingFeeFilter, setProcessingFeeFilter] = useState("all");
	const [page, setPage] = useState(1);
	const [totalPages, setTotalPages] = useState(1);
	const [error, setError] = useState("");
	const [actionDropdownOpen, setActionDropdownOpen] = useState(null);
	const [isProcessingAction, setIsProcessingAction] = useState(false);

	// Selection + bulk actions
	const [selectedIds, setSelectedIds] = useState(() => new Set());
	const [bulkDeleteIds, setBulkDeleteIds] = useState(null);
	const [isBulkDeleting, setIsBulkDeleting] = useState(false);

	const dropdownRef = useRef(null);
	useEffect(() => {
		const handler = (e) => {
			if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
				setActionDropdownOpen(null);
			}
		};
		document.addEventListener("mousedown", handler);
		return () => document.removeEventListener("mousedown", handler);
	}, []);

	const fetchAnalytics = async () => {
		try {
			const res = await fetch("/api/admin/analytics/loans?period=30d");
			if (!res.ok) return;
			const data = await res.json();
			if (data.status === "success") setAnalytics(data.data);
		} catch (err) {
			console.error("Analytics fetch error:", err);
		}
	};

	const fetchLoans = async () => {
		try {
			setIsLoading(true);
			setError("");

			let url = `/api/admin/loans?page=${page}&status=${statusFilter}&search=${searchTerm}`;
			if (processingFeeFilter !== "all") {
				url += `&processingFeePaid=${processingFeeFilter === "paid"}`;
			}

			const response = await fetch(url);

			if (response.status === 403) {
				setError("You don't have permission to access this page.");
				setIsLoading(false);
				return;
			}
			if (!response.ok) throw new Error("Failed to fetch loans");

			const data = await response.json();
			setLoans(data.loans || []);
			setTotalPages(data.pagination?.pages || 1);
		} catch (err) {
			console.error("Error fetching loans:", err);
			setError("Failed to load loans data");
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchLoans();
	}, [page, statusFilter, processingFeeFilter]);

	useEffect(() => {
		fetchAnalytics();
	}, []);

	const handleSearch = (e) => {
		if (e.key === "Enter") {
			setPage(1);
			fetchLoans();
		}
	};

	/* ---------- Selection helpers ---------- */

	const visibleIds = useMemo(() => loans.map((l) => l._id), [loans]);

	// Drop selections for loans no longer on the page after a refetch
	useEffect(() => {
		setSelectedIds((prev) => {
			const next = new Set();
			for (const id of prev) {
				if (visibleIds.includes(id)) next.add(id);
			}
			return next;
		});
	}, [visibleIds]);

	const selectedCount = selectedIds.size;
	const allVisibleSelected =
		visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
	const someVisibleSelected =
		!allVisibleSelected && visibleIds.some((id) => selectedIds.has(id));

	const toggleOne = (id) => {
		setSelectedIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	};

	const toggleAllVisible = (checked) => {
		setSelectedIds((prev) => {
			const next = new Set(prev);
			if (checked) visibleIds.forEach((id) => next.add(id));
			else visibleIds.forEach((id) => next.delete(id));
			return next;
		});
	};

	/* ---------- Bulk actions ---------- */

	const handleExportSelected = () => {
		const selectedLoans = loans.filter((l) => selectedIds.has(l._id));
		if (selectedLoans.length === 0) {
			toast.error("Select at least one loan to export.");
			return;
		}
		downloadLoansCsv(selectedLoans);
		toast.success(
			`Exported ${selectedLoans.length} loan${selectedLoans.length === 1 ? "" : "s"}.`,
		);
	};

	const openBulkDelete = () => {
		if (selectedIds.size === 0) {
			toast.error("Select at least one loan to delete.");
			return;
		}
		setBulkDeleteIds(Array.from(selectedIds));
	};

	const closeBulkDelete = () => {
		if (!isBulkDeleting) setBulkDeleteIds(null);
	};

	const handleBulkDelete = async () => {
		if (!bulkDeleteIds || bulkDeleteIds.length === 0 || isBulkDeleting) return;

		setIsBulkDeleting(true);
		try {
			const response = await fetch("/api/admin/loans", {
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ loanIds: bulkDeleteIds }),
			});
			const body = await response.json().catch(() => null);

			if (!response.ok || body?.status !== "success") {
				throw new Error(body?.error || "Failed to delete loans");
			}

			const deleted = Number(body.deletedCount) || 0;
			const failed = Number(body.failedCount) || 0;

			if (deleted > 0) {
				toast.success(`Deleted ${deleted} loan${deleted === 1 ? "" : "s"}.`);
			}
			if (failed > 0) {
				toast.error(
					`Couldn't delete ${failed} loan${failed === 1 ? "" : "s"}.`,
				);
			}

			setSelectedIds(new Set());
			setBulkDeleteIds(null);
			fetchLoans();
		} catch (err) {
			console.error("Error deleting loans:", err);
			toast.error(err.message || "Failed to delete loans");
		} finally {
			setIsBulkDeleting(false);
		}
	};

	/* ---------- Single-row actions (unchanged) ---------- */

	const handleStatusUpdate = async (loanId, newStatus) => {
		try {
			setIsProcessingAction(true);
			const response = await fetch(`/api/admin/loans`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ loanId, status: newStatus }),
			});
			if (!response.ok) throw new Error("Failed to update loan status");
			toast.success("Loan status updated successfully");
			fetchLoans();
			setActionDropdownOpen(null);
		} catch (err) {
			console.error("Error updating loan status:", err);
			toast.error("Failed to update loan status");
		} finally {
			setIsProcessingAction(false);
		}
	};

	const handleProcessingFeeUpdate = async (loanId, paid) => {
		try {
			setIsProcessingAction(true);
			const response = await fetch(`/api/admin/loans`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					loanId,
					action: "update-processing-fee",
					processingFeePaid: paid,
				}),
			});
			if (!response.ok) throw new Error("Failed to update processing fee");
			toast.success(`Processing fee marked as ${paid ? "paid" : "unpaid"}`);
			fetchLoans();
			setActionDropdownOpen(null);
		} catch (err) {
			console.error("Error updating fee:", err);
			toast.error("Failed to update processing fee");
		} finally {
			setIsProcessingAction(false);
		}
	};

	const handleLiquidation = async (loanId) => {
		try {
			setIsProcessingAction(true);
			const response = await fetch(`/api/admin/loans`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ loanId, action: "liquidate" }),
			});
			if (!response.ok) {
				const body = await response.json().catch(() => ({}));
				throw new Error(body.error || "Failed to liquidate");
			}
			const result = await response.json();
			toast.success(
				`Loan liquidated. Credit: ${formatCurrency(result.creditAmount)}`,
			);
			fetchLoans();
			setActionDropdownOpen(null);
		} catch (err) {
			console.error("Error processing liquidation:", err);
			toast.error(err.message || "Failed to liquidate");
		} finally {
			setIsProcessingAction(false);
		}
	};

	const handleResendEmail = async (loanId) => {
		try {
			setIsProcessingAction(true);
			const response = await fetch(`/api/admin/loans`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ loanId, action: "resend-email" }),
			});
			if (!response.ok) throw new Error("Failed to resend email");
			toast.success("Email resent successfully");
			setActionDropdownOpen(null);
		} catch (err) {
			console.error("Error resending email:", err);
			toast.error("Failed to resend email");
		} finally {
			setIsProcessingAction(false);
		}
	};

	if (error && loans.length === 0) {
		return (
			<div className="mx-auto w-full px-4 py-8 sm:px-6">
				<ErrorBanner message={error} onRetry={fetchLoans} />
			</div>
		);
	}

	return (
		<div className="mx-auto w-full space-y-5 px-4 py-8 font-inter sm:px-6">
			<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
				{[
					{
						label: "Total loans",
						value: analytics ? analytics.summary.total : "—",
						hint: "Last 30 days",
					},
					{
						label: "Pending review",
						value: analytics ? analytics.summary.pendingCount : "—",
						hint: "Requires action",
					},
					{
						label: "Total loan value",
						value: analytics
							? formatCurrency(analytics.summary.totalLoanAmount)
							: "—",
						hint: "All time",
					},
					{
						label: "Pending fees",
						value: analytics
							? formatCurrency(analytics.summary.pendingProcessingFees)
							: "—",
						hint: "Unpaid processing fees",
					},
				].map(({ label, value, hint }) => (
					<div key={label} className={`${CARD} p-5`}>
						<dt className="text-sm text-slate-500">{label}</dt>
						<dd className="mt-1 break-words text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
							{value}
						</dd>
						<p className="mt-1 text-xs text-slate-400">{hint}</p>
					</div>
				))}
			</div>

			<div className={CARD}>
				<div className="flex flex-col gap-3 border-b border-slate-200 p-4 ">
					<div>
						<h2 className="text-base font-semibold text-slate-900">
							Loan management
						</h2>
						<p className="mt-0.5 text-sm text-slate-500">
							Manage loans, processing fees, and liquidations
						</p>
					</div>

					<div className="flex w-full flex-wrap items-center gap-2 lg:ml-auto">
						<div className="flex flex-row justify-between w-[500px] h-11 p-1 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 transition focus-within:border-[#126aa1] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#126aa1]/10">
							<IconSearch
								size={18}
								aria-hidden="true"
								className="shrink-0 text-slate-400"
							/>
							<input
								type="text"
								aria-label="Search loans"
								placeholder="Search loans..."
								value={searchTerm}
								onChange={(e) => setSearchTerm(e.target.value)}
								onKeyDown={handleSearch}
								className="h-full min-w-0 flex-1 mini border-0 bg-transparent p-0 text-sm text-slate-900 shadow-none outline-none ring-0 placeholder:text-slate-400 focus:ring-0"
							/>
							{searchTerm && (
								<button
									type="button"
									aria-label="Clear search"
									onClick={() => {
										setSearchTerm("");
										setPage(1);
										fetchLoans();
									}}
									className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700">
									<IconX size={15} />
								</button>
							)}
						</div>

						<select
							aria-label="Filter by status"
							className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#126aa1]"
							value={statusFilter}
							onChange={(e) => {
								setStatusFilter(e.target.value);
								setPage(1);
							}}>
							<option value="all">All status</option>
							<option value="pending">Pending</option>
							<option value="approved">Approved</option>
							<option value="rejected">Rejected</option>
							<option value="active">Active</option>
							<option value="completed">Completed</option>
							<option value="liquidated">Liquidated</option>
							<option value="payment_pending">Payment pending</option>
						</select>

						<select
							aria-label="Filter by processing fee"
							className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#126aa1]"
							value={processingFeeFilter}
							onChange={(e) => {
								setProcessingFeeFilter(e.target.value);
								setPage(1);
							}}>
							<option value="all">All fees</option>
							<option value="paid">Fee paid</option>
							<option value="unpaid">Fee unpaid</option>
						</select>

						<button onClick={fetchLoans} className={primaryButton}>
							<IconRefresh
								size={16}
								aria-hidden="true"
								className={isLoading ? "animate-spin" : ""}
							/>
							Refresh
						</button>
						{selectedCount > 0 && (
							<div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
								{/* <p className="mr-auto text-sm text-slate-600">
									<span className="font-semibold text-slate-900">
										{selectedCount}
									</span>{" "}
									loan{selectedCount === 1 ? "" : "s"} selected
								</p> */}
								<button
									type="button"
									onClick={handleExportSelected}
									className={`${buttonBase} h-9 border border-slate-200 bg-white px-3 text-slate-700 enabled:hover:bg-slate-50`}>
									<IconDownload size={16} />
									Export ({selectedCount})
								</button>
								<button
									type="button"
									onClick={openBulkDelete}
									className={`${buttonBase} h-9 border border-red-200 bg-white px-3 text-red-700 enabled:hover:bg-red`}>
									<IconTrash size={16} />
									Delete ({selectedCount})
								</button>
							</div>
						)}
					</div>
				</div>

				<div className="overflow-x-auto p-4">
					<div className="overflow-hidden rounded-xl border border-slate-200">
						<table className="w-full text-sm">
							<thead className="bg-slate-50 text-xs text-slate-500">
								<tr>
									<th scope="col" className="w-10 px-4 py-3 text-left">
										<SelectAllCheckbox
											checked={allVisibleSelected}
											indeterminate={someVisibleSelected}
											onChange={toggleAllVisible}
										/>
									</th>
									{[
										"Applicant",
										"Loan details",
										"Fees & interest",
										"Application date",
										"Status",
										"",
									].map((heading) => (
										<th
											key={heading || "actions"}
											scope="col"
											className={`whitespace-nowrap px-4 py-3 font-medium ${
												heading === "" ? "text-right" : "text-left"
											}`}>
											{heading || <span className="sr-only">Actions</span>}
										</th>
									))}
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100">
								{isLoading ? (
									Array.from({ length: 5 }).map((_, i) => (
										<tr key={i}>
											{Array.from({ length: 7 }).map((_, j) => (
												<td key={j} className="px-4 py-3">
													<div className="h-4 w-3/4 animate-pulse rounded bg-slate-100 motion-reduce:animate-none" />
												</td>
											))}
										</tr>
									))
								) : loans.length === 0 ? (
									<tr>
										<td colSpan={7} className="h-40 text-center">
											<p className="text-sm font-medium text-slate-900">
												No loans found
											</p>
											<p className="mt-1 text-sm text-slate-500">
												Try adjusting the search or filters.
											</p>
										</td>
									</tr>
								) : (
									loans.map((loan) => {
										const d = loan.loanDetails || {};
										const feePaid = d.processingFeePaid === true;
										const isSelected = selectedIds.has(loan._id);

										return (
											<tr
												key={loan._id}
												className={`hover:bg-slate-50 ${
													isSelected ? "bg-sky-50" : ""
												}`}>
												<td className="px-4 py-3">
													<input
														type="checkbox"
														aria-label={`Select loan for ${loan.borrowerDetails?.fullName || "applicant"}`}
														checked={isSelected}
														onChange={() => toggleOne(loan._id)}
														className="h-4 w-4 cursor-pointer rounded border-slate-300 text-[#126aa1] focus:ring-2 focus:ring-[#126aa1]/30"
													/>
												</td>

												<td className="px-4 py-3">
													<div className="font-medium text-slate-900">
														{loan.borrowerDetails?.fullName || "N/A"}
													</div>
													<div className="text-xs text-slate-500">
														{loan.borrowerDetails?.email}
													</div>
													<div className="text-xs text-slate-400">
														{loan.borrowerDetails?.phone}
													</div>
												</td>

												<td className="px-4 py-3">
													<div className="font-semibold tabular-nums text-slate-900">
														{formatCurrency(loan.loanAmount)}
													</div>
													<div className="text-xs text-slate-500">
														{durationLabel(loan)}
													</div>
													<div className="text-xs text-slate-400">
														{loan.purpose}
													</div>
												</td>

												<td className="px-4 py-3">
													<div className="flex items-center gap-2 text-sm text-slate-700">
														<span className="font-medium">Fee:</span>
														<span className="tabular-nums">
															{formatCurrency(d.processingFee)}
														</span>
														<FeeBadge paid={feePaid} />
													</div>
													<div className="text-xs text-slate-500">
														<span className="font-medium">Interest:</span>{" "}
														<span className="tabular-nums">
															{formatCurrency(d.interestAmount)}
														</span>
													</div>
													<div className="text-xs text-slate-400">
														<span className="font-medium">Total:</span>{" "}
														<span className="tabular-nums">
															{formatCurrency(d.totalLoanAmount)}
														</span>
													</div>
												</td>

												<td className="whitespace-nowrap px-4 py-3">
													<div className="text-sm text-slate-700">
														{formatDate(loan.createdAt)}
													</div>
													<div className="text-xs text-slate-400">
														{calculateLoanAge(loan.createdAt)} months ago
													</div>
												</td>

												<td className="px-4 py-3">
													<StatusBadge status={loan.status} />
												</td>

												<td className="px-4 py-3 text-right">
													<div
														className="relative inline-block text-left"
														ref={
															actionDropdownOpen === loan._id
																? dropdownRef
																: undefined
														}>
														<button
															type="button"
															disabled={isProcessingAction}
															aria-label={`Actions for ${loan.borrowerDetails?.fullName || "loan"}`}
															className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"
															onClick={() =>
																setActionDropdownOpen(
																	actionDropdownOpen === loan._id
																		? null
																		: loan._id,
																)
															}>
															<IconDots size={16} />
														</button>

														{actionDropdownOpen === loan._id && (
															<div className="absolute right-0 z-10 mt-2 w-60 origin-top-right rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
																<Link
																	href={`/loans/${loan._id}`}
																	className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100"
																	onClick={() => setActionDropdownOpen(null)}>
																	<IconEye size={17} />
																	View details
																</Link>

																{loan.status === "approved" && (
																	<MenuItem
																		icon={<IconUserDollar size={17} />}
																		onClick={() =>
																			handleProcessingFeeUpdate(
																				loan._id,
																				!feePaid,
																			)
																		}>
																		Mark fee as {feePaid ? "unpaid" : "paid"}
																	</MenuItem>
																)}

																{loan.status === "approved" &&
																	calculateLoanAge(loan.createdAt) >= 6 && (
																		<MenuItem
																			icon={<IconFileText size={17} />}
																			onClick={() =>
																				handleLiquidation(loan._id)
																			}>
																			Process liquidation
																		</MenuItem>
																	)}

																<MenuItem
																	icon={<IconMail size={17} />}
																	onClick={() => handleResendEmail(loan._id)}>
																	Resend email
																</MenuItem>

																{loan.status === "pending" && (
																	<>
																		<div className="my-1 border-t border-slate-100" />
																		<MenuItem
																			icon={<IconCheck size={17} />}
																			tone="success"
																			onClick={() =>
																				handleStatusUpdate(loan._id, "approved")
																			}>
																			Approve loan
																		</MenuItem>
																		<MenuItem
																			icon={<IconX size={17} />}
																			tone="danger"
																			onClick={() =>
																				handleStatusUpdate(loan._id, "rejected")
																			}>
																			Reject loan
																		</MenuItem>
																	</>
																)}
															</div>
														)}
													</div>
												</td>
											</tr>
										);
									})
								)}
							</tbody>
						</table>
					</div>

					{!isLoading && loans.length > 0 && (
						<div className="mt-4 flex flex-col items-center gap-3 text-sm text-slate-600 sm:flex-row sm:justify-between">
							<p aria-live="polite">
								Page{" "}
								<span className="font-semibold text-slate-900">{page}</span> of{" "}
								<span className="font-semibold text-slate-900">
									{totalPages}
								</span>
							</p>
							<nav
								aria-label="Pagination"
								className="flex items-center gap-1.5">
								<button
									type="button"
									aria-label="Previous page"
									onClick={() => setPage(page - 1)}
									disabled={page === 1}
									className={`${pageButtonClass} ${idlePageClass}`}>
									<IconChevronLeft size={16} />
								</button>
								<button
									type="button"
									aria-label="Next page"
									onClick={() => setPage(page + 1)}
									disabled={page === totalPages}
									className={`${pageButtonClass} ${idlePageClass}`}>
									<IconChevronRight size={16} />
								</button>
							</nav>
						</div>
					)}
				</div>
			</div>

			{/* Bulk delete confirmation */}
			{bulkDeleteIds && (
				<Modal isOpen onClose={closeBulkDelete} title="Delete loans">
					<div className="w-full pt-3 font-inter md:w-[440px]">
						<p className="text-sm text-slate-700">
							Delete{" "}
							<strong>
								{bulkDeleteIds.length} loan
								{bulkDeleteIds.length === 1 ? "" : "s"}
							</strong>
							? This can&apos;t be undone.
						</p>
						<div className="mt-5 flex justify-end gap-3 border-t border-slate-200 pt-4">
							<button
								type="button"
								onClick={closeBulkDelete}
								disabled={isBulkDeleting}
								className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
								Cancel
							</button>
							<button
								type="button"
								onClick={handleBulkDelete}
								disabled={isBulkDeleting}
								className="inline-flex h-10 items-center gap-2 rounded-lg bg-red px-4 text-sm font-semibold text-white hover:bg-red disabled:cursor-not-allowed disabled:opacity-50">
								{isBulkDeleting && (
									<IconLoader2 size={16} className="animate-spin" />
								)}
								{isBulkDeleting
									? "Deleting..."
									: `Delete ${bulkDeleteIds.length}`}
							</button>
						</div>
					</div>
				</Modal>
			)}
		</div>
	);
};

export default AdminLoansDashboard;
