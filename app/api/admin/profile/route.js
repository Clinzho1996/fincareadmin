// app/api/admin/profile/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

const AUTH_SECRET = process.env.NEXTAUTH_SECRET;

async function getAdminToken(request) {
	return getToken({ req: request, secret: AUTH_SECRET });
}

async function findAdmin(db, token) {
	const or = [];
	if (token.email) or.push({ email: token.email });
	if (token.sub && ObjectId.isValid(token.sub)) {
		or.push({ _id: new ObjectId(token.sub) });
	}
	if (or.length === 0) return null;
	return db
		.collection("admin_users")
		.findOne({ $or: or }, { projection: { password: 0 } });
}

/* ---------- GET own profile ---------- */

export async function GET(request) {
	try {
		const token = await getAdminToken(request);
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { db } = await connectToDatabase();
		const user = await findAdmin(db, token);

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

/* ---------- PUT own profile ---------- */

export async function PUT(request) {
	try {
		const token = await getAdminToken(request);
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { name, first_name, last_name, phone } = await request.json();

		const { db } = await connectToDatabase();
		const user = await findAdmin(db, token);
		if (!user) {
			return NextResponse.json({ error: "Profile not found" }, { status: 404 });
		}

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

		await db
			.collection("admin_users")
			.updateOne({ _id: user._id }, { $set: updateData });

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
