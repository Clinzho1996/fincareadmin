// app/api/savings/route.js
import { authenticate } from "@/lib/middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

/* ---------- Role helpers ---------- */

const SAVINGS_VIEWER_ROLES = new Set(["super_admin", "director"]);

async function getViewerRole(request) {
	const token = await getToken({ req: request }).catch(() => null);
	return token?.role || null;
}

function canViewAllSavings(role) {
	return role ? SAVINGS_VIEWER_ROLES.has(role) : false;
}

/* ---------- GET ---------- */

export async function GET(request) {
	try {
		const authResult = await authenticate(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		const { searchParams } = new URL(request.url);
		const wantAll = searchParams.get("all") === "true";
		const role = authResult.role || (await getViewerRole(request));

		const { db } = await connectToDatabase();

		let query;
		if (wantAll) {
			if (!canViewAllSavings(role)) {
				return NextResponse.json(
					{ error: "You don't have permission to view all savings." },
					{ status: 403 },
				);
			}
			query = {};
		} else {
			// Match both string and ObjectId userIds
			query = {
				userId: {
					$in: [authResult.userId, new ObjectId(authResult.userId)],
				},
			};
		}

		const savings = await db.collection("savings").find(query).toArray();

		return NextResponse.json({ savings });
	} catch (error) {
		console.error("GET /api/savings error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- POST ---------- */

export async function POST(request) {
	try {
		const authResult = await authenticate(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		const {
			targetAmount,
			reason,
			allocation,
			withdrawFromSavings,
			liquidateLoans,
		} = await request.json();

		if (!targetAmount || !reason) {
			return NextResponse.json(
				{ error: "Target amount and reason are required" },
				{ status: 400 },
			);
		}

		const numericTarget = Number(targetAmount);
		if (!Number.isFinite(numericTarget) || numericTarget <= 0) {
			return NextResponse.json(
				{ error: "Target amount must be a positive number" },
				{ status: 400 },
			);
		}

		const allocationAmount = Number(allocation?.amount || 0);
		if (allocation && allocation.amount !== undefined) {
			if (!Number.isFinite(allocationAmount) || allocationAmount < 0) {
				return NextResponse.json(
					{ error: "Allocation amount must be a positive number" },
					{ status: 400 },
				);
			}
		}

		const { db } = await connectToDatabase();

		const user = await db
			.collection("users")
			.findOne({ _id: new ObjectId(authResult.userId) });

		if (!user) {
			return NextResponse.json({ error: "User not found" }, { status: 404 });
		}

		if (user.isActive === false || user.membershipStatus === "suspended") {
			return NextResponse.json(
				{ error: "Your account is suspended. Contact support." },
				{ status: 403 },
			);
		}

		// Validate allocation funds before mutating anything
		if (allocation && allocationAmount > 0) {
			if (allocation.source === "savings") {
				if ((user.savingsBalance || 0) < allocationAmount) {
					return NextResponse.json(
						{ error: "Insufficient savings balance" },
						{ status: 400 },
					);
				}
			} else if (allocation.source === "investment") {
				if (
					!allocation.investmentId ||
					!ObjectId.isValid(allocation.investmentId)
				) {
					return NextResponse.json(
						{ error: "Invalid investment ID" },
						{ status: 400 },
					);
				}

				const investment = await db.collection("investments").findOne({
					_id: new ObjectId(allocation.investmentId),
					userId: {
						$in: [String(authResult.userId), new ObjectId(authResult.userId)],
					},
				});

				if (!investment || (investment.currentValue || 0) < allocationAmount) {
					return NextResponse.json(
						{ error: "Insufficient investment balance" },
						{ status: 400 },
					);
				}

				// Deduct from the investment's current value
				await db
					.collection("investments")
					.updateOne(
						{ _id: investment._id },
						{ $inc: { currentValue: -allocationAmount } },
					);
			} else {
				return NextResponse.json(
					{ error: "Invalid allocation source" },
					{ status: 400 },
				);
			}

			if (allocation.source === "savings") {
				await db
					.collection("users")
					.updateOne(
						{ _id: new ObjectId(authResult.userId) },
						{ $inc: { savingsBalance: -allocationAmount } },
					);
			}
		}

		const newSaving = {
			userId: String(authResult.userId),
			targetAmount: numericTarget,
			currentBalance: allocationAmount || 0,
			reason,
			allocation: allocation || null,
			withdrawFromSavings: withdrawFromSavings || false,
			liquidateLoans: liquidateLoans || false,
			createdAt: new Date(),
			updatedAt: new Date(),
			status: "pending",
		};

		const result = await db.collection("savings").insertOne(newSaving);

		if (allocationAmount > 0) {
			await db
				.collection("users")
				.updateOne(
					{ _id: new ObjectId(authResult.userId) },
					{ $inc: { totalSavings: allocationAmount } },
				);
		}

		return NextResponse.json(
			{
				message: "Saving goal created successfully",
				savingId: result.insertedId,
			},
			{ status: 201 },
		);
	} catch (error) {
		console.error("POST /api/savings error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
