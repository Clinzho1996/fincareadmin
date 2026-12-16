// app/api/admin/investments/route.js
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
		return { error: "Unauthorized", status: 403 };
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

		const role = await getAdminRole(request);
		if (!role) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		// Any role that can view investments, approve them, or manage auctions
		// can see the plan catalogue
		const canViewPlans =
			(await hasPermissionWithDb(db, role, PERMISSIONS.INVESTMENTS_VIEW)) ||
			(await hasPermissionWithDb(db, role, PERMISSIONS.INVESTMENTS_APPROVE)) ||
			(await hasPermissionWithDb(db, role, PERMISSIONS.AUCTIONS_MANAGE));

		if (!canViewPlans) {
			return NextResponse.json(
				{ error: "You don't have permission to view investment plans." },
				{ status: 403 },
			);
		}

		const investments = await db
			.collection("real_estate_investments")
			.find({})
			.sort({ createdAt: -1 })
			.toArray();
		return NextResponse.json({ investments });
	} catch (error) {
		console.error("GET /api/admin/investments error:", error);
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
			PERMISSIONS.INVESTMENTS_APPROVE,
		);
		if (auth.error) {
			return NextResponse.json({ error: auth.error }, { status: auth.status });
		}

		const formData = await request.formData();

		const name = formData.get("name");
		const unitPrice = formData.get("unitPrice");
		const interestRate = formData.get("interestRate");
		const type = formData.get("type");
		const maturityDate = formData.get("maturityDate");
		const imageFile = formData.get("image");

		if (!name || !unitPrice || !interestRate || !type || !maturityDate) {
			return NextResponse.json(
				{ error: "Missing required fields" },
				{ status: 400 },
			);
		}

		let imageData = null;

		if (imageFile && imageFile instanceof File) {
			const bytes = await imageFile.arrayBuffer();
			const buffer = Buffer.from(bytes);
			imageData = `data:${imageFile.type};base64,${buffer.toString("base64")}`;
		}

		const newInvestment = {
			name,
			unitPrice: Number(unitPrice),
			interestRate: Number(interestRate),
			type,
			maturityDate: new Date(maturityDate),
			image: imageData,
			createdBy: auth.role || null,
			createdAt: new Date(),
			updatedAt: new Date(),
		};

		const result = await db
			.collection("real_estate_investments")
			.insertOne(newInvestment);

		return NextResponse.json(
			{
				message: "Investment plan created successfully",
				investmentId: result.insertedId,
				investment: newInvestment,
			},
			{ status: 201 },
		);
	} catch (error) {
		console.error("POST /api/admin/investments error:", error);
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
			PERMISSIONS.INVESTMENTS_APPROVE,
		);
		if (auth.error) {
			return NextResponse.json({ error: auth.error }, { status: auth.status });
		}

		const formData = await request.formData();

		const id = formData.get("id");
		const name = formData.get("name");
		const unitPrice = formData.get("unitPrice");
		const interestRate = formData.get("interestRate");
		const type = formData.get("type");
		const maturityDate = formData.get("maturityDate");
		const imageFile = formData.get("image");

		if (!id || !ObjectId.isValid(id)) {
			return NextResponse.json(
				{ error: "Valid investment ID is required" },
				{ status: 400 },
			);
		}

		const updateData = { updatedAt: new Date() };
		if (name) updateData.name = name;
		if (unitPrice) updateData.unitPrice = Number(unitPrice);
		if (interestRate) updateData.interestRate = Number(interestRate);
		if (type) updateData.type = type;
		if (maturityDate) updateData.maturityDate = new Date(maturityDate);

		if (imageFile && imageFile instanceof File) {
			const bytes = await imageFile.arrayBuffer();
			const buffer = Buffer.from(bytes);
			updateData.image = `data:${imageFile.type};base64,${buffer.toString(
				"base64",
			)}`;
		}

		const result = await db
			.collection("real_estate_investments")
			.updateOne({ _id: new ObjectId(id) }, { $set: updateData });

		if (result.matchedCount === 0) {
			return NextResponse.json(
				{ error: "Investment not found" },
				{ status: 404 },
			);
		}

		return NextResponse.json({ message: "Investment updated successfully" });
	} catch (error) {
		console.error("PUT /api/admin/investments error:", error);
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
			PERMISSIONS.INVESTMENTS_APPROVE,
		);
		if (auth.error) {
			return NextResponse.json({ error: auth.error }, { status: auth.status });
		}

		const { searchParams } = new URL(request.url);
		const id = searchParams.get("id");

		if (!id || !ObjectId.isValid(id)) {
			return NextResponse.json(
				{ error: "Valid investment ID is required" },
				{ status: 400 },
			);
		}

		const result = await db
			.collection("real_estate_investments")
			.deleteOne({ _id: new ObjectId(id) });

		if (result.deletedCount === 0) {
			return NextResponse.json(
				{ error: "Investment not found" },
				{ status: 404 },
			);
		}

		return NextResponse.json({ message: "Investment deleted successfully" });
	} catch (error) {
		console.error("DELETE /api/admin/investments error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
