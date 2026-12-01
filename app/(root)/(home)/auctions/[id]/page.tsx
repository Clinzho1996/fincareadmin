// app/admin/auctions/[id]/page.tsx
"use client";

import HeaderBox from "@/components/HeaderBox";
import {
	IconArrowLeft,
	IconChartBar,
	IconCheck,
	IconGavel,
	IconLoader2,
	IconRefresh,
	IconUsers,
} from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";

/* ---------- Types ---------- */

interface Auction {
	_id: string;
	auctionName?: string;
	title?: string;
	investmentName?: string;
	description?: string;
	reservePrice?: number;
	currentBid?: number;
	status?: string;
	startDate?: string;
	endDate?: string;
	createdAt?: string;
	updatedAt?: string;
}

interface BidUser {
	_id?: string;
	firstName?: string;
	lastName?: string;
	email?: string;
	membershipLevel?: string;
}

interface Bid {
	_id: string;
	amount: number;
	status: string;
	createdAt: string;
	bidType?: string;
	percentage?: number;
	user?: BidUser[];
}

interface Statistics {
	totalBids?: number;
	uniqueBidders?: number;
	userHighestBid?: number;
	userBidCount?: number;
	reservePriceMet?: boolean;
	reservePricePercentage?: number;
	averageBid?: number;
	medianBid?: number;
	averageByMembership?: Record<string, number>;
}

interface DerivedAnalytics {
	averageBid: number;
	medianBid: number;
	totalBids: number;
	totalPercentageBids: number;
	averagePercentage: number;
	averagePercentageValue: number;
	averageAbsoluteValue: number;
}

/* ---------- Design tokens ---------- */

const cardClass = "rounded-2xl border border-slate-200 bg-white";

const buttonBase =
	"inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-50";

const primaryButton = `${buttonBase} h-10 bg-primary-1 px-4 font-semibold text-white enabled:hover:brightness-110`;
const secondaryButton = `${buttonBase} h-9 border border-slate-200 bg-white px-3 text-slate-700 enabled:hover:bg-slate-50`;
const successButton = `${buttonBase} h-9 bg-emerald-700 px-3 text-white enabled:hover:bg-emerald-800`;

const STATUS_STYLES: Record<string, string> = {
	active: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	completed: "bg-sky-50 text-sky-700 ring-sky-600/20",
	cancelled: "bg-red-50 text-red-700 ring-red-600/20",
	pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
	accepted: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	rejected: "bg-red-50 text-red-700 ring-red-600/20",
	leading: "bg-amber-50 text-amber-800 ring-amber-600/20",
	auction_closed: "bg-slate-100 text-slate-600 ring-slate-500/20",
};

/* ---------- Formatters ---------- */

const currencyFormatter = new Intl.NumberFormat("en-NG", {
	style: "currency",
	currency: "NGN",
});

const formatCurrency = (value: string | number | null | undefined): string => {
	if (value === null || value === undefined) return "—";
	const n = Number(value);
	return Number.isFinite(n) ? currencyFormatter.format(n) : "—";
};

const formatDate = (value: string | Date | null | undefined): string => {
	if (!value) return "—";
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
};

const formatPercent = (value: string | number | null | undefined): string => {
	if (value === null || value === undefined) return "—";
	const n = Number(value);
	return Number.isFinite(n) ? `${n}%` : "—";
};

/* ---------- Small components ---------- */

function StatusPill({ status = "unknown" }: { status?: string }) {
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

/* ---------- Page ---------- */

export default function AdminAuctionDetailPage() {
	const params = useParams();
	const { data: session, status } = useSession();
	const accessToken = (session as { accessToken?: string } | null)?.accessToken;
	const auctionId =
		typeof params?.id === "string"
			? params.id
			: Array.isArray(params?.id)
				? params.id[0]
				: undefined;

	const [auction, setAuction] = useState<Auction | null>(null);
	const [bids, setBids] = useState<Bid[]>([]);
	const [statistics, setStatistics] = useState<Statistics | null>(null);
	const [loading, setLoading] = useState(true);
	const [updating, setUpdating] = useState(false);
	const [activeTab, setActiveTab] = useState<"bids" | "analytics">("bids");

	useEffect(() => {
		if (auctionId && accessToken && status === "authenticated") {
			fetchAuctionDetails();
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [auctionId, accessToken, status]);

	const fetchAuctionDetails = async () => {
		try {
			setLoading(true);
			const response = await fetch(`/api/auctions/${auctionId}/bids`, {
				headers: { Authorization: `Bearer ${accessToken}` },
				cache: "no-store",
			});

			if (!response.ok) throw new Error("Failed to fetch auction details");

			const data = (await response.json()) as {
				auction: Auction;
				bids?: Bid[];
				statistics?: Statistics;
			};

			setAuction(data.auction ?? null);
			setBids(data.bids ?? []);
			setStatistics(data.statistics ?? null);
		} catch (error) {
			console.error("Error fetching auction details:", error);
			toast.error("Failed to load auction details");
		} finally {
			setLoading(false);
		}
	};

	const handleAcceptBid = async (bidId: string) => {
		try {
			setUpdating(true);
			const response = await fetch(`/api/admin/auctions/${auctionId}/bids`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({ action: "accept_bid", bidId }),
			});

			if (!response.ok) {
				const body = (await response.json().catch(() => ({}))) as {
					error?: string;
				};
				throw new Error(body.error || "Failed to accept bid");
			}

			const result = (await response.json()) as { message?: string };
			toast.success(result.message || "Bid accepted successfully!");
			await fetchAuctionDetails();
		} catch (error) {
			console.error("Error accepting bid:", error);
			toast.error((error as Error).message || "Failed to accept bid");
		} finally {
			setUpdating(false);
		}
	};

	const handleUpdateAuctionStatus = async (newStatus: string) => {
		try {
			setUpdating(true);
			const response = await fetch(`/api/admin/auctions/${auctionId}`, {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({ status: newStatus }),
			});

			if (!response.ok) throw new Error("Failed to update auction status");

			toast.success("Auction status updated successfully!");
			setAuction((prev) => (prev ? { ...prev, status: newStatus } : prev));
		} catch (error) {
			console.error("Error updating auction status:", error);
			toast.error("Failed to update auction status");
		} finally {
			setUpdating(false);
		}
	};

	/* ---------- Derived analytics ---------- */

	const derivedAnalytics = useMemo<DerivedAnalytics | null>(() => {
		if (!bids || bids.length === 0) return null;

		const amounts = bids
			.map((b) => Number(b.amount))
			.filter((n) => Number.isFinite(n))
			.sort((a, b) => a - b);

		if (amounts.length === 0) return null;

		const total = amounts.reduce((s, n) => s + n, 0);
		const average = total / amounts.length;

		const mid = Math.floor(amounts.length / 2);
		const median =
			amounts.length % 2 !== 0
				? amounts[mid]
				: (amounts[mid - 1] + amounts[mid]) / 2;

		const percentageBids = bids.filter(
			(b) => b.bidType === "percentage" && typeof b.percentage === "number",
		);
		const absoluteBids = bids.filter(
			(b) => !b.bidType || b.bidType === "absolute",
		);

		const avgPct =
			percentageBids.length > 0
				? percentageBids.reduce((s, b) => s + Number(b.percentage), 0) /
					percentageBids.length
				: 0;

		const avgPctValue =
			percentageBids.length > 0
				? percentageBids.reduce((s, b) => s + Number(b.amount), 0) /
					percentageBids.length
				: 0;

		const avgAbsValue =
			absoluteBids.length > 0
				? absoluteBids.reduce((s, b) => s + Number(b.amount), 0) /
					absoluteBids.length
				: 0;

		return {
			averageBid: average,
			medianBid: median,
			totalBids: bids.length,
			totalPercentageBids: percentageBids.length,
			averagePercentage: avgPct,
			averagePercentageValue: avgPctValue,
			averageAbsoluteValue: avgAbsValue,
		};
	}, [bids]);

	/* ---------- Loading / empty ---------- */

	if (loading) {
		return (
			<>
				<HeaderBox title="Auction details" />
				<div className="flex h-64 items-center justify-center">
					<IconLoader2 className="animate-spin text-[#126aa1]" />
					<span className="sr-only">Loading auction</span>
				</div>
			</>
		);
	}

	if (!auction) {
		return (
			<>
				<HeaderBox title="Auction details" />
				<div className="p-4 font-inter sm:p-6">
					<p className="text-sm text-slate-600">Auction not found.</p>
				</div>
			</>
		);
	}

	/* ---------- Render ---------- */

	return (
		<>
			<HeaderBox title="Auction details" />
			<div className="space-y-5 p-4 font-inter sm:p-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<Link
						href="/admin/auctions"
						className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
						<IconArrowLeft size={16} aria-hidden="true" />
						All auctions
					</Link>
					<div className="flex flex-wrap items-center gap-2">
						<button
							type="button"
							onClick={fetchAuctionDetails}
							disabled={loading}
							className={secondaryButton}>
							<IconRefresh
								size={16}
								aria-hidden="true"
								className={loading ? "animate-spin" : ""}
							/>
							Refresh
						</button>
					</div>
				</div>

				{/* Profile banner */}
				<section className={`${cardClass} overflow-hidden`}>
					<div className="flex flex-wrap items-center gap-4 p-5">
						<span
							aria-hidden="true"
							className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-1 text-white">
							<IconGavel size={24} />
						</span>
						<div className="min-w-0 flex-1">
							<h2 className="text-xl font-semibold capitalize tracking-tight text-slate-900">
								{auction.auctionName || "Untitled auction"}
							</h2>
							<p className="break-words text-sm text-slate-500">
								{auction.investmentName || auction.title || "—"}
								{auction.description && ` — ${auction.description}`}
							</p>
						</div>
						<StatusPill status={auction.status} />
					</div>

					<dl className="grid grid-cols-1 gap-px border-t border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-4">
						{(
							[
								["Reserve price", formatCurrency(auction.reservePrice)],
								["Current bid", formatCurrency(auction.currentBid)],
								["Bids", statistics?.totalBids ?? bids.length],
								["Ends", formatDate(auction.endDate)],
							] as [string, ReactNode][]
						).map(([label, value]) => (
							<div key={label} className="bg-white p-5">
								<dt className="text-sm text-slate-500">{label}</dt>
								<dd className="mt-1 break-words text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
									{value}
								</dd>
							</div>
						))}
					</dl>
				</section>

				{/* Status actions */}
				<section className={`${cardClass} p-5`}>
					<h2 className="mb-3 text-base font-semibold text-slate-900">
						Status
					</h2>
					<div className="flex flex-wrap gap-2">
						{(["active", "completed", "cancelled"] as const).map((s) => (
							<button
								key={s}
								type="button"
								disabled={updating || auction.status === s}
								onClick={() => handleUpdateAuctionStatus(s)}
								className={
									auction.status === s
										? `${secondaryButton} opacity-60`
										: secondaryButton
								}>
								{auction.status === s ? `Currently ${s}` : `Mark as ${s}`}
							</button>
						))}
					</div>
				</section>

				{/* Tabs */}
				<section className={`${cardClass} p-5`}>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex gap-1 overflow-x-auto border-b border-slate-200">
							{(
								[
									{
										key: "bids",
										label: `Bids (${bids.length})`,
										icon: <IconUsers size={16} />,
									},
									{
										key: "analytics",
										label: "Analytics",
										icon: <IconChartBar size={16} />,
									},
								] as const
							).map(({ key, label, icon }) => (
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
									{icon}
									{label}
								</button>
							))}
						</div>
					</div>

					<div className="mt-4">
						{activeTab === "bids" ? (
							<BidsTable
								bids={bids}
								onAcceptBid={handleAcceptBid}
								updating={updating}
							/>
						) : (
							<AnalyticsTab
								statistics={statistics}
								derived={derivedAnalytics}
							/>
						)}
					</div>
				</section>

				{/* Side info */}
				<div className="grid gap-5 lg:grid-cols-2">
					<InfoCard
						title="Auction"
						icon={<IconGavel size={18} />}
						items={[
							["Auction name", auction.auctionName ?? "—"],
							["Investment", auction.investmentName || auction.title || "—"],
							["Description", auction.description ?? "—"],
							["Status", <StatusPill key="s" status={auction.status} />],
						]}
					/>
					<InfoCard
						title="Bidding stats"
						items={[
							["Total bids", statistics?.totalBids ?? bids.length],
							["Unique bidders", statistics?.uniqueBidders ?? "—"],
							[
								"Average bid",
								formatCurrency(
									derivedAnalytics?.averageBid ?? statistics?.averageBid,
								),
							],
							[
								"Median bid",
								formatCurrency(
									derivedAnalytics?.medianBid ?? statistics?.medianBid,
								),
							],
							["Reserve met", statistics?.reservePriceMet ? "Yes" : "No"],
						]}
					/>
				</div>
			</div>
		</>
	);
}

/* ---------- Bids table ---------- */

function BidsTable({
	bids,
	onAcceptBid,
	updating,
}: {
	bids: Bid[];
	onAcceptBid: (bidId: string) => void;
	updating: boolean;
}) {
	if (bids.length === 0) {
		return (
			<div className="rounded-xl border border-slate-200 p-10 text-center">
				<p className="text-sm font-medium text-slate-900">No bids yet</p>
				<p className="mt-1 text-sm text-slate-500">
					Bids will appear here once members start bidding.
				</p>
			</div>
		);
	}

	return (
		<div className="overflow-hidden rounded-xl border border-slate-200">
			<table className="w-full text-sm">
				<thead className="bg-slate-50 text-xs text-slate-500">
					<tr>
						{["Bidder", "Email", "Amount", "Type", "Date", "Status", ""].map(
							(h) => (
								<th
									key={h || "actions"}
									scope="col"
									className={`whitespace-nowrap px-4 py-3 font-medium ${
										h === "" ? "text-right" : "text-left"
									}`}>
									{h || <span className="sr-only">Actions</span>}
								</th>
							),
						)}
					</tr>
				</thead>
				<tbody className="divide-y divide-slate-100">
					{bids.map((bid) => {
						const user = bid.user?.[0];
						const isPending =
							bid.status === "pending" || bid.status === "leading";

						return (
							<tr key={bid._id} className="hover:bg-slate-50">
								<td className="px-4 py-3 font-medium text-slate-900">
									{user
										? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() ||
											"Unnamed"
										: "—"}
								</td>
								<td className="px-4 py-3 text-xs text-slate-500">
									{user?.email || "—"}
								</td>
								<td className="px-4 py-3 font-semibold tabular-nums text-slate-900">
									{formatCurrency(bid.amount)}
									{typeof bid.percentage === "number" ? (
										<span className="ml-2 text-xs font-normal text-slate-500">
											({formatPercent(bid.percentage)})
										</span>
									) : null}
								</td>
								<td className="px-4 py-3">
									<span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-700">
										{bid.bidType || "absolute"}
									</span>
								</td>
								<td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
									{formatDate(bid.createdAt)}
								</td>
								<td className="px-4 py-3">
									<StatusPill status={bid.status} />
								</td>
								<td className="px-4 py-3 text-right">
									{isPending ? (
										<button
											type="button"
											disabled={updating}
											onClick={() => onAcceptBid(bid._id)}
											className={successButton}>
											<IconCheck size={16} aria-hidden="true" />
											Accept
										</button>
									) : (
										<span className="text-xs text-slate-400">—</span>
									)}
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}

/* ---------- Analytics tab ---------- */

function AnalyticsTab({
	statistics,
	derived,
}: {
	statistics: Statistics | null;
	derived: DerivedAnalytics | null;
}) {
	const hasData =
		(statistics?.totalBids ?? 0) > 0 || (derived?.totalBids ?? 0) > 0;

	if (!hasData) {
		return (
			<div className="rounded-xl border border-slate-200 p-10 text-center">
				<p className="text-sm font-medium text-slate-900">
					No analytics available
				</p>
				<p className="mt-1 text-sm text-slate-500">
					Analytics appear once bids are placed.
				</p>
			</div>
		);
	}

	const average = derived?.averageBid ?? statistics?.averageBid;
	const median = derived?.medianBid ?? statistics?.medianBid;
	const totalBids = statistics?.totalBids ?? derived?.totalBids ?? 0;
	const uniqueBidders = statistics?.uniqueBidders ?? "—";

	return (
		<div className="space-y-5">
			<div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
				{(
					[
						["Total bids", totalBids],
						["Unique bidders", uniqueBidders],
						["Average bid", formatCurrency(average)],
						["Median bid", formatCurrency(median)],
					] as [string, ReactNode][]
				).map(([label, value]) => (
					<div key={label} className={`${cardClass} p-5`}>
						<dt className="text-sm text-slate-500">{label}</dt>
						<dd className="mt-1 break-words text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
							{value}
						</dd>
					</div>
				))}
			</div>

			{derived && derived.totalPercentageBids > 0 && (
				<section className={`${cardClass} p-5`}>
					<h3 className="mb-1 text-base font-semibold text-slate-900">
						Percentage bidding
					</h3>
					<DetailList
						items={[
							["Percentage bids", derived.totalPercentageBids],
							[
								"Average percentage",
								formatPercent(Math.round(derived.averagePercentage * 10) / 10),
							],
							["Average value", formatCurrency(derived.averagePercentageValue)],
							[
								"vs absolute bids",
								derived.averageAbsoluteValue > 0
									? `${Math.abs(
											Math.round(
												((derived.averagePercentageValue -
													derived.averageAbsoluteValue) /
													derived.averageAbsoluteValue) *
													1000,
											) / 10,
										)}% ${
											derived.averagePercentageValue >
											derived.averageAbsoluteValue
												? "higher"
												: "lower"
										}`
									: "—",
							],
						]}
					/>
				</section>
			)}

			{statistics?.averageByMembership &&
				Object.keys(statistics.averageByMembership).length > 0 && (
					<section className={`${cardClass} p-5`}>
						<h3 className="mb-3 text-base font-semibold text-slate-900">
							Bidding by membership level
						</h3>
						<div className="grid grid-cols-2 gap-4 md:grid-cols-4">
							{Object.entries(statistics.averageByMembership).map(
								([level, amount]) => (
									<div key={level} className="rounded-xl bg-slate-50 p-3">
										<p className="text-lg font-semibold tabular-nums text-slate-900">
											{formatCurrency(amount)}
										</p>
										<p className="text-xs capitalize text-slate-500">{level}</p>
									</div>
								),
							)}
						</div>
					</section>
				)}
		</div>
	);
}
