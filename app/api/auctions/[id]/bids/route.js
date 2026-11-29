// app/api/auctions/[id]/bids/route.js
export const dynamic = "force-dynamic";

import { authenticate } from "@/lib/middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

/* ---------- Find an auction in either collection ---------- */

async function findAuction(db, id) {
	const objectId = new ObjectId(id);

	// Admin-created auctions
	const adminAuction = await db
		.collection("auctions")
		.findOne({ _id: objectId });
	if (adminAuction) {
		return {
			auction: adminAuction,
			source: "auctions",
			bidsCollection: "bids",
		};
	}

	// User-created auctions
	const userAuction = await db
		.collection("user_auctions")
		.findOne({ _id: objectId });
	if (userAuction) {
		return {
			auction: userAuction,
			source: "user_auctions",
			bidsCollection: "user_bids",
		};
	}

	return null;
}

/* ---------- GET: fetch auction + bids + statistics ---------- */

export async function GET(request, { params }) {
	try {
		const authResult = await authenticate(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		const { id } = params;

		if (!ObjectId.isValid(id)) {
			return NextResponse.json(
				{ error: "Invalid auction ID" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();

		const found = await findAuction(db, id);
		if (!found) {
			return NextResponse.json({ error: "Auction not found" }, { status: 404 });
		}

		const { auction, source, bidsCollection } = found;

		const bids = await db
			.collection(bidsCollection)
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
						bidType: 1,
						percentage: 1,
						status: 1,
						createdAt: 1,
						updatedAt: 1,
						"user.firstName": 1,
						"user.lastName": 1,
						"user.email": 1,
						"user._id": 1,
					},
				},
			])
			.toArray();

		const totalBids = bids.length;
		const uniqueBidders = new Set(
			bids.map((bid) => bid.user?.[0]?._id?.toString()).filter(Boolean),
		).size;

		const currentUserId = authResult.userId;
		const userBids = bids.filter(
			(bid) => bid.user?.[0]?._id?.toString() === currentUserId,
		);
		const userHighestBid =
			userBids.length > 0 ? Math.max(...userBids.map((bid) => bid.amount)) : 0;

		const statistics = {
			totalBids,
			uniqueBidders,
			userHighestBid,
			userBidCount: userBids.length,
		};

		return NextResponse.json({
			source,
			auction: {
				_id: auction._id,
				auctionName: auction.auctionName,
				title: auction.title,
				description: auction.description,
				reservePrice: auction.reservePrice,
				startingPrice: auction.startingPrice,
				currentBid: auction.currentBid,
				status: auction.status,
				endDate: auction.endDate,
				startDate: auction.startDate,
				minBidIncrement: auction.minBidIncrement,
				totalInvestmentValue: auction.totalInvestmentValue,
				investmentName: auction.investmentName,
				certificateDetails: auction.certificateDetails,
				category: auction.category,
				itemCondition: auction.itemCondition,
				createdAt: auction.createdAt,
				updatedAt: auction.updatedAt,
			},
			bids,
			statistics,
		});
	} catch (error) {
		console.error("GET /api/auctions/[id]/bids error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- POST: place a new bid ---------- */

export async function POST(request, { params }) {
	try {
		const authResult = await authenticate(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		const userId = authResult.userId;
		if (!userId) {
			return NextResponse.json(
				{ error: "User authentication failed - no user ID found" },
				{ status: 401 },
			);
		}

		const { id } = params;
		if (!ObjectId.isValid(id)) {
			return NextResponse.json(
				{ error: "Invalid auction ID" },
				{ status: 400 },
			);
		}

		const { amount, bidType, percentage } = await request.json();

		if (!bidType || (bidType !== "absolute" && bidType !== "percentage")) {
			return NextResponse.json(
				{ error: "Valid bid type is required (absolute or percentage)" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();

		const found = await findAuction(db, id);
		if (!found) {
			return NextResponse.json({ error: "Auction not found" }, { status: 404 });
		}

		const { auction, source, bidsCollection } = found;

		// Owner can't bid on their own auction
		if (auction.userId) {
			if (auction.userId.toString() === userId.toString()) {
				return NextResponse.json(
					{ error: "Cannot bid on your own auction" },
					{ status: 400 },
				);
			}
		}

		if (auction.status !== "active") {
			return NextResponse.json(
				{ error: "Auction is not active" },
				{ status: 400 },
			);
		}

		if (auction.endDate && new Date() > new Date(auction.endDate)) {
			return NextResponse.json({ error: "Auction has ended" }, { status: 400 });
		}

		let finalAmount = amount;

		if (bidType === "percentage") {
			if (!percentage || percentage <= 0 || percentage > 100) {
				return NextResponse.json(
					{
						error:
							"Valid percentage between 1 and 100 is required for percentage bids",
					},
					{ status: 400 },
				);
			}

			let baseAmount = 0;
			if (auction.totalInvestmentValue) {
				baseAmount = auction.totalInvestmentValue;
			} else if (auction.startingPrice) {
				baseAmount = auction.startingPrice;
			} else {
				baseAmount = auction.currentBid || auction.reservePrice || 0;
			}

			if (baseAmount <= 0) {
				return NextResponse.json(
					{
						error:
							"Cannot calculate percentage bid - no valid base amount available",
					},
					{ status: 400 },
				);
			}

			finalAmount = (percentage / 100) * baseAmount;
		}

		if (bidType === "absolute") {
			const minBidIncrement = auction.minBidIncrement || 5;
			const minBidAmount =
				(auction.currentBid || 0) * (1 + minBidIncrement / 100);

			if (finalAmount < minBidAmount) {
				return NextResponse.json(
					{
						error: `Bid must be at least ₦${minBidAmount.toFixed(
							2,
						)} (${minBidIncrement}% increase)`,
						minBidAmount,
					},
					{ status: 400 },
				);
			}
		}

		if (finalAmount < (auction.reservePrice || 0)) {
			return NextResponse.json(
				{
					error: `Bid must meet or exceed reserve price of ₦${(
						auction.reservePrice || 0
					).toLocaleString()}`,
				},
				{ status: 400 },
			);
		}

		if (finalAmount <= (auction.currentBid || 0)) {
			return NextResponse.json(
				{
					error: `Bid must be higher than current bid of ₦${(
						auction.currentBid || 0
					).toLocaleString()}`,
				},
				{ status: 400 },
			);
		}

		const user = await db
			.collection("users")
			.findOne({ _id: new ObjectId(userId) });

		if (!user || (user.savingsBalance || 0) < finalAmount) {
			return NextResponse.json(
				{ error: "Insufficient funds to place bid" },
				{ status: 400 },
			);
		}

		// Reserve the bid amount
		await db
			.collection("users")
			.updateOne(
				{ _id: new ObjectId(userId) },
				{ $inc: { savingsBalance: -finalAmount } },
			);

		// Refund the previous highest bidder
		if ((auction.currentBid || 0) > 0) {
			const previousBid = await db.collection(bidsCollection).findOne({
				auctionId: new ObjectId(id),
				amount: auction.currentBid,
				status: "leading",
			});

			if (previousBid && previousBid.userId) {
				await db
					.collection("users")
					.updateOne(
						{ _id: previousBid.userId },
						{ $inc: { savingsBalance: previousBid.amount } },
					);

				await db
					.collection(bidsCollection)
					.updateOne(
						{ _id: previousBid._id },
						{ $set: { status: "outbid", updatedAt: new Date() } },
					);
			}
		}

		const newBid = {
			auctionId: new ObjectId(id),
			userId: new ObjectId(userId),
			amount: finalAmount,
			bidType,
			...(bidType === "percentage" && { percentage }),
			status: "leading",
			createdAt: new Date(),
			updatedAt: new Date(),
		};

		const result = await db.collection(bidsCollection).insertOne(newBid);

		await db
			.collection(source)
			.updateOne(
				{ _id: new ObjectId(id) },
				{ $set: { currentBid: finalAmount, updatedAt: new Date() } },
			);

		return NextResponse.json(
			{
				message: "Bid placed successfully",
				bidId: result.insertedId,
				amount: finalAmount,
				bidType,
				...(bidType === "percentage" && { percentage }),
			},
			{ status: 201 },
		);
	} catch (error) {
		console.error("POST /api/auctions/[id]/bids error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
