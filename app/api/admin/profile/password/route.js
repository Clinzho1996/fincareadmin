// app/api/admin/profile/password/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import bcrypt from "bcryptjs";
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
	return db.collection("admin_users").findOne({ $or: or });
}

export async function PATCH(request) {
	try {
		const token = await getAdminToken(request);
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { currentPassword, newPassword } = await request.json();

		if (!currentPassword || !newPassword) {
			return NextResponse.json(
				{ error: "Current and new password are required" },
				{ status: 400 },
			);
		}
		if (String(newPassword).length < 8) {
			return NextResponse.json(
				{ error: "New password must be at least 8 characters" },
				{ status: 400 },
			);
		}
		if (currentPassword === newPassword) {
			return NextResponse.json(
				{ error: "New password must be different from the current one" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();
		const user = await findAdmin(db, token);
		if (!user) {
			return NextResponse.json({ error: "Profile not found" }, { status: 404 });
		}

		const isValid = await bcrypt.compare(currentPassword, user.password || "");
		if (!isValid) {
			return NextResponse.json(
				{ error: "Current password is incorrect" },
				{ status: 400 },
			);
		}

		const hashed = await bcrypt.hash(newPassword, 12);

		await db.collection("admin_users").updateOne(
			{ _id: user._id },
			{
				$set: {
					password: hashed,
					passwordResetRequired: false,
					passwordChangedAt: new Date(),
					updatedAt: new Date(),
				},
			},
		);

		return NextResponse.json({
			status: "success",
			message: "Password changed successfully",
		});
	} catch (error) {
		console.error("PATCH /api/admin/profile/password error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
