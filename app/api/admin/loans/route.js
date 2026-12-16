// app/api/admin/loans/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import nodemailer from "nodemailer";

/* ---------- Helpers ---------- */

// "5 months" / "5" / 5 / null → 5 (number) ; otherwise fallback 12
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

/* ---------- GET (list) ---------- */

export async function GET(request) {
	try {
		const token = await getToken({ req: request });

		if (!token || token.role !== "super_admin") {
			return NextResponse.json(
				{ error: "Unauthorized. Admin access required." },
				{ status: 403 },
			);
		}

		const { db } = await connectToDatabase();
		const { searchParams } = new URL(request.url);

		const page = parseInt(searchParams.get("page")) || 1;
		const limit = parseInt(searchParams.get("limit")) || 10;
		const skip = (page - 1) * limit;

		const search = searchParams.get("search") || "";
		const status = searchParams.get("status") || "";
		const processingFeePaid = searchParams.get("processingFeePaid") || "";

		const filter = {};

		if (status && status !== "all") {
			filter.status = status;
		}

		if (processingFeePaid !== "") {
			filter["loanDetails.processingFeePaid"] = processingFeePaid === "true";
		}

		if (search) {
			filter.$or = [
				{ "borrowerDetails.fullName": { $regex: search, $options: "i" } },
				{ "borrowerDetails.email": { $regex: search, $options: "i" } },
				{ "borrowerDetails.phone": { $regex: search, $options: "i" } },
			];
			// Only add the ObjectId search when it's a valid id
			if (ObjectId.isValid(search)) {
				filter.$or.push({ _id: new ObjectId(search) });
			}
		}

		const total = await db.collection("loans").countDocuments(filter);

		const loans = await db
			.collection("loans")
			.find(filter)
			.sort({ createdAt: -1 })
			.skip(skip)
			.limit(limit)
			.toArray();

		const enhancedLoans = await Promise.all(
			loans.map(async (rawLoan) => {
				const loan = normalizeLoan(rawLoan);
				if (!hasCompleteLoanDetails(loan)) {
					return {
						...loan,
						loanDetails: await calculateLoanDetails(db, loan),
					};
				}
				return loan;
			}),
		);

		return NextResponse.json({
			status: "success",
			loans: enhancedLoans,
			pagination: {
				page,
				limit,
				total,
				pages: Math.ceil(total / limit),
			},
		});
	} catch (error) {
		console.error("GET /api/admin/loans error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- PATCH (status / fee / liquidate / resend) ---------- */

export async function PATCH(request) {
	try {
		const token = await getToken({ req: request });

		if (!token || token.role !== "super_admin") {
			return NextResponse.json(
				{ error: "Unauthorized. Admin access required." },
				{ status: 403 },
			);
		}

		const { db } = await connectToDatabase();
		const { loanId, status, action, processingFeePaid } = await request.json();

		if (!loanId || !ObjectId.isValid(loanId)) {
			return NextResponse.json(
				{ error: "Valid loan ID is required" },
				{ status: 400 },
			);
		}

		const rawLoan = await db
			.collection("loans")
			.findOne({ _id: new ObjectId(loanId) });

		if (!rawLoan) {
			return NextResponse.json({ error: "Loan not found" }, { status: 404 });
		}

		const loan = normalizeLoan(rawLoan);

		if (action === "update-processing-fee") {
			return handleProcessingFeeUpdate(db, loan, processingFeePaid);
		}

		if (action === "liquidate") {
			return handleAdminLiquidation(db, loan);
		}

		if (action === "resend-email") {
			return handleResendEmail(loan);
		}

		if (!status) {
			return NextResponse.json(
				{ error: "Status is required for status updates" },
				{ status: 400 },
			);
		}

		return handleStatusUpdate(db, loan, status);
	} catch (error) {
		console.error("PATCH /api/admin/loans error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}

/* ---------- Shared calculation ---------- */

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

/* ---------- Action handlers ---------- */

async function handleStatusUpdate(db, loan, status) {
	if (status === "approved" && loan.status !== "approved") {
		const loanDetails = await calculateLoanDetails(db, loan);

		await db.collection("loans").updateOne(
			{ _id: loan._id },
			{
				$set: {
					status,
					loanDetails,
					updatedAt: new Date(),
				},
			},
		);

		await db
			.collection("users")
			.updateOne(
				{ _id: new ObjectId(loan.userId) },
				{ $inc: { totalLoans: Number(loan.loanAmount) } },
			);

		await sendLoanApprovalEmail({ ...loan, loanDetails });
	} else {
		await db
			.collection("loans")
			.updateOne(
				{ _id: loan._id },
				{ $set: { status, updatedAt: new Date() } },
			);
	}

	return NextResponse.json({
		message: "Loan status updated successfully",
	});
}

/* ---------- DELETE (bulk) ---------- */

export async function DELETE(request) {
	try {
		const token = await getToken({ req: request });

		if (!token || token.role !== "super_admin") {
			return NextResponse.json(
				{ error: "Unauthorized. Admin access required." },
				{ status: 403 },
			);
		}

		const body = await request.json().catch(() => null);
		const rawIds = body?.loanIds;

		if (!Array.isArray(rawIds) || rawIds.length === 0) {
			return NextResponse.json(
				{ error: "loanIds must be a non-empty array" },
				{ status: 400 },
			);
		}

		// Reject the whole request if any id is malformed
		const invalid = rawIds.filter((id) => !ObjectId.isValid(id));
		if (invalid.length > 0) {
			return NextResponse.json(
				{ error: "One or more loan IDs are invalid" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();
		const objectIds = rawIds.map((id) => new ObjectId(id));

		const result = await db.collection("loans").deleteMany({
			_id: { $in: objectIds },
		});

		const deletedCount = result.deletedCount || 0;
		const failedCount = rawIds.length - deletedCount;

		return NextResponse.json({
			status: "success",
			deletedCount,
			failedCount,
			message: `Deleted ${deletedCount} loan${deletedCount === 1 ? "" : "s"}.`,
		});
	} catch (error) {
		console.error("DELETE /api/admin/loans error:", error);
		return NextResponse.json(
			{ error: "Internal server error" },
			{ status: 500 },
		);
	}
}
async function handleProcessingFeeUpdate(db, loan, processingFeePaid) {
	if (typeof processingFeePaid !== "boolean") {
		return NextResponse.json(
			{ error: "processingFeePaid must be a boolean" },
			{ status: 400 },
		);
	}

	await db.collection("loans").updateOne(
		{ _id: loan._id },
		{
			$set: {
				"loanDetails.processingFeePaid": processingFeePaid,
				updatedAt: new Date(),
			},
		},
	);

	return NextResponse.json({
		message: "Processing fee status updated successfully",
		processingFeePaid,
	});
}

async function handleAdminLiquidation(db, loan) {
	if (loan.status !== "approved") {
		return NextResponse.json(
			{ error: "Only approved loans can be liquidated" },
			{ status: 400 },
		);
	}

	// Ensure details exist before reading remainingBalance
	const details = hasCompleteLoanDetails(loan)
		? loan.loanDetails
		: await calculateLoanDetails(db, loan);
	const remaining = Number(details.remainingBalance) || 0;
	const halfCredit = remaining / 2;

	await db.collection("loans").updateOne(
		{ _id: loan._id },
		{
			$set: {
				status: "liquidated",
				"loanDetails.remainingBalance": 0,
				"loanDetails.paidAmount":
					(Number(details.paidAmount) || 0) + halfCredit,
				updatedAt: new Date(),
			},
			$push: {
				payments: {
					amount: halfCredit,
					type: "liquidation",
					date: new Date(),
					description: "Admin-initiated mid-year liquidation (50% credit)",
				},
			},
		},
	);

	await db
		.collection("users")
		.updateOne(
			{ _id: new ObjectId(loan.userId) },
			{ $inc: { totalLoans: -Number(halfCredit) } },
		);

	return NextResponse.json({
		message: "Loan liquidated successfully",
		creditAmount: halfCredit.toFixed(2),
	});
}

async function handleResendEmail(loan) {
	if (loan.status !== "approved") {
		return NextResponse.json(
			{ error: "Can only resend emails for approved loans" },
			{ status: 400 },
		);
	}

	await sendLoanApprovalEmail(loan);

	return NextResponse.json({ message: "Email resent successfully" });
}

/* ---------- Email ---------- */

async function sendLoanApprovalEmail(loan) {
	try {
		const transporter = nodemailer.createTransport({
			service: "gmail",
			auth: {
				user: process.env.EMAIL_USER,
				pass: process.env.EMAIL_PASSWORD,
			},
		});

		await transporter.verify();

		const info = await transporter.sendMail({
			from: `"Fincare CMS" <${process.env.EMAIL_USER}>`,
			to: loan.borrowerDetails.email,
			subject: "Your Loan Application Has Been Approved",
			html: `
				<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
					<h2 style="color: #333;">Congratulations, ${loan.borrowerDetails.fullName}!</h2>
					<p>Your loan application has been <strong>approved</strong>.</p>
					<div style="background-color: #f5f5f5; padding: 15px; border-radius: 5px; margin: 15px 0;">
						<p><strong>Amount:</strong> ₦${Number(loan.loanAmount).toLocaleString()}</p>
						<p><strong>Interest:</strong> ₦${Number(loan.loanDetails.interestAmount).toLocaleString()}</p>
						<p><strong>Processing fee:</strong> ₦${Number(loan.loanDetails.processingFee).toLocaleString()}</p>
						<p><strong>Total repayment:</strong> ₦${Number(loan.loanDetails.totalLoanAmount).toLocaleString()}</p>
						<p><strong>Monthly Installment:</strong> ₦${Number(loan.loanDetails.monthlyInstallment).toLocaleString()}</p>
					</div>
					<hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
					<p style="color: #888; font-size: 12px;">
						If you did not request this loan, please contact support immediately.
					</p>
				</div>
			`,
		});

		console.log("Loan approval email sent:", info.messageId);
		return true;
	} catch (error) {
		console.error("Error sending loan approval email:", error);
		return false;
	}
}
