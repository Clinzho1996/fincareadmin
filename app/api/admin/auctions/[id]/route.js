// app/api/admin/auctions/[id]/route.js
export const dynamic = "force-dynamic";

import { authenticate } from "@/lib/middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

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

		return NextResponse.json({ status: "success", data: auction });
	} catch (error) {
		console.error("GET /api/admin/auctions/[id] error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

export async function PUT(request, { params }) {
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

		const { status, ...rest } = await request.json();
		if (!status && Object.keys(rest).length === 0) {
			return NextResponse.json(
				{ error: "No fields to update" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();

		const update = {
			...(status && { status }),
			...rest,
			updatedAt: new Date(),
		};

		const result = await db
			.collection("auctions")
			.updateOne({ _id: new ObjectId(id) }, { $set: update });

		if (result.matchedCount === 0) {
			return NextResponse.json({ error: "Auction not found" }, { status: 404 });
		}

		return NextResponse.json({
			status: "success",
			message: "Auction updated successfully",
		});
	} catch (error) {
		console.error("PUT /api/admin/auctions/[id] error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
