// app/api/investments/route.js
import { notifyAdminInvestmentRequest } from "@/lib/admin-notifications";
import { authenticate } from "@/lib/middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

/* ---------- Role helpers ---------- */

const INVESTMENT_VIEWER_ROLES = new Set(["super_admin", "director"]);

async function getViewerRole(request) {
	const token = await getToken({ req: request }).catch(() => null);
	return token?.role || null;
}

function canViewAllInvestments(role) {
	return role ? INVESTMENT_VIEWER_ROLES.has(role) : false;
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

		// Customers only see their own; directors/super admin can pass ?all=true
		let query;
		if (wantAll && canViewAllInvestments(role)) {
			query = {};
		} else if (wantAll) {
			return NextResponse.json(
				{ error: "You don't have permission to view all investments." },
				{ status: 403 },
			);
		} else {
			// Match both string and ObjectId userIds for compatibility
			query = {
				userId: {
					$in: [authResult.userId, new ObjectId(authResult.userId)],
				},
			};
		}

		const investments = await db
			.collection("investments")
			.find(query)
			.toArray();

		// Project the missed-interest catch-up onto the response
		const now = new Date();
		const updatedInvestments = investments.map((investment) => {
			if (
				investment.status === "active" &&
				investment.lastInterestCalculation
			) {
				const lastCalc = new Date(investment.lastInterestCalculation);
				const daysSinceLastCalc = Math.floor(
					(now - lastCalc) / (1000 * 60 * 60 * 24),
				);

				if (daysSinceLastCalc > 0 && investment.dailyInterestAmount) {
					const missedInterest =
						investment.dailyInterestAmount * daysSinceLastCalc;
					investment.currentValue =
						(investment.currentValue || investment.amount) + missedInterest;
					investment.totalInterestEarned =
						(investment.totalInterestEarned || 0) + missedInterest;
				}
			}
			return investment;
		});

		return NextResponse.json({ investments: updatedInvestments });
	} catch (error) {
		console.error("GET /api/investments error:", error);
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

		const { amount, investmentId } = await request.json();

		if (!amount || !investmentId) {
			return NextResponse.json(
				{ error: "Amount and investment ID are required" },
				{ status: 400 },
			);
		}

		const numericAmount = Number(amount);
		if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
			return NextResponse.json(
				{ error: "Amount must be a positive number" },
				{ status: 400 },
			);
		}

		if (!ObjectId.isValid(investmentId)) {
			return NextResponse.json(
				{ error: "Invalid investment plan ID" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();

		const investmentPlan = await db
			.collection("admin_investments")
			.findOne({ _id: new ObjectId(investmentId) });

		if (!investmentPlan) {
			return NextResponse.json(
				{ error: "Investment plan not found" },
				{ status: 404 },
			);
		}

		// The user must exist, be active, and have sufficient savings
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

		if ((user.savingsBalance || 0) < numericAmount) {
			return NextResponse.json(
				{ error: "Insufficient savings balance" },
				{ status: 400 },
			);
		}

		// Calculate daily interest
		const interestRate = investmentPlan.interestRate || 0;
		const dailyInterestRate = interestRate / 100 / 365;
		const dailyInterestAmount = numericAmount * dailyInterestRate;

		const durationInDays = investmentPlan.durationInDays || 30;
		const maturityDate = new Date();
		maturityDate.setDate(maturityDate.getDate() + durationInDays);

		const newInvestment = {
			userId: String(authResult.userId), // keep as string for cross-route compatibility
			amount: numericAmount,
			investmentId: investmentPlan._id.toString(),
			investmentName: investmentPlan.name,
			interestRate: investmentPlan.interestRate,
			investmentType: investmentPlan.type,
			currentValue: numericAmount,
			dailyInterestRate,
			dailyInterestAmount,
			totalInterestEarned: 0,
			lastInterestCalculation: new Date(),
			startDate: new Date(),
			maturityDate,
			status: "active",
			image: investmentPlan.image || null,
			createdAt: new Date(),
			updatedAt: new Date(),
		};

		const result = await db.collection("investments").insertOne(newInvestment);

		await db.collection("users").updateOne(
			{ _id: new ObjectId(authResult.userId) },
			{
				$inc: {
					savingsBalance: -numericAmount,
					totalInvestment: numericAmount,
				},
			},
		);

		// Notify admin-side users of the new investment
		await notifyAdminInvestmentRequest({
			investmentId: result.insertedId.toString(),
			amount: numericAmount,
			customerId: authResult.userId.toString(),
			customerName:
				`${user.firstName || ""} ${user.lastName || ""}`.trim() ||
				user.email ||
				"A customer",
			customerEmail: user.email || "",
		});

		return NextResponse.json(
			{
				message: "Investment created successfully",
				investmentId: result.insertedId,
				investment: newInvestment,
			},
			{ status: 201 },
		);
	} catch (error) {
		console.error("POST /api/investments error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
