// app/api/admin/analytics/loans/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

const LOAN_INTEREST_RATE = 0.1;
const LOAN_PROCESSING_FEE_RATE = 0.01;
const DEFAULT_LOAN_DURATION = 12;

export async function GET(request) {
	try {
		const token = await getToken({ req: request });
		if (!token || (token.role !== "admin" && token.role !== "super_admin")) {
			return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
		}

		const { db } = await connectToDatabase();

		const loans = await db.collection("loans").find({}).toArray();

		const analytics = processLoansAnalytics(loans);

		return NextResponse.json({
			status: "success",
			data: analytics,
		});
	} catch (error) {
		console.error("Loan analytics error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

function parseDuration(raw) {
	if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
	const match = String(raw ?? "").match(/(\d+)/);
	const n = match ? parseInt(match[1], 10) : NaN;
	return Number.isFinite(n) && n > 0 ? n : DEFAULT_LOAN_DURATION;
}

function processLoansAnalytics(loans) {
	const now = new Date();
	const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);

	// Recent window is only used for the "recent" card, not the totals.
	const recentLoans = loans.filter(
		(loan) => loan.createdAt && new Date(loan.createdAt) >= thirtyDaysAgo,
	);

	// Summary spans ALL loans, not just the last 30 days.
	const summary = {
		total: loans.length,
		recentCount: recentLoans.length,
		totalPrincipal: 0,
		totalInterest: 0,
		totalProcessingFees: 0,
		pendingProcessingFees: 0,
		totalLoanAmount: 0,
		unpaidFeeCount: 0,
		avgLoanAmount: 0,
		avgDuration: 0,
		approvalRate: 0,
		pendingCount: 0,
	};

	const statusBreakdown = {};
	const monthlyTrend = {};

	for (const loan of loans) {
		const duration = parseDuration(loan.duration);

		// loanAmount may be a string in some records — coerce.
		const loanAmount = Number(loan.loanAmount) || 0;

		const details = loan.loanDetails || {};

		const processingFee =
			Number(details.processingFee) || loanAmount * LOAN_PROCESSING_FEE_RATE;

		const interestAmount =
			Number(details.interestAmount) ||
			loanAmount * LOAN_INTEREST_RATE * (duration / 12);

		const totalLoanAmount =
			Number(details.totalLoanAmount) || loanAmount + interestAmount;

		const processingFeePaid = details.processingFeePaid === true;

		summary.totalPrincipal += loanAmount;
		summary.totalInterest += interestAmount;
		summary.totalProcessingFees += processingFee;
		summary.totalLoanAmount += totalLoanAmount;
		summary.avgDuration += duration;

		if (!processingFeePaid) {
			summary.pendingProcessingFees += processingFee;
			summary.unpaidFeeCount += 1;
		}

		const status = loan.status || "unknown";
		if (!statusBreakdown[status]) {
			statusBreakdown[status] = { count: 0, totalAmount: 0 };
		}
		statusBreakdown[status].count += 1;
		statusBreakdown[status].totalAmount += loanAmount;

		if (loan.createdAt) {
			const d = new Date(loan.createdAt);
			const key = `${d.getFullYear()}-${d.getMonth() + 1}`;
			if (!monthlyTrend[key]) {
				monthlyTrend[key] = {
					loanCount: 0,
					totalPrincipal: 0,
					totalApproved: 0,
					totalPending: 0,
				};
			}
			monthlyTrend[key].loanCount += 1;
			monthlyTrend[key].totalPrincipal += loanAmount;
			if (status === "approved") monthlyTrend[key].totalApproved += 1;
			if (status === "pending") monthlyTrend[key].totalPending += 1;
		}
	}

	summary.avgLoanAmount =
		loans.length > 0 ? summary.totalPrincipal / loans.length : 0;
	summary.avgDuration =
		loans.length > 0 ? summary.avgDuration / loans.length : 0;

	const approved = statusBreakdown.approved?.count || 0;
	const rejected = statusBreakdown.rejected?.count || 0;
	summary.approvalRate =
		approved + rejected > 0 ? (approved / (approved + rejected)) * 100 : 0;
	summary.pendingCount = statusBreakdown.pending?.count || 0;

	return {
		period: "all",
		loans: Object.entries(statusBreakdown).map(([status, data]) => ({
			_id: { status },
			count: data.count,
			totalPrincipal: data.totalAmount,
		})),
		statusBreakdown: Object.entries(statusBreakdown).map(([status, data]) => ({
			_id: status,
			count: data.count,
			totalAmount: data.totalAmount,
		})),
		monthlyTrend: Object.entries(monthlyTrend).map(([key, data]) => {
			const [year, month] = key.split("-");
			return {
				_id: { year: parseInt(year, 10), month: parseInt(month, 10) },
				...data,
			};
		}),
		summary,
		metrics: {
			interestRate: LOAN_INTEREST_RATE,
			processingFeeRate: LOAN_PROCESSING_FEE_RATE,
		},
	};
}
