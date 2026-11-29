// app/admin/analytics/savings/page.jsx
"use client";

import HeaderBox from "@/components/HeaderBox";
import { Badge } from "@/components/ui/badge";
import {
	IconAlertCircle,
	IconAward,
	IconCalendar,
	IconChartBar,
	IconCurrencyDollar,
	IconLoader2,
	IconRefresh,
	IconSearch,
	IconTarget,
	IconTrendingUp,
	IconUsers,
	IconX,
} from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import { useEffect, useMemo, useState } from "react";

/* ---------- Types ---------- */

interface TopSaver {
	_id: string;
	userId: string;
	totalSavingsAmount: number;
	savingsCount: number;
	lastSavingsDate: string;
	firstSavingsDate: string;
	savingsIds: string[];
	userDetails?: {
		firstName: string;
		lastName: string;
		otherName: string;
		email: string;
		phone: string;
		savingsBalance: number;
		totalSavings: number;
		membershipLevel: string;
		membershipStatus: string;
	};
}

interface Statistics {
	totalSavingsVolume: number;
	totalTransactions: number;
	averageSavings: number;
	uniqueSaversCount: number;
}

/* ---------- Design tokens ---------- */

const CARD = "rounded-2xl border border-slate-200 bg-white";

const inputClass =
	"h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#126aa1] focus:ring-4 focus:ring-[#126aa1]/10";

const buttonBase =
	"inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-50";

const primaryButton = `${buttonBase} h-11 bg-primary-1 px-4 font-semibold text-white enabled:hover:brightness-110`;
const secondaryButton = `${buttonBase} h-9 border border-slate-200 bg-white px-3 text-slate-700 enabled:hover:bg-slate-50`;

const STATUS_STYLES: Record<string, string> = {
	approved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
	suspended: "bg-red-50 text-red-700 ring-red-600/20",
	bronze: "bg-amber-50 text-amber-800 ring-amber-600/20",
	silver: "bg-slate-100 text-slate-600 ring-slate-500/20",
	gold: "bg-yellow-50 text-yellow-800 ring-yellow-600/20",
	platinum: "bg-sky-50 text-sky-700 ring-sky-600/20",
};

function StatusBadge({ status = "none" }: { status?: string }) {
	return (
		<span
			className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${
				STATUS_STYLES[status?.toLowerCase()] ||
				"bg-slate-100 text-slate-600 ring-slate-500/20"
			}`}>
			<span
				aria-hidden="true"
				className="h-1.5 w-1.5 rounded-full bg-current"
			/>
			{status}
		</span>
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
	});
};

/* ---------- Page ---------- */

export default function ExtraSavingsAnalyticsPage() {
	const { data: session } = useSession();
	const accessToken = (session as { accessToken?: string } | null)?.accessToken;

	const [topSavers, setTopSavers] = useState<TopSaver[]>([]);
	const [statistics, setStatistics] = useState<Statistics | null>(null);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [filters, setFilters] = useState({
		period: "month",
		limit: 20,
		page: 1,
	});
	const [searchTerm, setSearchTerm] = useState("");

	const fetchTopSavers = async () => {
		if (!accessToken) return;

		try {
			setLoading(true);
			setError(null);

			const queryParams = new URLSearchParams({
				period: filters.period,
				limit: filters.limit.toString(),
				page: filters.page.toString(),
			});

			const res = await fetch(
				`/api/admin/analytics/top-savers?${queryParams}`,
				{
					method: "GET",
					headers: { Authorization: `Bearer ${accessToken}` },
					cache: "no-store",
				},
			);

			if (!res.ok) throw new Error(`Request failed (${res.status})`);

			const data = await res.json();

			if (data.status === "success") {
				setTopSavers(data.data?.topSavers || []);
				setStatistics(data.data?.statistics || null);
			} else {
				throw new Error(data.error || "Invalid response");
			}
		} catch (err) {
			console.error("Error fetching top savers:", (err as Error).message);
			setError("Couldn't load savings analytics.");
			setTopSavers([]);
			setStatistics(null);
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	};

	useEffect(() => {
		if (accessToken) fetchTopSavers();
	}, [accessToken, filters]);

	const handleRefresh = () => {
		setRefreshing(true);
		fetchTopSavers();
	};

	const handlePeriodChange = (period: string) => {
		setFilters((prev) => ({ ...prev, period, page: 1 }));
	};

	const handleLimitChange = (limit: number) => {
		setFilters((prev) => ({ ...prev, limit, page: 1 }));
	};

	/* ---------- Filtering ---------- */

	const displaySavers = useMemo(() => {
		const trimmed = searchTerm.trim();
		if (!trimmed) return topSavers.filter((s) => s.totalSavingsAmount > 0);

		const q = trimmed.toLowerCase();
		return topSavers.filter((saver) => {
			if (!saver.userDetails) return false;
			const u = saver.userDetails;
			return (
				u.firstName?.toLowerCase().includes(q) ||
				u.lastName?.toLowerCase().includes(q) ||
				u.email?.toLowerCase().includes(q) ||
				u.phone?.includes(trimmed)
			);
		});
	}, [topSavers, searchTerm]);

	/* ---------- Loading / error ---------- */

	if (loading && topSavers.length === 0) {
		return (
			<>
				<HeaderBox title="Extra savings analytics" />
				<div className="flex h-64 items-center justify-center">
					<IconLoader2 className="animate-spin text-[#126aa1]" />
					<span className="sr-only">Loading analytics</span>
				</div>
			</>
		);
	}

	/* ---------- Render ---------- */

	return (
		<>
			<HeaderBox title="Extra savings analytics" />
			<div className="space-y-5 p-4 font-inter sm:p-6">
				{error && <ErrorBanner message={error} onRetry={fetchTopSavers} />}

				{/* Filters toolbar */}
				<div className={CARD}>
					<div className="flex flex-col gap-3 border-b border-slate-200 p-4">
						<div>
							<h2 className="text-base font-semibold text-slate-900">
								Filters
							</h2>
							<p className="mt-0.5 text-sm text-slate-500">
								Adjust the analysis window and result set
							</p>
						</div>

						<div className="flex w-full items-center gap-2 lg:ml-auto">
							<select
								aria-label="Time period"
								className={inputClass}
								value={filters.period}
								onChange={(e) => handlePeriodChange(e.target.value)}>
								<option value="day">Today</option>
								<option value="week">This week</option>
								<option value="month">This month</option>
								<option value="year">This year</option>
								<option value="all">All time</option>
							</select>

							<select
								aria-label="Results limit"
								className={inputClass}
								value={filters.limit.toString()}
								onChange={(e) => handleLimitChange(parseInt(e.target.value))}>
								<option value="10">Top 10</option>
								<option value="20">Top 20</option>
								<option value="50">Top 50</option>
								<option value="100">Top 100</option>
							</select>

							<div className="flex h-11 w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 transition focus-within:border-[#126aa1] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#126aa1]/10 sm:w-64">
								<IconSearch
									size={18}
									aria-hidden="true"
									className="shrink-0 text-slate-400"
								/>
								<input
									type="text"
									inputMode="search"
									aria-label="Search savers"
									placeholder="Search name, email or phone"
									value={searchTerm}
									onChange={(e) => setSearchTerm(e.target.value)}
									className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-slate-900 shadow-none outline-none ring-0 placeholder:text-slate-400 focus:ring-0"
								/>
								{searchTerm && (
									<button
										type="button"
										aria-label="Clear search"
										onClick={() => setSearchTerm("")}
										className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700">
										<IconX size={15} />
									</button>
								)}
							</div>

							<button
								onClick={handleRefresh}
								disabled={refreshing}
								className={primaryButton}>
								<IconRefresh
									size={16}
									aria-hidden="true"
									className={refreshing ? "animate-spin" : ""}
								/>
								Refresh
							</button>
						</div>
					</div>
				</div>

				{/* Statistics tiles */}
				{statistics && (
					<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
						{[
							{
								label: "Total savings volume",
								value: formatCurrency(statistics.totalSavingsVolume),
								hint: `Across ${statistics.totalTransactions} transactions`,
								icon: <IconCurrencyDollar size={18} />,
							},
							{
								label: "Active savers",
								value: statistics.uniqueSaversCount,
								hint: "Unique members saving",
								icon: <IconUsers size={18} />,
							},
							{
								label: "Average savings",
								value: formatCurrency(statistics.averageSavings),
								hint: "Per transaction",
								icon: <IconChartBar size={18} />,
							},
							{
								label: "Period",
								value: <span className="capitalize">{filters.period}</span>,
								hint: "Analysis window",
								icon: <IconCalendar size={18} />,
							},
						].map(({ label, value, hint, icon }) => (
							<div key={label} className={`${CARD} p-5`}>
								<div className="flex items-start justify-between">
									<div>
										<dt className="text-sm text-slate-500">{label}</dt>
										<dd className="mt-1 break-words text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
											{value}
										</dd>
									</div>
									<span
										aria-hidden="true"
										className="rounded-lg bg-slate-100 p-2 text-slate-500">
										{icon}
									</span>
								</div>
								<p className="mt-1 text-xs text-slate-400">{hint}</p>
							</div>
						))}
					</div>
				)}

				{/* Top savers table */}
				<div className={CARD}>
					<div className="flex flex-col gap-2 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
								<IconAward size={18} />
								Top savers ranking
							</h2>
							<p className="mt-0.5 text-sm text-slate-500">
								Members ranked by savings activity in the selected period
							</p>
						</div>
						<Badge
							variant="secondary"
							className="w-fit rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
							{displaySavers.length}{" "}
							{displaySavers.length === 1 ? "saver" : "savers"}
						</Badge>
					</div>

					<div className="overflow-x-auto p-4">
						{displaySavers.length === 0 ? (
							<div className="rounded-xl border border-slate-200 p-10 text-center">
								<IconTarget
									className="mx-auto text-slate-400"
									size={36}
									aria-hidden="true"
								/>
								<p className="mt-2 text-sm font-medium text-slate-900">
									{topSavers.length === 0
										? "No savings data"
										: "No matching savers"}
								</p>
								<p className="mt-1 text-sm text-slate-500">
									{topSavers.length === 0
										? "No savings were recorded for this period."
										: "Try a different search term."}
								</p>
							</div>
						) : (
							<>
								<p className="mb-3 text-sm text-slate-500">
									Showing{" "}
									<span className="font-medium text-slate-900">
										{displaySavers.length}
									</span>{" "}
									of{" "}
									<span className="font-medium text-slate-900">
										{topSavers.length}
									</span>{" "}
									savers
									{searchTerm && " (filtered by search)"}
								</p>

								<div className="overflow-hidden rounded-xl border border-slate-200">
									<table className="w-full text-sm">
										<thead className="bg-slate-50 text-xs text-slate-500">
											<tr>
												{[
													"Rank",
													"Member",
													"Contact",
													"Membership",
													"Total savings",
													"Transactions",
													"Last activity",
													"Current balance",
												].map((heading) => (
													<th
														key={heading}
														scope="col"
														className="whitespace-nowrap px-4 py-3 text-left font-medium">
														{heading}
													</th>
												))}
											</tr>
										</thead>
										<tbody className="divide-y divide-slate-100">
											{displaySavers.map((saver, index) => (
												<tr
													key={saver._id || saver.userId}
													className="hover:bg-slate-50">
													<td className="px-4 py-3">
														<div className="flex items-center gap-2">
															{index === 0 && (
																<IconAward
																	size={16}
																	className="text-yellow-500"
																	aria-hidden="true"
																/>
															)}
															{index === 1 && (
																<IconAward
																	size={16}
																	className="text-slate-400"
																	aria-hidden="true"
																/>
															)}
															{index === 2 && (
																<IconAward
																	size={16}
																	className="text-amber-600"
																	aria-hidden="true"
																/>
															)}
															<span className="font-medium tabular-nums text-slate-900">
																#{index + 1}
															</span>
														</div>
													</td>
													<td className="px-4 py-3">
														<div className="font-medium text-slate-900">
															{saver.userDetails
																? `${saver.userDetails.firstName ?? ""} ${saver.userDetails.lastName ?? ""}`.trim() ||
																	"Unnamed"
																: `User #${index + 1}`}
														</div>
														<div className="text-xs text-slate-500">
															{saver.userDetails?.otherName ||
																"Details unavailable"}
														</div>
													</td>
													<td className="px-4 py-3">
														<div className="text-xs text-slate-700">
															{saver.userDetails?.email || "N/A"}
														</div>
														<div className="text-xs text-slate-400">
															{saver.userDetails?.phone || "N/A"}
														</div>
													</td>
													<td className="px-4 py-3">
														<StatusBadge
															status={
																saver.userDetails?.membershipStatus || "unknown"
															}
														/>
													</td>
													<td className="px-4 py-3 font-semibold tabular-nums text-slate-900">
														{formatCurrency(saver.totalSavingsAmount)}
													</td>
													<td className="px-4 py-3">
														<span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium tabular-nums text-slate-700">
															{saver.savingsCount}
														</span>
													</td>
													<td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
														{formatDate(saver.lastSavingsDate)}
													</td>
													<td className="px-4 py-3 font-medium tabular-nums text-slate-700">
														{formatCurrency(
															saver.userDetails?.savingsBalance || 0,
														)}
													</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							</>
						)}
					</div>
				</div>

				{/* Insights */}
				<div className={CARD}>
					<div className="border-b border-slate-200 p-4">
						<h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
							<IconTrendingUp size={18} />
							Savings insights
						</h2>
						<p className="mt-0.5 text-sm text-slate-500">
							Highlights and suggestions based on the current ranking
						</p>
					</div>
					<div className="grid gap-6 p-4 md:grid-cols-2">
						<div>
							<h3 className="mb-3 text-sm font-semibold text-slate-900">
								Top performing segments
							</h3>
							<dl className="divide-y divide-slate-100">
								{[
									[
										"Highest single saver",
										topSavers.length > 0
											? formatCurrency(topSavers[0].totalSavingsAmount)
											: "N/A",
									],
									[
										"Most active saver",
										topSavers.length > 0
											? `${topSavers[0].savingsCount} transactions`
											: "N/A",
									],
									[
										"Average per saver",
										statistics && statistics.uniqueSaversCount > 0
											? formatCurrency(
													statistics.totalSavingsVolume /
														statistics.uniqueSaversCount,
												)
											: "N/A",
									],
								].map(([label, value]) => (
									<div
										key={label}
										className="flex justify-between gap-4 py-3 text-sm">
										<dt className="text-slate-500">{label}</dt>
										<dd className="font-medium tabular-nums text-slate-900">
											{value}
										</dd>
									</div>
								))}
							</dl>
						</div>

						<div>
							<h3 className="mb-3 text-sm font-semibold text-slate-900">
								Encouragement strategies
							</h3>
							<ul className="space-y-2 text-sm text-slate-700">
								{[
									"Send congratulatory messages to top 10 savers",
									"Create savings challenges for lower-ranked members",
									"Offer bonus interest for consistent savers",
									"Share success stories in newsletters",
								].map((item) => (
									<li
										key={item}
										className="flex gap-2 rounded-lg bg-slate-50 px-3 py-2">
										<span aria-hidden="true" className="text-slate-400">
											•
										</span>
										{item}
									</li>
								))}
							</ul>
						</div>
					</div>
				</div>
			</div>
		</>
	);
}
