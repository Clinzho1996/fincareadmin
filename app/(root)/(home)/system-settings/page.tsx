// app/admin/settings/page.jsx
"use client";

import HeaderBox from "@/components/HeaderBox";
import {
	IconAlertCircle,
	IconClock,
	IconCurrencyDollar,
	IconHistory,
	IconLoader2,
	IconSettings,
} from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import { FormEvent, ReactNode, useEffect, useState } from "react";
import { toast } from "react-toastify";

/* ---------- Types ---------- */

interface LoanSettings {
	interestRate: number;
	processingFeeRate: number;
	updatedAt: string;
	updatedBy: string;
}

interface SettingsHistory {
	_id: string;
	previousSettings: LoanSettings;
	updatedBy: string;
	updatedAt: string;
}

/* ---------- Design tokens ---------- */

const CARD = "rounded-2xl border border-slate-200 bg-white";

const buttonBase =
	"inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-50";

const primaryButton = `${buttonBase} h-11 bg-primary-1 px-4 font-semibold text-white enabled:hover:brightness-110`;
const secondaryButton = `${buttonBase} h-9 border border-slate-200 bg-white px-3 text-slate-700 enabled:hover:bg-slate-50`;

const inputClass =
	"h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#126aa1] focus:ring-4 focus:ring-[#126aa1]/10";

/* ---------- Formatters ---------- */

const currencyFormatter = new Intl.NumberFormat("en-NG", {
	style: "currency",
	currency: "NGN",
});

const formatCurrency = (amount?: number | null) => {
	const n = Number(amount);
	return Number.isFinite(n) ? currencyFormatter.format(n) : "—";
};

const formatDate = (value?: string) => {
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

const toNumber = (value: string, fallback = 0) => {
	const n = parseFloat(value);
	return Number.isFinite(n) ? n : fallback;
};

/* ---------- Small components ---------- */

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

function InfoCard({
	title,
	description,
	icon,
	children,
}: {
	title: string;
	description?: string;
	icon?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className={`${CARD} p-5`}>
			<div className="mb-3">
				<h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
					{icon}
					{title}
				</h2>
				{description && (
					<p className="mt-0.5 text-sm text-slate-500">{description}</p>
				)}
			</div>
			{children}
		</section>
	);
}

/* ---------- Page ---------- */

export default function AdminSettingsPage() {
	const { data: session } = useSession();
	const accessToken = (session as { accessToken?: string } | null)?.accessToken;

	const [settings, setSettings] = useState<LoanSettings | null>(null);
	const [history, setHistory] = useState<SettingsHistory[]>([]);
	const [error, setError] = useState("");
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [loadingHistory, setLoadingHistory] = useState(false);

	const [formData, setFormData] = useState({
		interestRate: "",
		processingFeeRate: "",
	});

	/* ---------- Fetchers ---------- */

	const fetchSettings = async () => {
		if (!accessToken) return;
		try {
			setLoading(true);
			setError("");

			const res = await fetch("/api/admin/loans/settings", {
				method: "GET",
				headers: { Authorization: `Bearer ${accessToken}` },
				cache: "no-store",
			});

			if (res.status === 403) {
				setError("You don't have permission to access this page.");
				return;
			}

			const data = await res.json();
			if (data.status === "success") {
				setSettings(data.data);
				setFormData({
					interestRate: String(data.data.interestRate ?? ""),
					processingFeeRate: String(data.data.processingFeeRate ?? ""),
				});
			} else {
				throw new Error(data.error || "Failed to load settings");
			}
		} catch (err) {
			console.error("Error fetching settings:", err);
			toast.error("Failed to load settings");
			setError("Couldn't load settings.");
		} finally {
			setLoading(false);
		}
	};

	const fetchHistory = async () => {
		if (!accessToken) return;
		try {
			setLoadingHistory(true);
			const res = await fetch("/api/admin/settings/history", {
				method: "GET",
				headers: { Authorization: `Bearer ${accessToken}` },
				cache: "no-store",
			});
			const data = await res.json();
			if (data.status === "success") {
				setHistory(data.data.history ?? []);
			}
		} catch (err) {
			console.error("Error fetching history:", (err as Error).message);
			toast.error("Failed to load history");
		} finally {
			setLoadingHistory(false);
		}
	};

	useEffect(() => {
		if (accessToken) fetchSettings();
	}, [accessToken]);

	/* ---------- Save ---------- */

	const saveSettings = async (event: FormEvent) => {
		event.preventDefault();

		const interestRate = toNumber(formData.interestRate);
		if (interestRate <= 0) {
			toast.error("Please enter a valid interest rate.");
			return;
		}

		setSaving(true);
		try {
			const res = await fetch("/api/admin/loans/settings", {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({
					interestRate,
					processingFeeRate: formData.processingFeeRate
						? toNumber(formData.processingFeeRate)
						: undefined,
				}),
			});

			const data = await res.json();

			if (data.status === "success") {
				toast.success("Loan settings updated. New loans will use these rates.");
				await fetchSettings();
				await fetchHistory();
			} else {
				toast.error(data.error || "Failed to update settings");
			}
		} catch (err) {
			console.error("Error saving settings:", (err as Error).message);
			toast.error("Failed to update settings");
		} finally {
			setSaving(false);
		}
	};

	/* ---------- Impact preview (NaN-safe) ---------- */

	const previewRows = [100000, 500000, 1000000].map((amount) => {
		const interestPct = toNumber(formData.interestRate);
		const feePct = toNumber(formData.processingFeeRate);
		const interest = amount * (interestPct / 100);
		const fee = amount * (feePct / 100);
		const total = amount + interest;
		const monthly = total / 12;
		return { amount, interest, fee, total, monthly };
	});

	/* ---------- Loading ---------- */

	if (loading && !settings) {
		return (
			<>
				<HeaderBox title="Loan settings" />
				<div className="flex h-64 items-center justify-center">
					<IconLoader2 className="animate-spin text-[#126aa1]" />
					<span className="sr-only">Loading settings</span>
				</div>
			</>
		);
	}

	if (error && !settings) {
		return (
			<>
				<HeaderBox title="Loan settings" />
				<div className="p-4 font-inter sm:p-6">
					<ErrorBanner message={error} onRetry={fetchSettings} />
				</div>
			</>
		);
	}

	/* ---------- Render ---------- */

	return (
		<>
			<HeaderBox title="Loan settings" />
			<div className="space-y-5 p-4 font-inter sm:p-6">
				{error && settings && (
					<ErrorBanner
						message="Couldn't refresh settings. Values may be out of date."
						onRetry={fetchSettings}
					/>
				)}

				<div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
					{/* Current settings */}
					<InfoCard
						title="Current loan settings"
						description="These rates apply to all new loan applications"
						icon={<IconSettings size={18} />}>
						{settings ? (
							<dl className="divide-y divide-slate-100">
								<div className="flex items-center justify-between gap-4 py-3">
									<dt className="text-sm text-slate-500">Interest rate</dt>
									<dd className="text-lg font-semibold tabular-nums text-slate-900">
										{settings.interestRate}%
									</dd>
								</div>
								<div className="flex items-center justify-between gap-4 py-3">
									<dt className="text-sm text-slate-500">
										Processing fee rate
									</dt>
									<dd className="text-lg font-semibold tabular-nums text-slate-900">
										{settings.processingFeeRate}%
									</dd>
								</div>
								<div className="flex items-center gap-2 py-3 text-xs text-slate-400">
									<IconClock size={14} aria-hidden="true" />
									Last updated {formatDate(settings.updatedAt)}
								</div>
							</dl>
						) : (
							<p className="text-sm text-slate-500">No settings found.</p>
						)}
					</InfoCard>

					{/* Update form */}
					<InfoCard
						title="Update loan rates"
						description="Change the interest and processing fee rates for new loans"
						icon={<IconCurrencyDollar size={18} />}>
						<form onSubmit={saveSettings} className="space-y-4">
							<div>
								<label
									htmlFor="interestRate"
									className="mb-1.5 block text-sm font-medium text-slate-700">
									Interest rate (%)
								</label>
								<input
									id="interestRate"
									type="number"
									step="0.1"
									min="0.1"
									max="50"
									required
									value={formData.interestRate}
									onChange={(e) =>
										setFormData({
											...formData,
											interestRate: e.target.value,
										})
									}
									placeholder="Enter interest rate"
									className={inputClass}
								/>
								<p className="mt-1 text-xs text-slate-400">
									Annual interest rate applied to loans
								</p>
							</div>

							<div>
								<label
									htmlFor="processingFeeRate"
									className="mb-1.5 block text-sm font-medium text-slate-700">
									Processing fee rate (%)
								</label>
								<input
									id="processingFeeRate"
									type="number"
									step="0.1"
									min="0"
									max="10"
									value={formData.processingFeeRate}
									onChange={(e) =>
										setFormData({
											...formData,
											processingFeeRate: e.target.value,
										})
									}
									placeholder="Enter processing fee rate"
									className={inputClass}
								/>
								<p className="mt-1 text-xs text-slate-400">
									One-time processing fee applied to loan amount
								</p>
							</div>

							<button
								type="submit"
								disabled={saving}
								className={`${primaryButton} w-full`}>
								{saving ? (
									<>
										<IconLoader2 size={16} className="animate-spin" />
										Updating settings…
									</>
								) : (
									<>
										<IconSettings size={16} />
										Update loan rates
									</>
								)}
							</button>
						</form>
					</InfoCard>
				</div>

				{/* Impact */}
				<InfoCard
					title="Rate change impact"
					description="How these rates affect loan calculations">
					<div className="overflow-hidden rounded-xl border border-slate-200">
						<table className="w-full text-sm">
							<thead className="bg-slate-50 text-xs text-slate-500">
								<tr>
									{[
										"Loan amount",
										"Duration",
										`Interest (${formData.interestRate || "0"}%)`,
										`Processing fee (${formData.processingFeeRate || "0"}%)`,
										"Total repayment",
										"Monthly payment",
									].map((h) => (
										<th
											key={h}
											scope="col"
											className="whitespace-nowrap px-4 py-3 text-left font-medium">
											{h}
										</th>
									))}
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100">
								{previewRows.map((row) => (
									<tr key={row.amount} className="hover:bg-slate-50">
										<td className="px-4 py-3 tabular-nums text-slate-700">
											{formatCurrency(row.amount)}
										</td>
										<td className="px-4 py-3 text-slate-500">12 months</td>
										<td className="px-4 py-3 tabular-nums text-slate-700">
											{formatCurrency(row.interest)}
										</td>
										<td className="px-4 py-3 tabular-nums text-slate-700">
											{formatCurrency(row.fee)}
										</td>
										<td className="px-4 py-3 font-semibold tabular-nums text-slate-900">
											{formatCurrency(row.total)}
										</td>
										<td className="px-4 py-3 tabular-nums text-slate-700">
											{formatCurrency(row.monthly)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</InfoCard>

				{/* History */}
				<InfoCard
					title="Settings change history"
					description="Track changes to loan rates over time"
					icon={<IconHistory size={18} />}>
					<div className="mb-3">
						<button
							type="button"
							onClick={fetchHistory}
							disabled={loadingHistory}
							className={secondaryButton}>
							<IconHistory
								size={16}
								aria-hidden="true"
								className={loadingHistory ? "animate-spin" : ""}
							/>
							{loadingHistory ? "Loading history…" : "Load history"}
						</button>
					</div>

					{history.length === 0 ? (
						<div className="rounded-xl border border-slate-200 p-8 text-center">
							<p className="text-sm font-medium text-slate-900">
								No history yet
							</p>
							<p className="mt-1 text-sm text-slate-500">
								Past rate changes will appear here.
							</p>
						</div>
					) : (
						<div className="overflow-hidden rounded-xl border border-slate-200">
							<table className="w-full text-sm">
								<thead className="bg-slate-50 text-xs text-slate-500">
									<tr>
										{[
											"Date changed",
											"Interest rate",
											"Processing fee",
											"Changed by",
										].map((h) => (
											<th
												key={h}
												scope="col"
												className="whitespace-nowrap px-4 py-3 text-left font-medium">
												{h}
											</th>
										))}
									</tr>
								</thead>
								<tbody className="divide-y divide-slate-100">
									{history.map((record) => (
										<tr key={record._id} className="hover:bg-slate-50">
											<td className="whitespace-nowrap px-4 py-3 text-slate-600">
												{formatDate(record.updatedAt)}
											</td>
											<td className="px-4 py-3 tabular-nums text-slate-700">
												<span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
													{record.previousSettings?.interestRate ?? "—"}%
												</span>
											</td>
											<td className="px-4 py-3 tabular-nums text-slate-700">
												<span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
													{record.previousSettings?.processingFeeRate ?? "—"}%
												</span>
											</td>
											<td className="px-4 py-3 text-xs text-slate-500">
												Admin
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
				</InfoCard>
			</div>
		</>
	);
}
