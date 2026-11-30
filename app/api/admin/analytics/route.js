// app/api/admin/analytics/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

// Any loan that has been disbursed and not rejected
const DISBURSED_STATUSES = ["approved", "active", "completed", "liquidated"];

export async function GET(request) {
	try {
		// Verify admin permissions
		const token = await getToken({ req: request });

		if (!token || (token.role !== "super_admin" && token.role !== "admin")) {
			return NextResponse.json(
				{ error: "Unauthorized. Admin access required." },
				{ status: 403 },
			);
		}

		const { db } = await connectToDatabase();

		const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

		// Run all queries in parallel
		const [
			totalLoansResult,
			previousLoansResult,
			pendingLoansCount,
			totalInvestmentResult,
			previousInvestmentResult,
			totalSavingsResult,
			previousSavingsResult,
			totalUsers,
			previousUsersCount,
			pendingWithdrawals,
			activeAuctions,
			pendingMemberships,
			recentTransactions,
		] = await Promise.all([
			// Total loans (any disbursed status)
			db
				.collection("loans")
				.aggregate([
					{ $match: { status: { $in: DISBURSED_STATUSES } } },
					{ $group: { _id: null, total: { $sum: "$loanAmount" } } },
				])
				.toArray(),

			// Loans from previous period
			db
				.collection("loans")
				.aggregate([
					{
						$match: {
							status: { $in: DISBURSED_STATUSES },
							createdAt: { $lt: thirtyDaysAgo },
						},
					},
					{ $group: { _id: null, total: { $sum: "$loanAmount" } } },
				])
				.toArray(),

			// Pending loans (awaiting approval)
			db.collection("loans").countDocuments({ status: "pending" }),

			// Total investment
			db
				.collection("investments")
				.aggregate([{ $group: { _id: null, total: { $sum: "$amount" } } }])
				.toArray(),

			// Investment from previous period
			db
				.collection("investments")
				.aggregate([
					{ $match: { createdAt: { $lt: thirtyDaysAgo } } },
					{ $group: { _id: null, total: { $sum: "$amount" } } },
				])
				.toArray(),

			// Total savings
			db
				.collection("users")
				.aggregate([
					{ $group: { _id: null, total: { $sum: "$savingsBalance" } } },
				])
				.toArray(),

			// Savings from previous period
			db
				.collection("users")
				.aggregate([
					{
						$match: {
							createdAt: { $lt: thirtyDaysAgo },
						},
					},
					{ $group: { _id: null, total: { $sum: "$savingsBalance" } } },
				])
				.toArray(),

			// Total users
			db.collection("users").countDocuments({ isEmailVerified: true }),

			// Users from previous period
			db.collection("users").countDocuments({
				isEmailVerified: true,
				createdAt: { $lt: thirtyDaysAgo },
			}),

			// Pending withdrawals
			db.collection("withdrawals").countDocuments({ status: "pending" }),

			// Active auctions
			db.collection("auctions").countDocuments({ status: "active" }),

			// Pending memberships
			db.collection("users").countDocuments({ membershipStatus: "pending" }),

			// Recent transactions (last 7 days)
			db
				.collection("transactions")
				.find({
					createdAt: {
						$gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
					},
				})
				.sort({ createdAt: -1 })
				.limit(10)
				.toArray(),
		]);

		const calculateChange = (current, previous) => {
			if (previous === 0) return current > 0 ? 100 : 0;
			return ((current - previous) / previous) * 100;
		};

		const totalLoanAmount = totalLoansResult[0]?.total || 0;
		const previousLoanAmount = previousLoansResult[0]?.total || 0;
		const totalInvestment = totalInvestmentResult[0]?.total || 0;
		const previousInvestment = previousInvestmentResult[0]?.total || 0;
		const totalSavings = totalSavingsResult[0]?.total || 0;
		const previousSavings = previousSavingsResult[0]?.total || 0;

		const analyticsData = {
			loans: {
				total: totalLoanAmount,
				change: calculateChange(totalLoanAmount, previousLoanAmount),
				pending: pendingLoansCount,
			},
			investment: {
				total: totalInvestment,
				change: calculateChange(totalInvestment, previousInvestment),
				active: activeAuctions,
			},
			savings: {
				total: totalSavings,
				change: calculateChange(totalSavings, previousSavings),
			},
			users: {
				total: totalUsers,
				change: calculateChange(totalUsers, previousUsersCount),
				pending: pendingMemberships,
			},
			// Kept on the response for anything else that may consume it
			pendingWithdrawals,
			recentTransactions: recentTransactions.map((transaction) => ({
				id: transaction._id,
				type: transaction.type,
				amount: transaction.amount,
				status: transaction.status,
				createdAt: transaction.createdAt,
				userId: transaction.userId,
			})),
			timestamp: new Date().toISOString(),
		};

		return NextResponse.json({
			status: "success",
			data: analyticsData,
		});
	} catch (error) {
		console.error("Analytics API error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
