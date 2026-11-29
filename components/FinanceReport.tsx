"use client";

import { DateRangePicker } from "@/components/ui/date-range-picker";
import {
	IconAlertCircle,
	IconArrowDownToArc,
	IconCash,
	IconPigMoney,
	IconRefresh,
	IconTrendingUp,
} from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { DateRange } from "react-day-picker";
import { Skeleton } from "./ui/skeleton";

interface FinanceData {
	totalRevenue: number;
	totalWithdrawal: number;
	totalSavings: number;
	totalInvestment: number;
	pendingWithdrawals: number;
	completedWithdrawals: number;
}

const currencyFormatter = new Intl.NumberFormat("en-NG", {
	style: "currency",
	currency: "NGN",
});

const formatCurrency = (amount: number | undefined) =>
	amount === undefined || amount === null
		? "—"
		: currencyFormatter.format(amount);

// Use the calendar date the user picked. toISOString() converts to UTC first,
// so local midnight in Nigeria (UTC+1) becomes the previous day.
const formatApiDate = (date: Date) => {
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${date.getFullYear()}-${month}-${day}`;
};

const getDefaultRange = (): DateRange => {
	const to = new Date();
	const from = new Date();
	from.setDate(to.getDate() - 30);
	return { from, to };
};

// Bar length relative to the larger value in the same pair
const getBarWidth = (value: number, largest: number) =>
	largest > 0 ? Math.min(100, Math.max(0, (value / largest) * 100)) : 0;

interface Metric {
	label: string;
	value: number | undefined;
	icon: typeof IconCash;
	detail?: string;
}

function MetricGroup({ title, metrics }: { title: string; metrics: Metric[] }) {
	const largest = Math.max(0, ...metrics.map((metric) => metric.value ?? 0));

	return (
		<div className="rounded-xl border border-slate-200 p-4">
			<h3 className="text-sm font-semibold text-slate-900">{title}</h3>
			<ul className="mt-4 space-y-5">
				{metrics.map(({ label, value, icon: Icon, detail }) => (
					<li key={label}>
						<div className="flex items-center gap-3">
							<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
								<Icon size={20} stroke={1.75} aria-hidden="true" />
							</span>
							<div className="min-w-0">
								<p className="text-sm text-slate-600">{label}</p>
								<p className="break-words text-xl font-semibold tracking-tight tabular-nums text-slate-900">
									{formatCurrency(value)}
								</p>
							</div>
						</div>
						{/* Decorative: the exact amount is written above */}
						<div
							aria-hidden="true"
							className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
							<div
								className="h-full rounded-full bg-[#126aa1] transition-[width] duration-500 motion-reduce:transition-none"
								style={{ width: `${getBarWidth(value ?? 0, largest)}%` }}
							/>
						</div>
						{detail && <p className="mt-2 text-xs text-slate-500">{detail}</p>}
					</li>
				))}
			</ul>
		</div>
	);
}

function FinanceReport() {
	const { data: session, status } = useSession();
	const accessToken = (session as { accessToken?: string } | null)?.accessToken;

	const [dateRange, setDateRange] = useState<DateRange | undefined>(
		getDefaultRange,
	);
	// Only changes once both dates are chosen
	const [period, setPeriod] = useState(() => {
		const { from, to } = getDefaultRange();
		return `startDate=${formatApiDate(from!)}&endDate=${formatApiDate(to!)}`;
	});
	const [result, setResult] = useState<{
		period: string;
		data: FinanceData;
	} | null>(null);
	const [failedPeriod, setFailedPeriod] = useState<string | null>(null);
	const [retryCount, setRetryCount] = useState(0);

	const handleDateSelect = (range: DateRange | undefined) => {
		setDateRange(range);
		if (range?.from && range?.to) {
			setPeriod(
				`startDate=${formatApiDate(range.from)}&endDate=${formatApiDate(range.to)}`,
			);
		}
	};

	useEffect(() => {
		if (status !== "authenticated") return;

		// Cancels the old request if the dates change before it finishes
		const controller = new AbortController();

		const fetchFinanceData = async () => {
			try {
				setFailedPeriod(null);

				if (!accessToken) throw new Error("No access token found");

				const response = await fetch(`/api/admin/analytics/finance?${period}`, {
					headers: { Authorization: `Bearer ${accessToken}` },
					signal: controller.signal,
				});

				if (!response.ok) {
					throw new Error(`Finance request failed (${response.status})`);
				}

				const body = await response.json();

				if (body.status !== "success" || !body.data) {
					throw new Error("Invalid finance response");
				}

				setResult({ period, data: body.data });
			} catch (error) {
				if (controller.signal.aborted) return;
				console.error("Error fetching finance data:", error);
				setFailedPeriod(period);
			}
		};

		fetchFinanceData();

		return () => controller.abort();
	}, [period, status, accessToken, retryCount]);

	// Never show one period's figures under another
	const data = result?.period === period ? result.data : null;
	const hasError = failedPeriod === period;
	const isSignedOut = status === "unauthenticated";
	const isPickingDates = !dateRange?.from || !dateRange?.to;

	const retry = () => {
		setFailedPeriod(null);
		setRetryCount((count) => count + 1);
	};

	const withdrawalDetail =
		data?.completedWithdrawals !== undefined &&
		data?.pendingWithdrawals !== undefined
			? `${data.completedWithdrawals} completed, ${data.pendingWithdrawals} pending`
			: undefined;

	return (
		<section
			aria-labelledby="finance-title"
			className="w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-4 font-inter sm:p-6">
			{/* The header stays mounted, so the date picker isn't reset while loading */}
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2
					id="finance-title"
					className="text-base font-semibold text-slate-900">
					Finance report
				</h2>
				<DateRangePicker dateRange={dateRange} onSelect={handleDateSelect} />
			</div>

			{isPickingDates && (
				<p className="mt-3 text-sm text-slate-500">
					Choose a start and end date to update the report.
				</p>
			)}

			{hasError && (
				<div
					role="alert"
					className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
					<IconAlertCircle size={18} aria-hidden="true" />
					<p className="flex-1">
						{data
							? "Couldn't refresh. These figures may be out of date."
							: "Couldn't load the finance report."}
					</p>
					<button
						type="button"
						onClick={retry}
						className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100">
						<IconRefresh size={15} aria-hidden="true" />
						Try again
					</button>
				</div>
			)}

			<div className="mt-5">
				{isSignedOut ? (
					<p className="py-16 text-center text-sm text-slate-500">
						Sign in to view the finance report.
					</p>
				) : !data ? (
					!hasError && (
						<div role="status" className="grid gap-4">
							<span className="sr-only">Loading finance report</span>
							<Skeleton className="h-56 w-full rounded-xl bg-slate-100" />
							<Skeleton className="h-56 w-full rounded-xl bg-slate-100" />
						</div>
					)
				) : (
					<>
						{/* Columns follow the card's own width, so it also fits narrow slots */}
						<div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4">
							<MetricGroup
								title="Revenue and withdrawals"
								metrics={[
									{
										label: "Total revenue",
										value: data.totalRevenue,
										icon: IconCash,
									},
									{
										label: "Total withdrawals",
										value: data.totalWithdrawal,
										icon: IconArrowDownToArc,
										detail: withdrawalDetail,
									},
								]}
							/>
							<MetricGroup
								title="Savings and investment"
								metrics={[
									{
										label: "Total savings",
										value: data.totalSavings,
										icon: IconPigMoney,
									},
									{
										label: "Total investment",
										value: data.totalInvestment,
										icon: IconTrendingUp,
									},
								]}
							/>
						</div>
						<p className="mt-3 text-xs text-slate-500">
							Bar lengths compare the two amounts within each group.
						</p>
					</>
				)}
			</div>
		</section>
	);
}

export default FinanceReport;
