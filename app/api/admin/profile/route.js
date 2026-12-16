// app/api/admin/profile/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

/* ---------- GET own profile ---------- */

export async function GET(request) {
	try {
		const token = await getToken({ req: request });
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { db } = await connectToDatabase();
		const user = await db
			.collection("admin_users")
			.findOne({ email: token.email }, { projection: { password: 0 } });

		if (!user) {
			return NextResponse.json({ error: "Profile not found" }, { status: 404 });
		}

		return NextResponse.json({ status: "success", data: user });
	} catch (error) {
		console.error("GET /api/admin/profile error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- PUT own profile (name + phone only) ---------- */

export async function PUT(request) {
	try {
		const token = await getToken({ req: request });
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { name, first_name, last_name, phone } = await request.json();

		const { db } = await connectToDatabase();

		const updateData = {
			...(name && { name }),
			...(first_name !== undefined && { first_name }),
			...(last_name !== undefined && { last_name }),
			...(phone !== undefined && { phone }),
			updatedAt: new Date(),
		};

		if (Object.keys(updateData).length === 1) {
			return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
		}

		const result = await db
			.collection("admin_users")
			.updateOne({ email: token.email }, { $set: updateData });

		if (result.matchedCount === 0) {
			return NextResponse.json({ error: "Profile not found" }, { status: 404 });
		}

		return NextResponse.json({
			status: "success",
			message: "Profile updated successfully",
		});
	} catch (error) {
		console.error("PUT /api/admin/profile error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
