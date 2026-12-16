// app/api/admin/notifications/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

/* ---------- GET: my admin notifications ---------- */

export async function GET(request) {
	try {
		const token = await getToken({ req: request });
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { db } = await connectToDatabase();

		const notifications = await db
			.collection("admin_notifications")
			.find({ recipientEmail: token.email })
			.sort({ createdAt: -1 })
			.limit(50)
			.toArray();

		const unreadCount = notifications.filter((n) => !n.read).length;

		return NextResponse.json({
			status: "success",
			notifications,
			unreadCount,
		});
	} catch (error) {
		console.error("GET /api/admin/notifications error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- PATCH: mark read ---------- */

export async function PATCH(request) {
	try {
		const token = await getToken({ req: request });
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { db } = await connectToDatabase();
		const { notificationId, markAll } = await request.json();

		if (markAll) {
			const result = await db
				.collection("admin_notifications")
				.updateMany(
					{ recipientEmail: token.email, read: false },
					{ $set: { read: true, readAt: new Date() } },
				);
			return NextResponse.json({
				status: "success",
				updatedCount: result.modifiedCount || 0,
			});
		}

		if (!notificationId || !ObjectId.isValid(notificationId)) {
			return NextResponse.json(
				{ error: "Valid notificationId is required" },
				{ status: 400 },
			);
		}

		const result = await db
			.collection("admin_notifications")
			.updateOne(
				{ _id: new ObjectId(notificationId), recipientEmail: token.email },
				{ $set: { read: true, readAt: new Date() } },
			);

		if (result.matchedCount === 0) {
			return NextResponse.json(
				{ error: "Notification not found" },
				{ status: 404 },
			);
		}

		return NextResponse.json({ status: "success" });
	} catch (error) {
		console.error("PATCH /api/admin/notifications error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
