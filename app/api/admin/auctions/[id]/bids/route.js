// app/api/admin/auctions/[id]/bids/route.js
export const dynamic = "force-dynamic";

import { authenticate } from "@/lib/middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

/* ---------- Accept bid ---------- */

async function acceptBid(db, auctionId, bidId, userId) {
	const auctionObjectId = new ObjectId(auctionId);
	const bidObjectId = new ObjectId(bidId);

	const bid = await db.collection("bids").findOne({
		_id: bidObjectId,
		auctionId: auctionObjectId,
	});

	if (!bid) {
		return NextResponse.json({ error: "Bid not found" }, { status: 404 });
	}

	const winningBidder = await db
		.collection("users")
		.findOne({ _id: bid.userId });

	if (!winningBidder) {
		return NextResponse.json(
			{ error: "Winning bidder not found" },
			{ status: 404 },
		);
	}

	const auction = await db
		.collection("auctions")
		.findOne({ _id: auctionObjectId });

	if (!auction) {
		return NextResponse.json({ error: "Auction not found" }, { status: 404 });
	}

	await db
		.collection("bids")
		.updateOne(
			{ _id: bidObjectId },
			{ $set: { status: "accepted", updatedAt: new Date() } },
		);

	await db
		.collection("bids")
		.updateMany(
			{ auctionId: auctionObjectId, _id: { $ne: bidObjectId } },
			{ $set: { status: "rejected", updatedAt: new Date() } },
		);

	const wonInvestment = {
		originalAuctionId: auctionObjectId,
		investmentName: auction.investmentName,
		description: auction.description,
		totalInvestmentValue: auction.totalInvestmentValue,
		winningBidAmount: bid.amount,
		unitPrice: auction.unitPrice,
		interestRate: auction.interestRate,
		maturityDate: auction.maturityDate,
		certificateDetails: auction.certificateDetails,
		image: auction.image,
		status: "active",
		previousOwner: "admin",
		newOwnerId: bid.userId,
		acceptedAt: new Date(),
		ownershipTransferredAt: new Date(),
		createdAt: new Date(),
		updatedAt: new Date(),
	};

	await db.collection("user_investments").insertOne(wonInvestment);

	await db.collection("auctions").updateOne(
		{ _id: auctionObjectId },
		{
			$set: {
				status: "completed",
				winningBidId: bidObjectId,
				winningBidAmount: bid.amount,
				winnerId: bid.userId,
				ownershipTransferredAt: new Date(),
				updatedAt: new Date(),
			},
		},
	);

	if (auction.investmentId) {
		await db.collection("admin_investments").updateOne(
			{ _id: auction.investmentId },
			{
				$set: {
					status: "sold",
					soldTo: bid.userId,
					soldAt: new Date(),
					soldAmount: bid.amount,
					updatedAt: new Date(),
				},
			},
		);
	}

	await db.collection("notifications").insertOne({
		userId: bid.userId,
		type: "investment_won",
		title: "Investment Won!",
		message: `Congratulations! You won the investment "${auction.investmentName}" with a bid of ₦${bid.amount.toLocaleString()}.`,
		relatedAuctionId: auctionObjectId,
		isRead: false,
		createdAt: new Date(),
	});

	await db.collection("notifications").insertOne({
		userId: new ObjectId(userId),
		type: "investment_sold",
		title: "Investment Sold",
		message: `Investment "${auction.investmentName}" sold to ${winningBidder.firstName} ${winningBidder.lastName} for ₦${bid.amount.toLocaleString()}`,
		relatedAuctionId: auctionObjectId,
		isRead: false,
		createdAt: new Date(),
	});

	return NextResponse.json({
		status: "success",
		message:
			"Bid accepted successfully! Investment has been transferred to the winner.",
		winningBid: {
			bidId: bid._id,
			amount: bid.amount,
			bidderId: bid.userId,
			bidderName: `${winningBidder.firstName} ${winningBidder.lastName}`,
			bidderEmail: winningBidder.email,
		},
	});
}

/* ---------- Close auction ---------- */

async function closeAuction(db, auctionId, userId) {
	const auctionObjectId = new ObjectId(auctionId);

	const result = await db.collection("auctions").updateOne(
		{ _id: auctionObjectId },
		{
			$set: {
				status: "completed",
				closedBy: new ObjectId(userId),
				closedAt: new Date(),
				updatedAt: new Date(),
			},
		},
	);

	if (result.matchedCount === 0) {
		return NextResponse.json({ error: "Auction not found" }, { status: 404 });
	}

	await db
		.collection("bids")
		.updateMany(
			{ auctionId: auctionObjectId },
			{ $set: { status: "auction_closed", updatedAt: new Date() } },
		);

	const bids = await db
		.collection("bids")
		.find({ auctionId: auctionObjectId, status: "leading" })
		.toArray();

	for (const bid of bids) {
		await db
			.collection("users")
			.updateOne({ _id: bid.userId }, { $inc: { savingsBalance: bid.amount } });
	}

	return NextResponse.json({
		status: "success",
		message: "Auction closed successfully! All bids have been refunded.",
	});
}

/* ---------- GET ---------- */

export async function GET(request, { params }) {
	try {
		const authResult = await authenticate(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		const { id } = await params;

		if (!id || !ObjectId.isValid(id)) {
			return NextResponse.json(
				{ error: "Invalid auction ID" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();

		const auction = await db
			.collection("auctions")
			.findOne({ _id: new ObjectId(id) });

		if (!auction) {
			return NextResponse.json({ error: "Auction not found" }, { status: 404 });
		}

		const bids = await db
			.collection("bids")
			.aggregate([
				{ $match: { auctionId: new ObjectId(id) } },
				{ $sort: { amount: -1, createdAt: -1 } },
				{
					$lookup: {
						from: "users",
						localField: "userId",
						foreignField: "_id",
						as: "user",
					},
				},
				{
					$project: {
						amount: 1,
						status: 1,
						createdAt: 1,
						bidType: 1,
						percentage: 1,
						"user.firstName": 1,
						"user.lastName": 1,
						"user.email": 1,
						"user.membershipLevel": 1,
					},
				},
			])
			.toArray();

		const biddingStats = calculateBiddingStatistics(bids, auction);
		const averagePrices = calculateAveragePrices(bids);
		const percentageAnalysis = analyzePercentageBidding(bids);

		return NextResponse.json({
			status: "success",
			auction: {
				_id: auction._id,
				auctionName: auction.auctionName,
				investmentName: auction.investmentName,
				description: auction.description,
				reservePrice: auction.reservePrice,
				currentBid: auction.currentBid,
				status: auction.status,
				startDate: auction.startDate,
				endDate: auction.endDate,
				totalInvestmentValue: auction.totalInvestmentValue,
				createdAt: auction.createdAt,
			},
			bids,
			statistics: {
				...biddingStats,
				...averagePrices,
				percentageAnalysis,
			},
		});
	} catch (error) {
		console.error("GET /api/admin/auctions/[id]/bids error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- POST ---------- */

export async function POST(request, { params }) {
	try {
		const authResult = await authenticate(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		const { id } = await params;
		const { action, bidId } = await request.json();

		if (!id || !ObjectId.isValid(id)) {
			return NextResponse.json(
				{ error: "Invalid auction ID" },
				{ status: 400 },
			);
		}

		if (!action) {
			return NextResponse.json(
				{ error: "Action is required" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();
		const userId = authResult.userId;

		const auction = await db
			.collection("auctions")
			.findOne({ _id: new ObjectId(id) });

		if (!auction) {
			return NextResponse.json({ error: "Auction not found" }, { status: 404 });
		}

		switch (action) {
			case "accept_bid":
				if (!bidId || !ObjectId.isValid(bidId)) {
					return NextResponse.json(
						{ error: "Valid bid ID is required" },
						{ status: 400 },
					);
				}
				return await acceptBid(db, id, bidId, userId);

			case "close_auction":
				return await closeAuction(db, id, userId);

			default:
				return NextResponse.json({ error: "Invalid action" }, { status: 400 });
		}
	} catch (error) {
		console.error("POST /api/admin/auctions/[id]/bids error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- Statistics helpers (unchanged) ---------- */

function calculateBiddingStatistics(bids, auction) {
	if (bids.length === 0) {
		return {
			totalBids: 0,
			uniqueBidders: 0,
			bidAmountRange: { min: 0, max: 0 },
			reservePriceMet: false,
			reservePricePercentage: 0,
		};
	}

	const bidAmounts = bids.map((b) => b.amount);
	const uniqueBidders = new Set(
		bids.map((b) => String(b.user?.[0]?._id ?? b._id)),
	).size;

	const highestBid = Math.max(...bidAmounts);
	const reservePriceMet = highestBid >= auction.reservePrice;
	const reservePricePercentage =
		auction.reservePrice > 0 ? (highestBid / auction.reservePrice) * 100 : 0;

	return {
		totalBids: bids.length,
		uniqueBidders,
		bidAmountRange: {
			min: Math.min(...bidAmounts),
			max: highestBid,
			range: highestBid - Math.min(...bidAmounts),
		},
		reservePriceMet,
		reservePricePercentage: Math.round(reservePricePercentage),
		timeUntilEnd: auction.endDate
			? new Date(auction.endDate) - new Date()
			: null,
	};
}

function calculateAveragePrices(bids) {
	if (bids.length === 0) {
		return {
			averageBid: 0,
			medianBid: 0,
			averageByMembership: {},
			averageByBidType: {},
		};
	}

	const amounts = bids.map((b) => b.amount).sort((a, b) => a - b);

	const averageBid = amounts.reduce((s, a) => s + a, 0) / bids.length;
	const mid = Math.floor(amounts.length / 2);
	const medianBid =
		amounts.length % 2 !== 0
			? amounts[mid]
			: (amounts[mid - 1] + amounts[mid]) / 2;

	const membershipStats = {};
	for (const bid of bids) {
		const level = bid.user?.[0]?.membershipLevel || "unknown";
		membershipStats[level] ??= { total: 0, count: 0 };
		membershipStats[level].total += bid.amount;
		membershipStats[level].count += 1;
	}

	const averageByMembership = Object.fromEntries(
		Object.entries(membershipStats).map(([k, v]) => [
			k,
			Math.round(v.total / v.count),
		]),
	);

	const bidTypeStats = {};
	for (const bid of bids) {
		const t = bid.bidType || "absolute";
		bidTypeStats[t] ??= { total: 0, count: 0 };
		bidTypeStats[t].total += bid.amount;
		bidTypeStats[t].count += 1;
	}

	const averageByBidType = Object.fromEntries(
		Object.entries(bidTypeStats).map(([k, v]) => [
			k,
			Math.round(v.total / v.count),
		]),
	);

	return {
		averageBid: Math.round(averageBid),
		medianBid: Math.round(medianBid),
		averageByMembership,
		averageByBidType,
	};
}

function analyzePercentageBidding(bids) {
	const percentageBids = bids.filter(
		(b) => b.bidType === "percentage" && b.percentage,
	);
	const absoluteBids = bids.filter(
		(b) => b.bidType === "absolute" || !b.bidType,
	);

	if (percentageBids.length === 0) {
		return {
			totalPercentageBids: 0,
			percentageBidStats: null,
			conversionComparison: null,
		};
	}

	const percentages = percentageBids.map((b) => b.percentage);
	const percentageValues = percentageBids.map((b) => b.amount);

	const avgPct = percentages.reduce((s, p) => s + p, 0) / percentageBids.length;
	const avgValue =
		percentageValues.reduce((s, v) => s + v, 0) / percentageBids.length;

	let absoluteAverage = 0;
	if (absoluteBids.length > 0) {
		absoluteAverage =
			absoluteBids.reduce((s, b) => s + b.amount, 0) / absoluteBids.length;
	}

	const percentageDifference =
		absoluteAverage > 0
			? ((avgValue - absoluteAverage) / absoluteAverage) * 100
			: 0;

	const percentageDistribution = {
		"0-10%": percentages.filter((p) => p <= 10).length,
		"11-20%": percentages.filter((p) => p > 10 && p <= 20).length,
		"21-30%": percentages.filter((p) => p > 20 && p <= 30).length,
		"31-40%": percentages.filter((p) => p > 30 && p <= 40).length,
		"41-50%": percentages.filter((p) => p > 40 && p <= 50).length,
		"51%+": percentages.filter((p) => p > 50).length,
	};

	return {
		totalPercentageBids: percentageBids.length,
		percentageBidStats: {
			averagePercentage: Math.round(avgPct * 10) / 10,
			minPercentage: Math.round(Math.min(...percentages) * 10) / 10,
			maxPercentage: Math.round(Math.max(...percentages) * 10) / 10,
			averageValue: Math.round(avgValue),
		},
		conversionComparison: {
			percentageBidAverage: Math.round(avgValue),
			absoluteBidAverage: Math.round(absoluteAverage),
			difference: Math.round(avgValue - absoluteAverage),
			percentageDifference: Math.round(percentageDifference * 10) / 10,
		},
		percentageDistribution,
		mostCommonPercentage: findMode(percentages),
	};
}

function findMode(array) {
	if (array.length === 0) return null;
	const frequency = {};
	let maxCount = 0;
	let mode = null;
	for (const value of array) {
		const rounded = Math.round(value);
		frequency[rounded] = (frequency[rounded] || 0) + 1;
		if (frequency[rounded] > maxCount) {
			maxCount = frequency[rounded];
			mode = rounded;
		}
	}
	return mode;
}
