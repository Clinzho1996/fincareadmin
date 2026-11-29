"use client";

import {
	ChartConfig,
	ChartContainer,
	ChartTooltip,
} from "@/components/ui/chart";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { IconAlertCircle, IconRefresh } from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { Skeleton } from "./ui/skeleton";

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

// One source of truth for the line, legend, tooltip and table colours
const SERIES = [
	{ key: "totalUsers", label: "Total users", color: "#126aa1" },
	{ key: "totalLoans", label: "Total loans", color: "#d97706" },
] as const;

const chartConfig = {
	totalUsers: { label: "Total users", color: "#126aa1" },
	totalLoans: { label: "Total loans", color: "#d97706" },
} satisfies ChartConfig;

const numberFormatter = new Intl.NumberFormat("en-NG");
const compactFormatter = new Intl.NumberFormat("en-NG", {
	notation: "compact",
});

interface MonthStats {
	totalUsers: number;
	totalLoans: number;
}

interface AnalyticsResponse {
	status: string;
	data?: Record<string, MonthStats | undefined>;
}

interface ChartRow {
	month: string;
	totalUsers: number | null;
	totalLoans: number | null;
}

function formatRows(
	data: NonNullable<AnalyticsResponse["data"]>,
	year: string,
): ChartRow[] {
	const now = new Date();

	return MONTHS.map((month, index) => {
		// Months that haven't happened yet are left blank, not shown as zero
		const isFuture =
			Number(year) === now.getFullYear() && index > now.getMonth();

		return {
			month,
			totalUsers: isFuture ? null : (data[month]?.totalUsers ?? 0),
			totalLoans: isFuture ? null : (data[month]?.totalLoans ?? 0),
		};
	});
}

interface TooltipProps {
	active?: boolean;
	label?: string;
	payload?: { payload: ChartRow }[];
}

function AnalyticsTooltip({ active, label, payload }: TooltipProps) {
	const row = payload?.[0]?.payload;
	if (!active || !row) return null;

	return (
		<div className="min-w-[180px] rounded-xl border border-slate-200 bg-white p-3 font-inter shadow-lg shadow-slate-900/10">
			<p className="text-xs font-medium text-slate-500">{label}</p>
			<div className="mt-2 space-y-1.5">
				{SERIES.map(({ key, label: name, color }) => (
					<div key={key} className="flex items-center gap-2 text-sm">
						<span
							className="h-0.5 w-3 rounded-full"
							style={{ background: color }}
						/>
						<span className="flex-1 text-slate-600">{name}</span>
						<span className="font-semibold tabular-nums text-slate-900">
							{row[key] === null ? "—" : numberFormatter.format(row[key])}
						</span>
					</div>
				))}
			</div>
		</div>
	);
}

function AnalyticsChart() {
	const currentYear = new Date().getFullYear();
	const years = Array.from({ length: 3 }, (_, i) => String(currentYear - i));

	const { data: session, status } = useSession();
	const accessToken = (session as { accessToken?: string } | null)?.accessToken;

	const [selectedYear, setSelectedYear] = useState(String(currentYear));
	// The year is stored with its rows, so one year's data never shows under another
	const [result, setResult] = useState<{
		year: string;
		rows: ChartRow[];
	} | null>(null);
	const [failedYear, setFailedYear] = useState<string | null>(null);
	const [retryCount, setRetryCount] = useState(0);
	const [showTable, setShowTable] = useState(false);

	useEffect(() => {
		if (status !== "authenticated") return;

		// Cancels the old request if the year changes before it finishes
		const controller = new AbortController();

		const fetchAnalytics = async () => {
			try {
				setFailedYear(null);

				if (!accessToken) throw new Error("No access token found");

				const response = await fetch(
					`/api/admin/analytics/signups-loans?year=${selectedYear}`,
					{
						headers: { Authorization: `Bearer ${accessToken}` },
						signal: controller.signal,
					},
				);

				if (!response.ok) {
					throw new Error(`Analytics request failed (${response.status})`);
				}

				const body: AnalyticsResponse = await response.json();

				if (body.status !== "success" || !body.data) {
					throw new Error("Invalid analytics response");
				}

				setResult({
					year: selectedYear,
					rows: formatRows(body.data, selectedYear),
				});
			} catch (error) {
				if (controller.signal.aborted) return;
				console.error("Error fetching analytics data:", error);
				setFailedYear(selectedYear);
			}
		};

		fetchAnalytics();

		return () => controller.abort();
	}, [selectedYear, status, accessToken, retryCount]);

	const rows = result?.year === selectedYear ? result.rows : null;
	const hasError = failedYear === selectedYear;
	const isSignedOut = status === "unauthenticated";
	const isEmpty = rows?.every((row) => !row.totalUsers && !row.totalLoans);

	const getTotal = (key: "totalUsers" | "totalLoans") =>
		rows
			? numberFormatter.format(
					rows.reduce((sum, row) => sum + (row[key] ?? 0), 0),
				)
			: "—";

	const retry = () => {
		setFailedYear(null);
		setRetryCount((count) => count + 1);
	};

	return (
		<section
			aria-labelledby="analytics-title"
			className="w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-4 font-inter sm:p-6">
			{/* The header stays mounted while data loads */}
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2
					id="analytics-title"
					className="text-base font-semibold text-slate-900">
					Users and loans
				</h2>
				<div className="flex items-center gap-2">
					{rows && !isEmpty && (
						<button
							type="button"
							onClick={() => setShowTable((prev) => !prev)}
							className="h-10 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#126aa1]">
							{showTable ? "View chart" : "View table"}
						</button>
					)}
					<Select value={selectedYear} onValueChange={setSelectedYear}>
						<SelectTrigger
							aria-label="Select year"
							className="h-10 w-[110px] rounded-lg border-slate-200">
							<SelectValue />
						</SelectTrigger>
						<SelectContent className="bg-white">
							<SelectGroup>
								{years.map((year) => (
									<SelectItem key={year} value={year}>
										{year}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
				</div>
			</div>

			{/* Legend with yearly totals */}
			<dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
				{SERIES.map(({ key, label, color }) => (
					<div key={key}>
						<dt className="flex items-center gap-2 text-sm text-slate-600">
							<span
								aria-hidden="true"
								className="h-2.5 w-2.5 rounded-full"
								style={{ background: color }}
							/>
							{label}
						</dt>
						<dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
							{getTotal(key)}
						</dd>
					</div>
				))}
			</dl>

			{hasError && (
				<div
					role="alert"
					className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
					<IconAlertCircle size={18} aria-hidden="true" />
					<p className="flex-1">
						{rows
							? "Couldn't refresh. These figures may be out of date."
							: `Couldn't load data for ${selectedYear}.`}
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
					<p className="py-20 text-center text-sm text-slate-500">
						Sign in to view analytics.
					</p>
				) : !rows ? (
					!hasError && (
						<div role="status">
							<span className="sr-only">Loading analytics</span>
							<Skeleton className="h-[300px] w-full rounded-xl bg-slate-100" />
						</div>
					)
				) : isEmpty ? (
					<p className="flex h-[300px] items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-500">
						No users or loans recorded for {selectedYear}.
					</p>
				) : showTable ? (
					<div className="overflow-x-auto">
						<table className="w-full text-sm">
							<thead>
								<tr className="border-b border-slate-200 text-slate-500">
									<th scope="col" className="py-2 text-left font-medium">
										Month
									</th>
									{SERIES.map(({ key, label }) => (
										<th
											key={key}
											scope="col"
											className="py-2 text-right font-medium">
											{label}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{rows.map((row) => (
									<tr key={row.month} className="border-b border-slate-100">
										<th
											scope="row"
											className="py-2 text-left font-normal text-slate-700">
											{row.month}
										</th>
										{SERIES.map(({ key }) => (
											<td
												key={key}
												className="py-2 text-right tabular-nums text-slate-900">
												{row[key] === null
													? "—"
													: numberFormatter.format(row[key])}
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<ChartContainer
						config={chartConfig}
						className="aspect-auto h-[300px] w-full">
						<LineChart
							accessibilityLayer
							data={rows}
							margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
							<CartesianGrid vertical={false} stroke="#e2e8f0" />
							<XAxis
								dataKey="month"
								tickLine={false}
								axisLine={false}
								tickMargin={10}
								minTickGap={8}
								tickFormatter={(value: string) => value.slice(0, 3)}
							/>
							<YAxis
								width={44}
								tickLine={false}
								axisLine={false}
								allowDecimals={false}
								tickFormatter={(value: number) =>
									compactFormatter.format(value)
								}
							/>
							<ChartTooltip
								cursor={{ stroke: "#94a3b8", strokeWidth: 1 }}
								content={<AnalyticsTooltip />}
							/>
							{SERIES.map(({ key, color }) => (
								<Line
									key={key}
									dataKey={key}
									type="monotone"
									stroke={color}
									strokeWidth={2}
									dot={{ r: 4, fill: color, stroke: "#fff", strokeWidth: 2 }}
									activeDot={{ r: 6, stroke: "#fff", strokeWidth: 2 }}
								/>
							))}
						</LineChart>
					</ChartContainer>
				)}
			</div>
		</section>
	);
}

export default AnalyticsChart;
