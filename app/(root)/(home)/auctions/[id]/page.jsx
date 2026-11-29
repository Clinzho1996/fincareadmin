// app/admin/auctions/[id]/page.jsx
"use client";

import HeaderBox from "@/components/HeaderBox";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { useSession } from "next-auth/react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";

const STATUS_STYLES = {
	active: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	completed: "bg-sky-50 text-sky-700 ring-sky-600/20",
	cancelled: "bg-red-50 text-red-700 ring-red-600/20",
	pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
	accepted: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	rejected: "bg-red-50 text-red-700 ring-red-600/20",
	leading: "bg-amber-50 text-amber-800 ring-amber-600/20",
	auction_closed: "bg-slate-100 text-slate-600 ring-slate-500/20",
};

function StatusPill({ status = "unknown" }) {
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

export default function AdminAuctionDetailPage() {
	const params = useParams();
	const { data: session, status } = useSession();
	// FIX: accessToken lives on session, not session.user
	const accessToken = session?.accessToken;
	const auctionId = params.id;

	const [auction, setAuction] = useState(null);
	const [bids, setBids] = useState([]);
	const [statistics, setStatistics] = useState(null);
	const [loading, setLoading] = useState(true);
	const [updating, setUpdating] = useState(false);
	const [activeTab, setActiveTab] = useState("bids");

	useEffect(() => {
		if (auctionId && accessToken && status === "authenticated") {
			fetchAuctionDetails();
		}
	}, [auctionId, accessToken, status]);

	const fetchAuctionDetails = async () => {
		try {
			setLoading(true);
			const response = await fetch(`/api/admin/auctions/${auctionId}/bids`, {
				headers: {
					Authorization: `Bearer ${accessToken}`,
				},
			});

			if (!response.ok) throw new Error("Failed to fetch auction details");

			const data = await response.json();
			setAuction(data.auction);
			setBids(data.bids);
			setStatistics(data.statistics);
		} catch (error) {
			console.error("Error fetching auction details:", error);
			toast.error("Failed to load auction details");
		} finally {
			setLoading(false);
		}
	};

	const handleAcceptBid = async (bidId) => {
		if (!confirm("Are you sure you want to accept this bid?")) return;

		try {
			setUpdating(true);
			const response = await fetch(`/api/admin/auctions/${auctionId}/bids`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({
					action: "accept_bid",
					bidId: bidId,
				}),
			});

			if (!response.ok) throw new Error("Failed to accept bid");

			const result = await response.json();
			toast.success(result.message || "Bid accepted successfully!");
			fetchAuctionDetails();
		} catch (error) {
			console.error("Error accepting bid:", error);
			toast.error("Failed to accept bid");
		} finally {
			setUpdating(false);
		}
	};

	const handleUpdateAuctionStatus = async (newStatus) => {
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
			setAuction({ ...auction, status: newStatus });
		} catch (error) {
			console.error("Error updating auction status:", error);
			toast.error("Failed to update auction status");
		} finally {
			setUpdating(false);
		}
	};

	const formatCurrency = (amount) => {
		return new Intl.NumberFormat("en-NG", {
			style: "currency",
			currency: "NGN",
		}).format(amount);
	};

	if (loading) {
		return (
			<div className="p-6">
				<HeaderBox title="Auction Details" />
				<div className="flex justify-center items-center h-64">
					<p className="text-sm text-slate-600">Loading auction details...</p>
				</div>
			</div>
		);
	}

	if (!auction) {
		return (
			<div className="p-6">
				<HeaderBox title="Auction Details" />
				<div className="flex justify-center items-center h-64">
					<p className="text-sm text-slate-600">Auction not found</p>
				</div>
			</div>
		);
	}

	return (
		<div>
			<HeaderBox title="Auction Details" />

			<div className="grid grid-cols-1 lg:grid-cols-4 gap-6 mt-6 p-6 font-inter">
				{/* Auction Details Card */}
				<Card className="lg:col-span-1 rounded-2xl border border-slate-200 bg-white">
					<CardHeader>
						<CardTitle className="text-base font-semibold text-slate-900">
							Auction Information
						</CardTitle>
					</CardHeader>
					<CardContent className="space-y-4">
						<div>
							<p className="text-sm font-medium text-slate-500">Auction Name</p>
							<p className="text-lg font-semibold text-slate-900">
								{auction.auctionName}
							</p>
						</div>

						<div>
							<p className="text-sm font-medium text-slate-500">
								Reserve Price
							</p>
							<p className="text-lg font-semibold tabular-nums text-slate-900">
								{formatCurrency(auction.reservePrice)}
							</p>
						</div>

						<div>
							<p className="text-sm font-medium text-slate-500">
								Current Highest Bid
							</p>
							<p className="text-lg font-semibold tabular-nums text-slate-900">
								{formatCurrency(auction.currentBid)}
							</p>
							{statistics?.reservePricePercentage && (
								<p className="text-sm text-slate-500">
									({statistics.reservePricePercentage}% of reserve)
								</p>
							)}
						</div>

						<div>
							<p className="text-sm font-medium text-slate-500">Status</p>
							<div className="mt-1 flex items-center gap-2">
								<StatusPill status={auction.status} />
								<Select
									value={auction.status}
									onValueChange={handleUpdateAuctionStatus}
									disabled={updating}>
									<SelectTrigger className="w-36 rounded-xl border-slate-200 text-sm">
										<SelectValue placeholder="Change status" />
									</SelectTrigger>
									<SelectContent className="bg-white">
										<SelectItem value="active">Active</SelectItem>
										<SelectItem value="completed">Completed</SelectItem>
										<SelectItem value="cancelled">Cancelled</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>

						<div>
							<p className="text-sm font-medium text-slate-500">End Date</p>
							<p className="text-lg font-semibold text-slate-900">
								{new Date(auction.endDate).toLocaleDateString()}
							</p>
						</div>

						{statistics && (
							<div className="pt-4 border-t border-slate-200">
								<p className="text-sm font-medium text-slate-500">
									Bidding Stats
								</p>
								<div className="text-sm space-y-1 text-slate-700">
									<p>Total Bids: {statistics.totalBids}</p>
									<p>Unique Bidders: {statistics.uniqueBidders}</p>
									<p>Average Bid: {formatCurrency(statistics.averageBid)}</p>
								</div>
							</div>
						)}
					</CardContent>
				</Card>

				{/* Main Content Area */}
				<Card className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white">
					<CardHeader className="flex flex-row items-center justify-between">
						<CardTitle>
							<div className="flex space-x-2">
								<Button
									variant={activeTab === "bids" ? "default" : "outline"}
									onClick={() => setActiveTab("bids")}
									className="rounded-lg text-sm">
									Bids ({bids.length})
								</Button>
								<Button
									variant={activeTab === "analytics" ? "default" : "outline"}
									onClick={() => setActiveTab("analytics")}
									className="rounded-lg text-sm">
									Analytics
								</Button>
							</div>
						</CardTitle>
						<Button
							onClick={fetchAuctionDetails}
							variant="outline"
							className="rounded-lg border-slate-200 text-sm">
							Refresh
						</Button>
					</CardHeader>

					<CardContent>
						{activeTab === "bids" ? (
							<BidsTable
								bids={bids}
								onAcceptBid={handleAcceptBid}
								updating={updating}
								formatCurrency={formatCurrency}
							/>
						) : (
							<AnalyticsTab
								statistics={statistics}
								formatCurrency={formatCurrency}
							/>
						)}
					</CardContent>
				</Card>
			</div>
		</div>
	);
}

/* ---------- Bids table (unchanged logic, tabler icons) ---------- */

function BidsTable({ bids, onAcceptBid, updating, formatCurrency }) {
	const formatPercentage = (value) => `${value}%`;

	if (bids.length === 0) {
		return (
			<p className="text-center py-4 text-sm text-slate-500">No bids yet</p>
		);
	}

	return (
		<Table>
			<TableHeader>
				<TableRow className="bg-slate-50 hover:bg-slate-50">
					<TableHead className="text-xs font-medium text-slate-500">
						Bidder
					</TableHead>
					<TableHead className="text-xs font-medium text-slate-500">
						Email
					</TableHead>
					<TableHead className="text-xs font-medium text-slate-500">
						Amount
					</TableHead>
					<TableHead className="text-xs font-medium text-slate-500">
						Type
					</TableHead>
					<TableHead className="text-xs font-medium text-slate-500">
						Date
					</TableHead>
					<TableHead className="text-xs font-medium text-slate-500">
						Status
					</TableHead>
					<TableHead className="text-xs font-medium text-slate-500">
						Actions
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{bids.map((bid) => (
					<TableRow key={bid._id} className="hover:bg-slate-50">
						<TableCell className="text-sm text-slate-900">
							{bid.user[0]?.firstName} {bid.user[0]?.lastName}
						</TableCell>
						<TableCell className="text-xs text-slate-500">
							{bid.user[0]?.email}
						</TableCell>
						<TableCell className="font-semibold tabular-nums text-slate-900">
							{formatCurrency(bid.amount)}
							{bid.percentage && (
								<span className="text-sm text-slate-500 ml-2">
									({formatPercentage(bid.percentage)})
								</span>
							)}
						</TableCell>
						<TableCell>
							<span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-700">
								{bid.bidType || "absolute"}
							</span>
						</TableCell>
						<TableCell className="whitespace-nowrap text-xs text-slate-500">
							{new Date(bid.createdAt).toLocaleDateString()}
						</TableCell>
						<TableCell>
							{/* FIX: replaced <Badge variant="success|destructive"> with StatusPill */}
							<StatusPill status={bid.status} />
						</TableCell>
						<TableCell>
							{(bid.status === "pending" || bid.status === "leading") && (
								<Button
									className="h-9 rounded-lg bg-emerald-700 px-3 text-sm font-medium text-white hover:bg-emerald-800"
									size="sm"
									onClick={() => onAcceptBid(bid._id)}
									disabled={updating}>
									Accept
								</Button>
							)}
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}

/* ---------- Analytics tab (unchanged logic) ---------- */

function AnalyticsTab({ statistics, formatCurrency }) {
	const formatPercentage = (value) => `${value}%`;

	if (!statistics) {
		return (
			<p className="text-center py-4 text-sm text-slate-500">
				No analytics data available
			</p>
		);
	}

	return (
		<div className="space-y-6">
			<Card className="rounded-2xl border border-slate-200 bg-white">
				<CardHeader>
					<CardTitle className="text-base font-semibold text-slate-900">
						Bidding Overview
					</CardTitle>
				</CardHeader>
				<CardContent className="grid grid-cols-2 md:grid-cols-4 gap-4">
					<div className="text-center">
						<p className="text-2xl font-bold tabular-nums text-slate-900">
							{statistics.totalBids}
						</p>
						<p className="text-sm text-slate-500">Total Bids</p>
					</div>
					<div className="text-center">
						<p className="text-2xl font-bold tabular-nums text-slate-900">
							{statistics.uniqueBidders}
						</p>
						<p className="text-sm text-slate-500">Unique Bidders</p>
					</div>
					<div className="text-center">
						<p className="text-2xl font-bold tabular-nums text-slate-900">
							{formatCurrency(statistics.averageBid)}
						</p>
						<p className="text-sm text-slate-500">Average Bid</p>
					</div>
					<div className="text-center">
						<p className="text-2xl font-bold tabular-nums text-slate-900">
							{formatCurrency(statistics.medianBid)}
						</p>
						<p className="text-sm text-slate-500">Median Bid</p>
					</div>
				</CardContent>
			</Card>

			{statistics.percentageAnalysis &&
				statistics.percentageAnalysis.percentageBidStats && (
					<Card className="rounded-2xl border border-slate-200 bg-white">
						<CardHeader>
							<CardTitle className="text-base font-semibold text-slate-900">
								Percentage Bidding Analysis
							</CardTitle>
						</CardHeader>
						<CardContent>
							<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
								<div>
									<h4 className="font-semibold mb-3 text-slate-900">
										Percentage vs Absolute Bids
									</h4>
									<div className="space-y-2 text-sm text-slate-700">
										<p>
											Percentage Bids:{" "}
											{statistics.percentageAnalysis.totalPercentageBids}
										</p>
										<p>
											Average Percentage:{" "}
											{formatPercentage(
												statistics.percentageAnalysis.percentageBidStats
													.averagePercentage,
											)}
										</p>
										<p>
											Average Value:{" "}
											{formatCurrency(
												statistics.percentageAnalysis.percentageBidStats
													.averageValue,
											)}
										</p>
									</div>
								</div>
								<div>
									<h4 className="font-semibold mb-3 text-slate-900">
										Comparison
									</h4>
									<div className="space-y-2 text-sm text-slate-700">
										<p>
											Percentage bids are{" "}
											{Math.abs(
												statistics.percentageAnalysis.conversionComparison
													.percentageDifference,
											)}
											%
											{statistics.percentageAnalysis.conversionComparison
												.percentageDifference > 0
												? " higher"
												: " lower"}{" "}
											than absolute bids
										</p>
									</div>
								</div>
							</div>
						</CardContent>
					</Card>
				)}

			{statistics.averageByMembership &&
				Object.keys(statistics.averageByMembership).length > 0 && (
					<Card className="rounded-2xl border border-slate-200 bg-white">
						<CardHeader>
							<CardTitle className="text-base font-semibold text-slate-900">
								Bidding by Membership Level
							</CardTitle>
						</CardHeader>
						<CardContent>
							<div className="grid grid-cols-2 md:grid-cols-4 gap-4">
								{Object.entries(statistics.averageByMembership).map(
									([level, amount]) => (
										<div key={level} className="text-center">
											<p className="text-lg font-bold tabular-nums text-slate-900">
												{formatCurrency(amount)}
											</p>
											<p className="text-sm text-slate-500 capitalize">
												{level}
											</p>
										</div>
									),
								)}
							</div>
						</CardContent>
					</Card>
				)}
		</div>
	);
}
