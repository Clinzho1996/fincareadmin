// components/Hero.js
"use client";

import {
	IconAlertCircle,
	IconArrowDownRight,
	IconArrowUpRight,
	IconCash,
	IconPigMoney,
	IconRefresh,
	IconTrendingUp,
	IconUsers,
} from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";

const currencyFormatter = new Intl.NumberFormat("en-NG", {
	style: "currency",
	currency: "NGN",
});
const numberFormatter = new Intl.NumberFormat("en-NG");

const gridClass = "grid w-full grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4";
const cardClass = "min-w-0 rounded-2xl border border-slate-200 bg-white p-5";

// Show a dash for missing values, so they aren't mistaken for a real zero.
const format = (formatter, value) =>
	value === null || value === undefined ? "—" : formatter.format(value);

const getSubtitle = (count, label) =>
	count === null || count === undefined
		? null
		: `${numberFormatter.format(count)} ${label}`;

// Accepts numbers (5, -2.5) or strings ("+5%", "-2.5%"). Assumes a percentage.
function ChangeBadge({ change }) {
	const value = parseFloat(change);
	if (!Number.isFinite(value)) return null;

	const isUp = value > 0;
	const isDown = value < 0;
	const Icon = isDown ? IconArrowDownRight : IconArrowUpRight;
	const colour = isUp
		? "bg-emerald-50 text-emerald-700"
		: isDown
			? "bg-red-50 text-red-700"
			: "bg-slate-100 text-slate-600";

	return (
		<span
			className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-1 text-xs font-semibold tabular-nums ${colour}`}>
			{(isUp || isDown) && <Icon size={14} aria-hidden="true" />}
			{isUp ? "+" : ""}
			{value}%
		</span>
	);
}

function StatCard({ title, value, change, subtitle, icon: Icon }) {
	return (
		<article className={cardClass}>
			<div className="flex items-center justify-between gap-3">
				<div className="flex min-w-0 items-center gap-3">
					<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
						<Icon size={20} stroke={1.75} aria-hidden="true" />
					</span>
					<h3 className="truncate text-sm font-medium text-slate-600">
						{title}
					</h3>
				</div>
				<ChangeBadge change={change} />
			</div>
			<p className="mt-5 break-words text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
				{value}
			</p>
			<p className="mt-1 min-h-[20px] text-sm text-slate-500">{subtitle}</p>
		</article>
	);
}

function StatsSkeleton() {
	return (
		<div role="status" className={gridClass}>
			<span className="sr-only">Loading analytics</span>
			{[1, 2, 3, 4].map((item) => (
				<div
					key={item}
					aria-hidden="true"
					className={`${cardClass} animate-pulse motion-reduce:animate-none`}>
					<div className="flex items-center gap-3">
						<div className="h-10 w-10 rounded-xl bg-slate-100" />
						<div className="h-4 w-24 rounded bg-slate-100" />
					</div>
					<div className="mt-5 h-8 w-3/4 rounded bg-slate-200" />
					<div className="mt-2 h-4 w-1/2 rounded bg-slate-100" />
				</div>
			))}
		</div>
	);
}

function ErrorBanner({ message, onRetry }) {
	return (
		<div
			role="alert"
			className="flex w-full flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
			<IconAlertCircle size={20} className="shrink-0" aria-hidden="true" />
			<p className="min-w-0 flex-1">{message}</p>
			{onRetry && (
				<button
					type="button"
					onClick={onRetry}
					className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 font-medium hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700">
					<IconRefresh size={16} aria-hidden="true" />
					Try again
				</button>
			)}
		</div>
	);
}

function Hero() {
	const { data: session, status } = useSession();
	const accessToken = session?.accessToken;

	const [analytics, setAnalytics] = useState(null);
	const [hasError, setHasError] = useState(false);
	const [retryCount, setRetryCount] = useState(0);

	useEffect(() => {
		if (status !== "authenticated") return;

		const controller = new AbortController();

		const fetchAnalytics = async () => {
			try {
				setHasError(false);

				const response = await fetch("/api/admin/analytics", {
					headers: { Authorization: `Bearer ${accessToken}` },
					signal: controller.signal,
				});

				if (!response.ok) {
					throw new Error(`Analytics request failed (${response.status})`);
				}

				const result = await response.json();

				if (result.status !== "success" || !result.data) {
					throw new Error(result.error || "Invalid analytics response");
				}

				setAnalytics(result.data);
			} catch (err) {
				if (controller.signal.aborted) return;
				console.error("Error fetching analytics:", err);
				setHasError(true);
			}
		};

		fetchAnalytics();

		return () => controller.abort();
	}, [status, accessToken, retryCount]);

	if (status === "unauthenticated") {
		return <ErrorBanner message="Sign in to view analytics." />;
	}

	const retry = () => {
		setHasError(false);
		setRetryCount((count) => count + 1);
	};

	// First load failed: there's no data to show
	if (hasError && !analytics) {
		return <ErrorBanner message="Couldn't load analytics." onRetry={retry} />;
	}

	if (!analytics) return <StatsSkeleton />;

	const { loans, investment, savings, users } = analytics;

	const stats = [
		{
			title: "Total loans",
			value: format(currencyFormatter, loans?.total),
			change: loans?.change,
			subtitle: getSubtitle(loans?.pending, "pending withdrawals"),
			icon: IconCash,
		},
		{
			title: "Total investment",
			value: format(currencyFormatter, investment?.total),
			change: investment?.change,
			subtitle: getSubtitle(investment?.active, "active auctions"),
			icon: IconTrendingUp,
		},
		{
			title: "Total savings",
			value: format(currencyFormatter, savings?.total),
			change: savings?.change,
			icon: IconPigMoney,
		},
		{
			title: "Total users",
			value: format(numberFormatter, users?.total),
			change: users?.change,
			subtitle: getSubtitle(users?.pending, "pending memberships"),
			icon: IconUsers,
		},
	];

	return (
		<section aria-label="Overview" className="w-full space-y-4 font-inter">
			{/* A refresh failed: keep the last figures, but say they may be old */}
			{hasError && (
				<ErrorBanner
					message="Couldn't refresh analytics. These figures may be out of date."
					onRetry={retry}
				/>
			)}
			<div className={gridClass}>
				{stats.map((stat) => (
					<StatCard key={stat.title} {...stat} />
				))}
			</div>
		</section>
	);
}

export default Hero;
