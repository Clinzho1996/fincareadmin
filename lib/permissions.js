// lib/permissions.js

export const PERMISSIONS = {
	STAFF_MANAGE: "staff.manage",
	ROLES_MANAGE: "roles.manage",
	CUSTOMERS_VIEW: "customers.view",
	CUSTOMERS_CREATE: "customers.create",
	CUSTOMERS_EDIT: "customers.edit",
	CUSTOMERS_DELETE: "customers.delete",
	ONBOARDING_RECOMMEND: "onboarding.recommend",
	ONBOARDING_APPROVE: "onboarding.approve",
	LOANS_VIEW: "loans.view",
	LOANS_APPROVE: "loans.approve",
	LOANS_REJECT: "loans.reject",
	INVESTMENTS_VIEW: "investments.view",
	INVESTMENTS_APPROVE: "investments.approve",
	INVESTMENTS_VIEW_ALL: "investments.view_all",
	SAVINGS_VIEW: "savings.view",
	SAVINGS_VIEW_ALL: "savings.view_all",
	AUCTIONS_VIEW: "auctions.view",
	AUCTIONS_CREATE: "auctions.create",
	AUCTIONS_MANAGE: "auctions.manage",
	WITHDRAWALS_APPROVE: "withdrawals.approve",
	ACTIVITIES_VIEW_ALL: "activities.view_all",
};

export const PERMISSION_GROUPS = [
	{
		label: "Staff & roles",
		permissions: [
			{
				key: PERMISSIONS.STAFF_MANAGE,
				label: "Manage staff",
				description: "Add, edit, suspend, delete staff accounts",
			},
			{
				key: PERMISSIONS.ROLES_MANAGE,
				label: "Manage roles",
				description: "Create roles and assign permissions",
			},
		],
	},
	{
		label: "Customers & onboarding",
		permissions: [
			{
				key: PERMISSIONS.CUSTOMERS_VIEW,
				label: "View customers",
				description: "See the customer list and details",
			},
			{
				key: PERMISSIONS.CUSTOMERS_CREATE,
				label: "Create customers",
				description: "Add new customer records",
			},
			{
				key: PERMISSIONS.CUSTOMERS_EDIT,
				label: "Edit customers",
				description: "Update customer details and KYC",
			},
			{
				key: PERMISSIONS.CUSTOMERS_DELETE,
				label: "Delete customers",
				description: "Delete customer records",
			},
			{
				key: PERMISSIONS.ONBOARDING_RECOMMEND,
				label: "Recommend onboarding",
				description: "Submit new clients for approval",
			},
			{
				key: PERMISSIONS.ONBOARDING_APPROVE,
				label: "Approve onboarding",
				description: "Approve or decline onboarding recommendations",
			},
		],
	},
	{
		label: "Loans, investments & withdrawals",
		permissions: [
			{
				key: PERMISSIONS.LOANS_VIEW,
				label: "View loans",
				description: "See loan applications and details",
			},
			{
				key: PERMISSIONS.LOANS_APPROVE,
				label: "Approve loans",
				description: "Final approval on loan applications",
			},
			{
				key: PERMISSIONS.LOANS_REJECT,
				label: "Reject loans",
				description: "Decline loan applications",
			},
			{
				key: PERMISSIONS.INVESTMENTS_VIEW,
				label: "View investments",
				description: "See their own investment records",
			},
			{
				key: PERMISSIONS.INVESTMENTS_VIEW_ALL,
				label: "View all investments",
				description: "See every customer's investments",
			},
			{
				key: PERMISSIONS.INVESTMENTS_APPROVE,
				label: "Approve investments",
				description: "Final approval on investment requests",
			},
			{
				key: PERMISSIONS.SAVINGS_VIEW,
				label: "View savings",
				description: "See their own savings records",
			},
			{
				key: PERMISSIONS.SAVINGS_VIEW_ALL,
				label: "View all savings",
				description: "See every customer's savings",
			},
			{
				key: PERMISSIONS.WITHDRAWALS_APPROVE,
				label: "Approve withdrawals",
				description: "Final approval on withdrawal requests",
			},
		],
	},
	{
		label: "Auctions",
		permissions: [
			{
				key: PERMISSIONS.AUCTIONS_VIEW,
				label: "View auctions",
				description: "Browse active auctions",
			},
			{
				key: PERMISSIONS.AUCTIONS_CREATE,
				label: "Create auctions",
				description: "Put an investment up for auction",
			},
			{
				key: PERMISSIONS.AUCTIONS_MANAGE,
				label: "Manage auctions",
				description: "Edit or delete any auction",
			},
		],
	},
	{
		label: "Oversight",
		permissions: [
			{
				key: PERMISSIONS.ACTIVITIES_VIEW_ALL,
				label: "View all activities",
				description:
					"Read access to onboarding, applications and activity logs",
			},
		],
	},
];

export const DEFAULT_ROLE_PERMISSIONS = {
	super_admin: Object.values(PERMISSIONS),
	director: [
		PERMISSIONS.CUSTOMERS_VIEW,
		PERMISSIONS.LOANS_VIEW,
		PERMISSIONS.LOANS_APPROVE,
		PERMISSIONS.LOANS_REJECT,
		PERMISSIONS.INVESTMENTS_VIEW,
		PERMISSIONS.INVESTMENTS_VIEW_ALL,
		PERMISSIONS.INVESTMENTS_APPROVE,
		PERMISSIONS.SAVINGS_VIEW,
		PERMISSIONS.SAVINGS_VIEW_ALL,
		PERMISSIONS.AUCTIONS_VIEW,
		PERMISSIONS.AUCTIONS_MANAGE,
		PERMISSIONS.WITHDRAWALS_APPROVE,
		PERMISSIONS.ONBOARDING_APPROVE,
		PERMISSIONS.ACTIVITIES_VIEW_ALL,
	],
	general_manager: [
		PERMISSIONS.CUSTOMERS_VIEW,
		PERMISSIONS.ONBOARDING_APPROVE,
		PERMISSIONS.LOANS_VIEW,
		PERMISSIONS.INVESTMENTS_VIEW,
		PERMISSIONS.INVESTMENTS_VIEW_ALL,
		PERMISSIONS.SAVINGS_VIEW,
		PERMISSIONS.SAVINGS_VIEW_ALL,
		PERMISSIONS.AUCTIONS_VIEW,
		PERMISSIONS.ACTIVITIES_VIEW_ALL,
	],
	admin: [
		PERMISSIONS.CUSTOMERS_VIEW,
		PERMISSIONS.CUSTOMERS_CREATE,
		PERMISSIONS.CUSTOMERS_EDIT,
		PERMISSIONS.ONBOARDING_RECOMMEND,
		PERMISSIONS.LOANS_VIEW,
		PERMISSIONS.INVESTMENTS_VIEW,
		PERMISSIONS.SAVINGS_VIEW,
		PERMISSIONS.AUCTIONS_VIEW,
		PERMISSIONS.AUCTIONS_CREATE,
		PERMISSIONS.AUCTIONS_MANAGE,
	],
};

export const REQUIRED_DIRECTOR_APPROVALS = 2;

/* ---------- Role / permission helpers ---------- */

export function isDirectorRole(role) {
	return role === "director";
}

export function canApproveLoans(role) {
	return role === "director" || role === "super_admin";
}

export function canRejectLoans(role) {
	return role === "director" || role === "super_admin";
}

export function approvalsNeeded(role) {
	return role === "super_admin" ? 1 : REQUIRED_DIRECTOR_APPROVALS;
}

// Checks built-in roles only. For custom roles, use hasPermissionWithDb.
export function hasPermission(role, permission) {
	if (!role) return false;
	if (role === "super_admin") return true;
	const perms = DEFAULT_ROLE_PERMISSIONS[role] || [];
	return perms.includes(permission);
}

// Checks built-in roles + custom roles stored in the `roles` collection.
export async function hasPermissionWithDb(db, role, permission) {
	if (!role) return false;
	if (role === "super_admin") return true;

	const builtIn = DEFAULT_ROLE_PERMISSIONS[role];
	if (builtIn) return builtIn.includes(permission);

	const custom = await db.collection("roles").findOne({ key: role });
	return Boolean(custom?.permissions?.includes(permission));
}

// Convenience: check several permissions, pass if any is granted.
export async function hasAnyPermissionWithDb(db, role, permissions) {
	for (const permission of permissions) {
		if (await hasPermissionWithDb(db, role, permission)) return true;
	}
	return false;
}
