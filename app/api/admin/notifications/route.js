// app/api/admin/notifications/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { PERMISSIONS, hasPermissionWithDb } from "@/lib/permissions";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

/* ---------- GET: my notifications ---------- */

export async function GET(request) {
	try {
		const token = await getToken({ req: request });
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { db } = await connectToDatabase();

		const notifications = await db
			.collection("notifications")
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

/* ---------- POST: broadcast to all active admin users ---------- */

export async function POST(request) {
	try {
		const token = await getToken({ req: request });
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { db } = await connectToDatabase();

		const canSend = await hasPermissionWithDb(
			db,
			token.role,
			PERMISSIONS.STAFF_MANAGE,
		);
		if (!canSend) {
			return NextResponse.json(
				{ error: "You don't have permission to send notifications." },
				{ status: 403 },
			);
		}

		const { title, message } = await request.json();
		if (!title || !message) {
			return NextResponse.json(
				{ error: "Title and message are required" },
				{ status: 400 },
			);
		}

		// Recipients: every active admin user (one notification each)
		const recipients = await db
			.collection("admin_users")
			.find({ isActive: { $ne: false } }, { projection: { email: 1 } })
			.toArray();

		if (recipients.length === 0) {
			return NextResponse.json(
				{ error: "No active admin users to notify" },
				{ status: 400 },
			);
		}

		const now = new Date();
		const docs = recipients
			.filter((r) => r.email)
			.map((r) => ({
				recipientEmail: r.email,
				title: String(title).trim(),
				message: String(message).trim(),
				senderEmail: token.email || "unknown",
				senderRole: token.role || "unknown",
				read: false,
				createdAt: now,
			}));

		const result = await db.collection("notifications").insertMany(docs);

		return NextResponse.json({
			status: "success",
			sentCount: result.insertedCount,
			message: `Notification sent to ${result.insertedCount} admin user${result.insertedCount === 1 ? "" : "s"}.`,
		});
	} catch (error) {
		console.error("POST /api/admin/notifications error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- PATCH: mark one or all as read ---------- */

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
				.collection("notifications")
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
			.collection("notifications")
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
