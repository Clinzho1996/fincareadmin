// app/api/admin/auctions/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { PERMISSIONS, hasPermissionWithDb } from "@/lib/permissions";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

/* ---------- Auth + permission helper ---------- */

async function getAdminRole(request) {
	const token = await getToken({ req: request }).catch(() => null);
	return token?.role || null;
}

async function requirePermission(request, db, permission) {
	const role = await getAdminRole(request);
	if (!role) {
		return {
			error: "Unauthorized",
			status: 403,
		};
	}
	const allowed = await hasPermissionWithDb(db, role, permission);
	if (!allowed) {
		return {
			error: "You don't have permission to perform this action.",
			status: 403,
		};
	}
	return { role };
}

/* ---------- GET ---------- */

export async function GET(request) {
	try {
		const { db } = await connectToDatabase();

		const auth = await requirePermission(
			request,
			db,
			PERMISSIONS.AUCTIONS_VIEW,
		);
		if (auth.error) {
			return NextResponse.json({ error: auth.error }, { status: auth.status });
		}

		const { searchParams } = new URL(request.url);
		const type = searchParams.get("type") || "all";

		let auctions = [];

		if (type === "all" || type === "admin") {
			const adminAuctions = await db
				.collection("auctions")
				.find({})
				.sort({ createdAt: -1 })
				.toArray();
			auctions.push(...adminAuctions.map((a) => ({ ...a, type: "admin" })));
		}

		if (type === "all" || type === "user") {
			const userAuctions = await db
				.collection("user_auctions")
				.find({})
				.sort({ createdAt: -1 })
				.toArray();
			auctions.push(...userAuctions.map((a) => ({ ...a, type: "user" })));
		}

		auctions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

		return NextResponse.json({ auctions });
	} catch (error) {
		console.error("GET /api/admin/auctions error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- POST ---------- */

export async function POST(request) {
	try {
		const { db } = await connectToDatabase();

		const auth = await requirePermission(
			request,
			db,
			PERMISSIONS.AUCTIONS_CREATE,
		);
		if (auth.error) {
			return NextResponse.json({ error: auth.error }, { status: auth.status });
		}

		const {
			name,
			amount,
			unitPrice,
			interestRate,
			maturityDate,
			image,
			auctionName,
			description,
			reservePrice,
			duration,
		} = await request.json();

		if (
			!name ||
			!amount ||
			!unitPrice ||
			!interestRate ||
			!maturityDate ||
			!auctionName ||
			!reservePrice ||
			!duration
		) {
			return NextResponse.json(
				{ error: "All fields are required" },
				{ status: 400 },
			);
		}

		const newInvestment = {
			name,
			amount,
			unitPrice,
			interestRate,
			maturityDate: new Date(maturityDate),
			image: image || null,
			createdAt: new Date(),
			updatedAt: new Date(),
		};

		const investmentResult = await db
			.collection("admin_investments")
			.insertOne(newInvestment);

		const newAuction = {
			investmentId: investmentResult.insertedId,
			investmentName: name,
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
			createdBy: auth.role || null,
		};

		const auctionResult = await db.collection("auctions").insertOne(newAuction);

		return NextResponse.json(
			{
				message: "Investment and auction created successfully",
				investmentId: investmentResult.insertedId,
				auctionId: auctionResult.insertedId,
			},
			{ status: 201 },
		);
	} catch (error) {
		console.error("POST /api/admin/auctions error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- PUT ---------- */

export async function PUT(request) {
	try {
		const { db } = await connectToDatabase();

		const auth = await requirePermission(
			request,
			db,
			PERMISSIONS.AUCTIONS_MANAGE,
		);
		if (auth.error) {
			return NextResponse.json({ error: auth.error }, { status: auth.status });
		}

		const { auctionId, ...updateData } = await request.json();
		if (!auctionId || !ObjectId.isValid(auctionId)) {
			return NextResponse.json(
				{ error: "Valid auction ID is required" },
				{ status: 400 },
			);
		}

		updateData.updatedAt = new Date();

		// Try admin auctions first, then user auctions
		const adminResult = await db
			.collection("auctions")
			.updateOne({ _id: new ObjectId(auctionId) }, { $set: updateData });

		if (adminResult.matchedCount > 0) {
			return NextResponse.json({ message: "Auction updated successfully" });
		}

		const userResult = await db
			.collection("user_auctions")
			.updateOne({ _id: new ObjectId(auctionId) }, { $set: updateData });

		if (userResult.matchedCount === 0) {
			return NextResponse.json({ error: "Auction not found" }, { status: 404 });
		}

		return NextResponse.json({ message: "Auction updated successfully" });
	} catch (error) {
		console.error("PUT /api/admin/auctions error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- DELETE ---------- */

export async function DELETE(request) {
	try {
		const { db } = await connectToDatabase();

		const auth = await requirePermission(
			request,
			db,
			PERMISSIONS.AUCTIONS_MANAGE,
		);
		if (auth.error) {
			return NextResponse.json({ error: auth.error }, { status: auth.status });
		}

		const { searchParams } = new URL(request.url);
		const auctionId = searchParams.get("auctionId");

		if (!auctionId || !ObjectId.isValid(auctionId)) {
			return NextResponse.json(
				{ error: "Invalid auction ID" },
				{ status: 400 },
			);
		}

		const _id = new ObjectId(auctionId);

		// 1) Admin auctions
		const adminResult = await db.collection("auctions").deleteOne({ _id });
		if (adminResult.deletedCount > 0) {
			await db.collection("bids").deleteMany({ auctionId: _id });
			return NextResponse.json({ message: "Auction deleted successfully" });
		}

		// 2) User auctions
		const userResult = await db.collection("user_auctions").deleteOne({ _id });
		if (userResult.deletedCount > 0) {
			await db
				.collection("user_bids")
				.deleteMany({ auctionId: _id })
				.catch(() => {});
			return NextResponse.json({ message: "Auction deleted successfully" });
		}

		return NextResponse.json({ error: "Auction not found" }, { status: 404 });
	} catch (error) {
		console.error("DELETE /api/admin/auctions error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
