// app/api/admin/loans/repayments/route.js
export const dynamic = "force-dynamic";

import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";

async function adminOnly(request) {
	const token = await getToken({ req: request });
	if (!token || (token.role !== "super_admin" && token.role !== "admin")) {
		return { error: "Unauthorized. Admin access required.", status: 403 };
	}
	return { userId: token.sub, role: token.role };
}

/* ---------- GET ---------- */

export async function GET(request) {
	try {
		const authResult = await adminOnly(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		const { searchParams } = new URL(request.url);
		const statusParam = searchParams.get("status") || "pending_review";
		const page = parseInt(searchParams.get("page")) || 1;
		const limit = parseInt(searchParams.get("limit")) || 50;
		const loanId = searchParams.get("loanId");

		const { db } = await connectToDatabase();

		const matchQuery = {};

		// Accept "pending_review", "pending", "approved", "rejected", "all"
		if (statusParam === "pending_review") {
			matchQuery.status = { $in: ["pending_review", "pending"] };
		} else if (statusParam !== "all") {
			matchQuery.status = statusParam;
		}

		if (loanId) {
			if (!ObjectId.isValid(loanId)) {
				return NextResponse.json({ error: "Invalid loan ID" }, { status: 400 });
			}
			matchQuery.loanId = new ObjectId(loanId);
		}

		const repayments = await db
			.collection("loan_repayments")
			.aggregate([
				{ $match: matchQuery },
				{ $sort: { submittedAt: -1 } },
				{ $skip: (page - 1) * limit },
				{ $limit: limit },
				{
					$lookup: {
						from: "loans",
						localField: "loanId",
						foreignField: "_id",
						as: "loan",
					},
				},
				{
					$lookup: {
						from: "users",
						localField: "userId",
						foreignField: "_id",
						as: "user",
					},
				},
				{
					$project: {
						_id: 1,
						amount: 1,
						proofImage: 1,
						status: 1,
						submittedAt: 1,
						reviewedAt: 1,
						reviewNotes: 1,
						fileName: 1,
						"loan._id": 1,
						"loan.loanAmount": 1,
						"loan.purpose": 1,
						"loan.loanDetails": 1,
						"loan.borrowerDetails": 1,
						"user._id": 1,
						"user.firstName": 1,
						"user.lastName": 1,
						"user.email": 1,
					},
				},
			])
			.toArray();

		const total = await db
			.collection("loan_repayments")
			.countDocuments(matchQuery);

		return NextResponse.json({
			status: "success",
			repayments,
			pagination: {
				page,
				limit,
				total,
				pages: Math.ceil(total / limit),
			},
		});
	} catch (error) {
		console.error("Admin GET repayments error:", error);
		return NextResponse.json(
			{ error: "Internal server error: " + error.message },
			{ status: 500 },
		);
	}
}

/* ---------- PATCH (approve / reject) ---------- */

export async function PATCH(request) {
	try {
		const authResult = await adminOnly(request);
		if (authResult.error) {
			return NextResponse.json(
				{ error: authResult.error },
				{ status: authResult.status },
			);
		}

		const { repaymentId, status, reviewNotes } = await request.json();

		if (
			!repaymentId ||
			!ObjectId.isValid(repaymentId) ||
			!["approved", "rejected"].includes(status)
		) {
			return NextResponse.json(
				{ error: "Valid repayment ID and status are required" },
				{ status: 400 },
			);
		}

		const { db } = await connectToDatabase();

		const repayment = await db
			.collection("loan_repayments")
			.findOne({ _id: new ObjectId(repaymentId) });

		if (!repayment) {
			return NextResponse.json(
				{ error: "Repayment not found" },
				{ status: 404 },
			);
		}

		const updateData = {
			status,
			reviewedAt: new Date(),
			reviewedBy: new ObjectId(authResult.userId),
			updatedAt: new Date(),
		};

		if (reviewNotes) updateData.reviewNotes = reviewNotes;

		await db
			.collection("loan_repayments")
			.updateOne({ _id: new ObjectId(repaymentId) }, { $set: updateData });

		let isFullyPaid = false;

		if (status === "approved") {
			// Repayment may store loanId as string or ObjectId — try both
			const loanObjectId =
				repayment.loanId instanceof ObjectId
					? repayment.loanId
					: new ObjectId(String(repayment.loanId));

			const loan = await db.collection("loans").findOne({ _id: loanObjectId });

			if (loan) {
				const currentBalance = Number(
					loan.loanDetails?.remainingBalance ??
						loan.loanDetails?.totalLoanAmount ??
						0,
				);
				const amount = Number(repayment.amount) || 0;
				const newBalance = Math.max(0, currentBalance - amount);
				isFullyPaid = newBalance <= 0;

				await db.collection("loans").updateOne(
					{ _id: loanObjectId },
					{
						$set: {
							"loanDetails.remainingBalance": newBalance,
							"loanDetails.paidAmount":
								(Number(loan.loanDetails?.paidAmount) || 0) + amount,
							status: isFullyPaid ? "completed" : "active",
							updatedAt: new Date(),
						},
						$push: {
							payments: {
								amount,
								type: "repayment",
								date: new Date(),
								description: "Monthly loan repayment",
								repaymentId: repayment._id,
							},
						},
					},
				);
			}
		}

		return NextResponse.json({
			status: "success",
			message: `Repayment ${status} successfully`,
			isFullyPaid,
		});
	} catch (error) {
		console.error("Admin PATCH repayment error:", error);
		return NextResponse.json(
			{ error: "Internal server error: " + error.message },
			{ status: 500 },
		);
	}
}
