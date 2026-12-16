// app/api/admin/loans/[id]/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

/* ---------- Helpers (must match loans/route.js) ---------- */

function normalizeDuration(raw, fallback = 12) {
	if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
	const parsed = parseInt(String(raw ?? "").replace(/[^\d]/g, ""), 10);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeLoan(loan) {
	return {
		...loan,
		duration: normalizeDuration(loan.duration),
		durationUnit: loan.durationUnit === "days" ? "days" : "months",
		directorApprovals: Array.isArray(loan.directorApprovals)
			? loan.directorApprovals
			: [],
	};
}

const isFiniteNumber = (v) => typeof v === "number" && Number.isFinite(v);

function hasCompleteLoanDetails(loan) {
	const d = loan.loanDetails;
	return (
		d &&
		isFiniteNumber(d.interestAmount) &&
		isFiniteNumber(d.totalLoanAmount) &&
		isFiniteNumber(d.remainingBalance) &&
		isFiniteNumber(d.monthlyInstallment)
	);
}

const calculateLoanDetails = async (db, loan) => {
	const settings = await db
		.collection("settings")
		.findOne({ type: "loan_settings" });

	const LOAN_INTEREST_RATE = settings ? settings.interestRate / 100 : 0.1;
	const LOAN_PROCESSING_FEE_RATE = settings
		? settings.processingFeeRate / 100
		: 0.01;

	const principalAmount = Number(loan.loanAmount) || 0;
	const duration = normalizeDuration(loan.duration);

	const processingFee = principalAmount * LOAN_PROCESSING_FEE_RATE;
	const interestAmount = principalAmount * LOAN_INTEREST_RATE * (duration / 12);
	const totalLoanAmount = principalAmount + interestAmount;
	const monthlyInstallment = duration > 0 ? totalLoanAmount / duration : 0;

	return {
		principalAmount,
		processingFee,
		interestRate: LOAN_INTEREST_RATE,
		interestAmount,
		totalLoanAmount,
		monthlyInstallment,
		remainingBalance: totalLoanAmount,
		paidAmount: 0,
		processingFeePaid: false,
		...loan.loanDetails,
	};
};

/* ---------- GET ---------- */

export async function GET(request, { params }) {
	try {
		const token = await getToken({ req: request });

		if (
			!token ||
			!["super_admin", "director", "general_manager", "admin"].includes(
				token.role,
			)
		) {
			return NextResponse.json(
				{ error: "Unauthorized. Admin access required." },
				{ status: 403 },
			);
		}

		const { db } = await connectToDatabase();
		const { id } = await params;

		if (!id || !ObjectId.isValid(id)) {
			return NextResponse.json({ error: "Invalid loan ID" }, { status: 400 });
		}

		const rawLoan = await db
			.collection("loans")
			.findOne({ _id: new ObjectId(id) });

		if (!rawLoan) {
			return NextResponse.json({ error: "Loan not found" }, { status: 404 });
		}

		const loan = normalizeLoan(rawLoan);
		const enhancedLoan = hasCompleteLoanDetails(loan)
			? loan
			: { ...loan, loanDetails: await calculateLoanDetails(db, loan) };

		return NextResponse.json({
			status: "success",
			data: enhancedLoan,
		});
	} catch (error) {
		console.error("GET /api/admin/loans/[id] error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
