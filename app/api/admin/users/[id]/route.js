// app/api/admin/users/[id]/route.js
import { connectToDatabase } from "@/lib/mongodb";
import { DEFAULT_ROLE_PERMISSIONS } from "@/lib/permissions";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

async function verifyAdmin(request) {
	const token = await getToken({ req: request });
	if (!token || (token.role !== "super_admin" && token.role !== "admin")) {
		return null;
	}
	return token;
}

async function roleExists(db, role) {
	if (!role) return false;
	if (Object.prototype.hasOwnProperty.call(DEFAULT_ROLE_PERMISSIONS, role)) {
		return true;
	}
	const custom = await db.collection("roles").findOne({ key: role });
	return Boolean(custom);
}

// ✅ Get single user (GET)
export async function GET(request, { params }) {
	try {
		const token = await verifyAdmin(request);
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { id } = params;
		if (!ObjectId.isValid(id)) {
			return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
		}

		const { db } = await connectToDatabase();
		const user = await db
			.collection("admin_users")
			.findOne({ _id: new ObjectId(id) }, { projection: { password: 0 } });

		if (!user) {
			return NextResponse.json({ error: "User not found" }, { status: 404 });
		}

		return NextResponse.json({ status: "success", data: user });
	} catch (error) {
		console.error("Get admin error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

// ✅ Update user (PUT)
export async function PUT(request, { params }) {
	try {
		const token = await verifyAdmin(request);
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { id } = params;
		if (!ObjectId.isValid(id)) {
			return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
		}

		const body = await request.json();
		const {
			name,
			first_name,
			last_name,
			email,
			phone,
			account_number,
			bank_name,
			role,
			permissions,
			staff_code,
		} = body;

		const { db } = await connectToDatabase();

		// Only super_admin may change a user's role
		if (role !== undefined && token.role !== "super_admin") {
			return NextResponse.json(
				{ error: "Only super admin can change roles" },
				{ status: 403 },
			);
		}

		if (role !== undefined && !(await roleExists(db, role))) {
			return NextResponse.json({ error: "Unknown role" }, { status: 400 });
		}

		const updateData = {
			...(name && { name }),
			...(first_name !== undefined && { first_name }),
			...(last_name !== undefined && { last_name }),
			...(email && { email }),
			...(phone !== undefined && { phone }),
			...(account_number !== undefined && { account_number }),
			...(bank_name !== undefined && { bank_name }),
			...(role !== undefined && { role }),
			...(permissions !== undefined && { permissions }),
			...(staff_code !== undefined && { staff_code }),
			updatedAt: new Date(),
		};

		const result = await db
			.collection("admin_users")
			.updateOne({ _id: new ObjectId(id) }, { $set: updateData });

		if (result.matchedCount === 0) {
			return NextResponse.json({ error: "User not found" }, { status: 404 });
		}

		return NextResponse.json({
			status: "success",
			message: "User updated successfully",
		});
	} catch (error) {
		console.error("Update admin error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

// ✅ Delete user (DELETE)
export async function DELETE(request, { params }) {
	try {
		const token = await verifyAdmin(request);
		if (!token || token.role !== "super_admin") {
			return NextResponse.json(
				{ error: "Only super admin can delete users" },
				{ status: 403 },
			);
		}

		const { id } = params;
		if (!ObjectId.isValid(id)) {
			return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
		}

		const { db } = await connectToDatabase();

		const result = await db
			.collection("admin_users")
			.deleteOne({ _id: new ObjectId(id) });

		if (result.deletedCount === 0) {
			return NextResponse.json({ error: "User not found" }, { status: 404 });
		}

		return NextResponse.json({
			status: "success",
			message: "User deleted successfully",
		});
	} catch (error) {
		console.error("Delete admin error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

// ✅ Suspend / reactivate user (PATCH)
export async function PATCH(request, { params }) {
	try {
		const token = await verifyAdmin(request);
		if (!token) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { id } = params;
		if (!ObjectId.isValid(id)) {
			return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
		}

		const { action } = await request.json();
		if (!["suspend", "reactivate"].includes(action)) {
			return NextResponse.json(
				{ error: "Invalid action. Use 'suspend' or 'reactivate'" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();

		const result = await db.collection("admin_users").updateOne(
			{ _id: new ObjectId(id) },
			{
				$set: {
					isActive: action === "reactivate",
					updatedAt: new Date(),
				},
			},
		);

		if (result.matchedCount === 0) {
			return NextResponse.json({ error: "User not found" }, { status: 404 });
		}

		return NextResponse.json({
			status: "success",
			message: `User ${action === "suspend" ? "suspended" : "reactivated"} successfully`,
		});
	} catch (error) {
		console.error("Suspend/Reactivate admin error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
