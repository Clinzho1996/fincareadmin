// lib/admin-notifications.js
import { connectToDatabase } from "./mongodb";

/**
 * Create an inbox notification for admin-side users.
 * Call from mobile-app routes: signup, loan application, KYC, etc.
 *
 * @param {object} payload
 * @param {string} payload.type        "signup" | "loan_request" | "investment_request" | "withdrawal_request" | "kyc_submitted" | "general"
 * @param {string} payload.title       Short headline
 * @param {string} payload.message     Body text
 * @param {string} [payload.customerId]
 * @param {string} [payload.customerName]
 * @param {string} [payload.customerEmail]
 * @param {string} [payload.referenceId]  e.g. loan _id, investment _id
 * @param {string} [payload.link]         Admin page to open (e.g. /admin/loans/123)
 * @param {string[]} [payload.roles]      Limit to specific admin roles; omit for all active admins
 */
export async function createAdminNotification(payload) {
	const {
		type = "general",
		title,
		message,
		customerId = null,
		customerName = null,
		customerEmail = null,
		referenceId = null,
		link = null,
		roles = null,
	} = payload;

	if (!title || !message) {
		throw new Error("Admin notification requires title and message");
	}

	try {
		const { db } = await connectToDatabase();

		const filter = { isActive: { $ne: false } };
		if (Array.isArray(roles) && roles.length > 0) {
			filter.role = { $in: roles };
		}

		const recipients = await db
			.collection("admin_users")
			.find(filter, { projection: { email: 1 } })
			.toArray();

		if (recipients.length === 0) return 0;

		const now = new Date();
		const docs = recipients
			.filter((r) => r.email)
			.map((r) => ({
				recipientEmail: r.email,
				type,
				title,
				message,
				customerId,
				customerName,
				customerEmail,
				referenceId,
				link,
				read: false,
				createdAt: now,
			}));

		const result = await db.collection("admin_notifications").insertMany(docs);
		return result.insertedCount;
	} catch (error) {
		console.error("Error creating admin notification:", error);
		return 0;
	}
}

/* ---------- Convenience wrappers for the common events ---------- */

export function notifyAdminNewSignup({
	customerId,
	customerName,
	customerEmail,
}) {
	return createAdminNotification({
		type: "signup",
		title: "New customer registered",
		message: `${customerName} just signed up (${customerEmail}).`,
		customerId,
		customerName,
		customerEmail,
		link: customerId ? `/customers/${customerId}` : null,
		roles: ["admin", "general_manager", "super_admin"],
	});
}

export function notifyAdminLoanRequest({
	loanId,
	loanAmount,
	customerId,
	customerName,
	customerEmail,
}) {
	return createAdminNotification({
		type: "loan_request",
		title: "New loan application",
		message: `${customerName} applied for a ₦${Number(loanAmount).toLocaleString()} loan.`,
		customerId,
		customerName,
		customerEmail,
		referenceId: loanId,
		link: `/admin/loans/${loanId}`,
		// Loans are approved by directors; admins need to see them too
		roles: ["director", "admin", "super_admin"],
	});
}

export function notifyAdminInvestmentRequest({
	investmentId,
	amount,
	customerId,
	customerName,
	customerEmail,
}) {
	return createAdminNotification({
		type: "investment_request",
		title: "New investment request",
		message: `${customerName} requested an investment of ₦${Number(amount).toLocaleString()}.`,
		customerId,
		customerName,
		customerEmail,
		referenceId: investmentId,
		roles: ["director", "general_manager", "super_admin"],
	});
}

export function notifyAdminWithdrawalRequest({
	withdrawalId,
	amount,
	customerId,
	customerName,
	customerEmail,
}) {
	return createAdminNotification({
		type: "withdrawal_request",
		title: "Withdrawal request",
		message: `${customerName} requested a withdrawal of ₦${Number(amount).toLocaleString()}.`,
		customerId,
		customerName,
		customerEmail,
		referenceId: withdrawalId,
		roles: ["director", "super_admin"],
	});
}

export function notifyAdminKycSubmitted({
	customerId,
	customerName,
	customerEmail,
}) {
	return createAdminNotification({
		type: "kyc_submitted",
		title: "KYC submitted",
		message: `${customerName} submitted KYC documents for review.`,
		customerId,
		customerName,
		customerEmail,
		link: `/customers/${customerId}`,
		roles: ["admin", "general_manager", "super_admin"],
	});
}
