// app/api/auctions/route.js
import { authenticate } from "@/lib/middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

/* ---------- Role helpers ---------- */

// Roles that can manage (create/delete any) auctions
const AUCTION_MANAGER_ROLES = new Set([
	"super_admin",
	"director",
	"general_manager",
	"admin",
]);

async function getViewerRole(request) {
	// Prefer the NextAuth token role when present
	const token = await getToken({ req: request }).catch(() => null);
	if (token?.role) return token.role;
	return null;
}

function canManageAuctions(role) {
	return role ? AUCTION_MANAGER_ROLES.has(role) : false;
}

/* ---------- GET ---------- */

export async function GET(request) {
	try {
		const authResult = await authenticate(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		const { searchParams } = new URL(request.url);
		const type = searchParams.get("type"); // "my-auctions" or "all"

		const { db } = await connectToDatabase();

		let query = {};

		if (type === "my-auctions") {
			query.userId = authResult.userId;
		} else {
			query.status = "active";
		}

		const auctions = await db
			.collection("auctions")
			.find(query)
			.sort({ createdAt: -1 })
			.toArray();

		const auctionsWithBidInfo = await Promise.all(
			auctions.map(async (auction) => {
				const bidCount = await db
					.collection("bids")
					.countDocuments({ auctionId: auction._id });

				const userBid = await db.collection("bids").findOne({
					auctionId: auction._id,
					userId: authResult.userId,
				});

				return {
					...auction,
					bidCount,
					userHasBid: !!userBid,
					userBidAmount: userBid?.amount || 0,
				};
			}),
		);

		return NextResponse.json({ auctions: auctionsWithBidInfo });
	} catch (error) {
		console.error("GET /api/auctions error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- POST (create auction from an investment) ---------- */

export async function POST(request) {
	try {
		const authResult = await authenticate(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		// Permission gate: only staff who manage investments/auctions can create
		const role = authResult.role || (await getViewerRole(request));
		if (!canManageAuctions(role)) {
			return NextResponse.json(
				{ error: "You don't have permission to create auctions." },
				{ status: 403 },
			);
		}

		const { investmentId, auctionName, description, reservePrice, duration } =
			await request.json();

		if (!investmentId || !auctionName || !reservePrice || !duration) {
			return NextResponse.json(
				{
					error:
						"Investment ID, auction name, reserve price, and duration are required",
				},
				{ status: 400 },
			);
		}

		if (!ObjectId.isValid(investmentId)) {
			return NextResponse.json(
				{ error: "Invalid investment ID" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();

		// Investment must exist; staff can auction any investment,
		// customers can only auction their own
		const investmentQuery = { _id: new ObjectId(investmentId) };
		if (!canManageAuctions(role)) {
			investmentQuery.userId = authResult.userId;
		}

		const investment = await db
			.collection("investments")
			.findOne(investmentQuery);

		if (!investment) {
			return NextResponse.json(
				{ error: "Investment not found" },
				{ status: 404 },
			);
		}

		// Already in an active auction?
		const existingAuction = await db.collection("auctions").findOne({
			investmentId: new ObjectId(investmentId),
			status: "active",
		});

		if (existingAuction) {
			return NextResponse.json(
				{ error: "This investment is already in an active auction" },
				{ status: 400 },
			);
		}

		const newAuction = {
			userId: investment.userId
				? new ObjectId(investment.userId)
				: new ObjectId(authResult.userId),
			investmentId: new ObjectId(investmentId),
			investmentName: investment.investmentName,
			auctionName,
			description: description || "",
			reservePrice,
			currentBid: 0,
			duration,
			status: "active",
			startDate: new Date(),
			endDate: new Date(Date.now() + duration * 24 * 60 * 60 * 1000),
			createdAt: new Date(),
			updatedAt: new Date(),
			createdBy: {
				userId: authResult.userId,
				role: role || "unknown",
			},
		};

		const result = await db.collection("auctions").insertOne(newAuction);

		await db
			.collection("users")
			.updateOne(
				{ _id: new ObjectId(newAuction.userId) },
				{ $inc: { totalAuctions: 1 } },
			);

		return NextResponse.json(
			{
				message: "Auction created successfully",
				auctionId: result.insertedId,
			},
			{ status: 201 },
		);
	} catch (error) {
		console.error("POST /api/auctions error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- DELETE ---------- */

export async function DELETE(request) {
	try {
		const authResult = await authenticate(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		const { searchParams } = new URL(request.url);
		const auctionId = searchParams.get("auctionId");

		if (!auctionId || !ObjectId.isValid(auctionId)) {
			return NextResponse.json(
				{ error: "Invalid auction ID" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();
		const _id = new ObjectId(auctionId);

		const auction = await db.collection("auctions").findOne({ _id });
		if (!auction) {
			return NextResponse.json({ error: "Auction not found" }, { status: 404 });
		}

		const role = authResult.role || (await getViewerRole(request));
		const isManager = canManageAuctions(role);

		// Owner check — compare as strings so mixed ObjectId/string userIds match
		const ownerId = auction.userId?.toString?.() ?? String(auction.userId);
		const isOwner = ownerId === String(authResult.userId);

		if (!isManager && !isOwner) {
			return NextResponse.json(
				{ error: "You don't have permission to delete this auction." },
				{ status: 403 },
			);
		}

		// Don't allow deleting an auction that already has bids unless a manager
		const bidCount = await db
			.collection("bids")
			.countDocuments({ auctionId: _id });

		if (bidCount > 0 && !isManager) {
			return NextResponse.json(
				{ error: "This auction already has bids and can't be deleted." },
				{ status: 400 },
			);
		}

		const result = await db.collection("auctions").deleteOne({ _id });

		if (result.deletedCount === 0) {
			return NextResponse.json({ error: "Auction not found" }, { status: 404 });
		}

		// Cascade: remove bids tied to the auction
		await db
			.collection("bids")
			.deleteMany({ auctionId: _id })
			.catch(() => {});

		return NextResponse.json(
			{ message: "Auction deleted successfully" },
			{ status: 200 },
		);
	} catch (error) {
		console.error("DELETE /api/auctions error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
