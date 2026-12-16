// app/api/admin/roles/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS } from "@/lib/permissions";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

export async function GET(request) {
	try {
		const token = await getToken({ req: request });
		if (!token || (token.role !== "super_admin" && token.role !== "admin")) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { db } = await connectToDatabase();
		const customRoles = await db
			.collection("roles")
			.find({})
			.sort({ createdAt: -1 })
			.toArray();

		// Built-in roles + custom roles
		const builtIn = Object.entries(DEFAULT_ROLE_PERMISSIONS).map(
			([key, permissions]) => ({
				key,
				name: key.replace(/_/g, " "),
				permissions,
				builtIn: true,
			}),
		);

		return NextResponse.json({
			status: "success",
			roles: [
				...builtIn,
				...customRoles.map((r) => ({ ...r, builtIn: false })),
			],
		});
	} catch (error) {
		console.error("GET /api/admin/roles error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

export async function POST(request) {
	try {
		const token = await getToken({ req: request });
		if (!token || token.role !== "super_admin") {
			return NextResponse.json(
				{ error: "Unauthorized. Super admin access required." },
				{ status: 403 },
			);
		}

		const { key, name, permissions } = await request.json();

		if (!key || !name || !Array.isArray(permissions)) {
			return NextResponse.json(
				{ error: "key, name and permissions are required" },
				{ status: 400 },
			);
		}

		const normalizedKey = String(key).trim().toLowerCase().replace(/\s+/g, "_");

		if (DEFAULT_ROLE_PERMISSIONS[normalizedKey]) {
			return NextResponse.json(
				{ error: "That role name is reserved" },
				{ status: 409 },
			);
		}

		const validPermissions = Object.values(PERMISSIONS);
		const invalid = permissions.filter((p) => !validPermissions.includes(p));
		if (invalid.length > 0) {
			return NextResponse.json(
				{ error: `Unknown permissions: ${invalid.join(", ")}` },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();
		const existing = await db
			.collection("roles")
			.findOne({ key: normalizedKey });
		if (existing) {
			return NextResponse.json(
				{ error: "A role with that key already exists" },
				{ status: 409 },
			);
		}

		const role = {
			key: normalizedKey,
			name: String(name).trim(),
			permissions,
			createdAt: new Date(),
			createdBy: token.email || "unknown",
		};

		await db.collection("roles").insertOne(role);

		return NextResponse.json({ status: "success", role }, { status: 201 });
	} catch (error) {
		console.error("POST /api/admin/roles error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
