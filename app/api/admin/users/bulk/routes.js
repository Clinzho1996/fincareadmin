// app/api/admin/users/bulk/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

export async function DELETE(request) {
	try {
		const token = await getToken({ req: request });
		if (!token || token.role !== "super_admin") {
			return NextResponse.json(
				{ error: "Unauthorized. Super admin access required." },
				{ status: 403 },
			);
		}

		const body = await request.json().catch(() => null);
		const ids = body?.ids;

		if (!Array.isArray(ids) || ids.length === 0) {
			return NextResponse.json(
				{ error: "ids must be a non-empty array" },
				{ status: 400 },
			);
		}

		const invalid = ids.filter((id) => !ObjectId.isValid(id));
		if (invalid.length > 0) {
			return NextResponse.json(
				{ error: "One or more staff IDs are invalid" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();
		const result = await db.collection("admin_users").deleteMany({
			_id: { $in: ids.map((id) => new ObjectId(id)) },
		});

		return NextResponse.json({
			status: "success",
			deletedCount: result.deletedCount || 0,
		});
	} catch (error) {
		console.error("DELETE /api/admin/users/bulk error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
