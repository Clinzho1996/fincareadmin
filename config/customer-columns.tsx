"use client";

import { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal } from "lucide-react";

import Modal from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	IconAdjustmentsDollar,
	IconAlertCircle,
	IconAlertTriangle,
	IconEdit,
	IconEye,
	IconLoader2,
	IconRestore,
	IconTrash,
	IconUserPause,
} from "@tabler/icons-react";
import axios from "axios";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { type ComponentProps, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { CustomerDataTable } from "./customer-table";

// This type is used to define the shape of our data.
export type Customer = {
	_id: string;
	firstName: string;
	lastName: string;
	otherName?: string;
	email: string;
	phone: string;
	totalSavings: number;
	savingsBalance: number;
	totalInvestment: number;
	totalLoans: number;
	totalAuctions: number;
	membershipLevel: string;
	membershipStatus: string;
	isMember: string;
	createdAt: string;
	updatedAt: string;
	address?: string;
	gender?: string;
	account_number?: string;
	bank_name?: string;
	bvn?: string;
	profession?: string;
	source_of_income?: string;
	kycCompleted?: boolean;
	isExistingCustomer?: boolean;
	activeLoans?: number;
};

declare module "next-auth" {
	interface Session {
		accessToken?: string;
		role?: string;
	}
}

const currencyFormatter = new Intl.NumberFormat("en-NG", {
	style: "currency",
	currency: "NGN",
});
const formatCurrency = (amount: number) => currencyFormatter.format(amount);

const getFullName = (c?: Partial<Customer> | null) =>
	[c?.firstName, c?.lastName, c?.otherName].filter(Boolean).join(" ");

const toEditData = (customer: Customer) => ({
	id: customer._id,
	firstName: customer.firstName || "",
	lastName: customer.lastName || "",
	email: customer.email || "",
	phone: customer.phone || "",
	address: customer.address || "",
	gender: customer.gender || "",
	account_number: customer.account_number || "",
	bank_name: customer.bank_name || "",
	bvn: customer.bvn || "",
	profession: customer.profession || "",
	source_of_income: customer.source_of_income || "",
	kycCompleted: customer.kycCompleted || false,
	membershipLevel: customer.membershipLevel || "none",
	membershipStatus: customer.membershipStatus || "none",
});

// Kept as text while typing, so clearing a field doesn't silently become 0
const FINANCIAL_FIELDS = [
	{ key: "savingsBalance", label: "Savings balance" },
	{ key: "totalInvestment", label: "Total investments" },
	{ key: "totalLoans", label: "Total loans" },
	{ key: "totalAuctions", label: "Total auctions" },
] as const;

type FinancialKey = (typeof FINANCIAL_FIELDS)[number]["key"];
type FinancialValues = Record<FinancialKey, string>;

const toFinancialValues = (customer?: Customer): FinancialValues => ({
	savingsBalance: String(customer?.savingsBalance || 0),
	totalInvestment: String(customer?.totalInvestment || 0),
	totalLoans: String(customer?.totalLoans || 0),
	totalAuctions: String(customer?.totalAuctions || 0),
});

const isValidAmount = (value: string) =>
	value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

const STATUS_STYLES: Record<string, string> = {
	approved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
	suspended: "bg-red-50 text-red-700 ring-red-600/20",
	rejected: "bg-red-50 text-red-700 ring-red-600/20",
};

type ConfirmType = "suspend" | "reactivate" | "delete";

const inputClass =
	"mt-1.5 h-11 w-full rounded-lg border-slate-300 text-sm text-slate-900";
const cancelClass =
	"h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50";
const primaryClass =
	"h-10 rounded-lg bg-primary-1 px-4 text-sm font-semibold text-white hover:bg-primary-1 hover:brightness-110";
const menuItemClass =
	"flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-700 focus:bg-slate-100";

function Field({
	id,
	label,
	className = "",
	...props
}: { id: string; label: string } & ComponentProps<typeof Input>) {
	return (
		<div className={className}>
			<label htmlFor={id} className="text-sm font-medium text-slate-700">
				{label}
			</label>
			<Input id={id} className={inputClass} {...props} />
		</div>
	);
}

function FormActions({
	onCancel,
	isSaving,
	submitLabel,
	disabled = false,
}: {
	onCancel: () => void;
	isSaving: boolean;
	submitLabel: string;
	disabled?: boolean;
}) {
	return (
		<div className="mt-5 flex justify-end gap-3 border-t border-slate-200 pt-4">
			<Button
				type="button"
				className={cancelClass}
				onClick={onCancel}
				disabled={isSaving}>
				Cancel
			</Button>
			<Button
				type="submit"
				className={primaryClass}
				disabled={isSaving || disabled}>
				{isSaving && <IconLoader2 size={16} className="mr-2 animate-spin" />}
				{isSaving ? "Saving..." : submitLabel}
			</Button>
		</div>
	);
}

const CustomerTable = () => {
	const { data: session } = useSession();
	const accessToken = session?.accessToken;
	// Hides advanced editing in the UI. Your API must enforce this too.
	const isSuperAdmin =
		(session?.user as { role?: string } | undefined)?.role === "super_admin";

	const [tableData, setTableData] = useState<Customer[]>([]);
	// Loading and saving are separate, so saving doesn't unmount the table
	const [hasLoaded, setHasLoaded] = useState(false);
	const [loadError, setLoadError] = useState(false);
	const [isSaving, setIsSaving] = useState(false);

	const [confirmAction, setConfirmAction] = useState<{
		type: ConfirmType;
		customer: Customer;
	} | null>(null);
	const [isEditModalOpen, setEditModalOpen] = useState(false);
	const [isAdvancedEditModalOpen, setAdvancedEditModalOpen] = useState(false);
	const [editData, setEditData] = useState(() => toEditData({} as Customer));

	// Advanced edit state (for super admin only)
	const [originalCustomer, setOriginalCustomer] = useState<Customer>();
	const [financials, setFinancials] = useState<FinancialValues>(() =>
		toFinancialValues(),
	);
	const [hasReviewed, setHasReviewed] = useState(false);

	const openEditModal = (customer: Customer) => {
		setEditData(toEditData(customer));
		setEditModalOpen(true);
	};

	const openAdvancedEditModal = (customer: Customer) => {
		setEditData(toEditData(customer));
		setOriginalCustomer(customer);
		setFinancials(toFinancialValues(customer));
		setHasReviewed(false);
		setAdvancedEditModalOpen(true);
	};

	const closeEditModal = () => {
		if (!isSaving) setEditModalOpen(false);
	};

	const closeAdvancedEditModal = () => {
		if (!isSaving) setAdvancedEditModalOpen(false);
	};

	const closeConfirmModal = () => {
		if (!isSaving) setConfirmAction(null);
	};

	const changedFields = originalCustomer
		? FINANCIAL_FIELDS.filter(
				({ key }) =>
					Number(financials[key]) !== Number(originalCustomer[key] || 0),
			)
		: [];
	const hasInvalidAmount = FINANCIAL_FIELDS.some(
		({ key }) => !isValidAmount(financials[key]),
	);

	const refreshCustomerData = async () => {
		await fetchCustomers();
	};

	// -------------- Fetch Customers --------------
	const fetchCustomers = async () => {
		if (!accessToken) return;

		try {
			setLoadError(false);
			const response = await fetch("/api/admin/customers", {
				headers: {
					Authorization: `Bearer ${accessToken}`,
				},
				// Prevent caching
				cache: "no-store",
			});

			const result = await response.json();

			if (!response.ok || result.status !== "success") {
				throw new Error(result.error || "Failed to fetch customers");
			}

			setTableData(result.customers);
			setHasLoaded(true);
		} catch (error) {
			console.error("Error fetching customers:", error);
			setLoadError(true);
		}
	};

	const handleEditCustomer = async () => {
		if (!accessToken) return;

		try {
			setIsSaving(true);
			await axios.put(
				`/api/admin/customers/${editData.id}`,
				{
					firstName: editData.firstName,
					lastName: editData.lastName,
					email: editData.email,
					phone: editData.phone,
					address: editData.address,
					gender: editData.gender,
					account_number: editData.account_number,
					bank_name: editData.bank_name,
					bvn: editData.bvn,
					profession: editData.profession,
					source_of_income: editData.source_of_income,
					kycCompleted: editData.kycCompleted,
					membershipLevel: editData.membershipLevel,
					membershipStatus: editData.membershipStatus,
				},
				{
					headers: { Authorization: `Bearer ${accessToken}` },
				},
			);
			toast.success("Customer updated successfully.");
			fetchCustomers();
			setEditModalOpen(false);
		} catch (error: any) {
			console.error("Error updating customer:", error.message);
			const errorMessage =
				error.response?.data?.error ||
				error.response?.data?.message ||
				"Failed to update customer.";
			toast.error(errorMessage);
		} finally {
			setIsSaving(false);
		}
	};

	// -------------- Edit Customer (Advanced - Super Admin Only) --------------
	const handleAdvancedEditCustomer = async () => {
		if (!accessToken || !isSuperAdmin || hasInvalidAmount) return;

		try {
			setIsSaving(true);

			// Prepare payload with all financial fields
			const payload = {
				// Basic information
				firstName: editData.firstName,
				lastName: editData.lastName,
				email: editData.email,
				phone: editData.phone,
				address: editData.address,
				gender: editData.gender,
				account_number: editData.account_number,
				bank_name: editData.bank_name,
				bvn: editData.bvn,
				profession: editData.profession,
				source_of_income: editData.source_of_income,
				kycCompleted: editData.kycCompleted,
				membershipLevel: editData.membershipLevel,
				membershipStatus: editData.membershipStatus,

				// Financial data, validated above
				savingsBalance: Number(financials.savingsBalance),
				totalInvestment: Number(financials.totalInvestment),
				totalLoans: Number(financials.totalLoans),
				totalAuctions: Number(financials.totalAuctions),
				isExistingCustomer: originalCustomer?.isExistingCustomer || false,
			};

			const response = await axios.put(
				`/api/admin/customers/${editData.id}`,
				payload,
				{
					headers: { Authorization: `Bearer ${accessToken}` },
				},
			);

			if (response.data.status === "success") {
				toast.success("Customer and financial data updated successfully.");
				// Force refresh with a slight delay to ensure DB is updated
				setTimeout(() => {
					fetchCustomers();
				}, 500);
				setAdvancedEditModalOpen(false);
			} else {
				throw new Error(response.data.error || "Update failed");
			}
		} catch (error: any) {
			// Don't log the response body: it can contain customer data
			console.error("Error updating customer:", error.message);
			const errorMessage =
				error.response?.data?.error ||
				error.response?.data?.message ||
				error.message ||
				"Failed to update customer.";
			toast.error(errorMessage);
		} finally {
			setIsSaving(false);
		}
	};

	// -------------- Delete Customer --------------
	const deleteCustomer = async (id: string) => {
		if (!accessToken) return;

		try {
			await axios.delete(`/api/admin/customers/${id}`, {
				headers: { Authorization: `Bearer ${accessToken}` },
			});
			setTableData((prev) => prev.filter((customer) => customer._id !== id));
			toast.success("Customer deleted successfully.");
			return true;
		} catch (error) {
			console.error("Error deleting customer:", (error as Error).message);
			toast.error("Failed to delete customer.");
			return false;
		}
	};

	// -------------- Suspend Customer --------------
	const suspendCustomer = async (id: string) => {
		if (!accessToken) return;

		try {
			await axios.patch(
				`/api/admin/customers/${id}`,
				{ action: "suspend" },
				{
					headers: { Authorization: `Bearer ${accessToken}` },
				},
			);
			setTableData((prev) =>
				prev.map((customer) =>
					customer._id === id
						? { ...customer, membershipStatus: "suspended" }
						: customer,
				),
			);
			toast.success("Customer suspended successfully.");
			return true;
		} catch (error) {
			console.error("Error suspending customer:", (error as Error).message);
			toast.error("Failed to suspend customer.");
			return false;
		}
	};

	// -------------- Reactivate Customer --------------
	const reactivateCustomer = async (id: string) => {
		if (!accessToken) return;

		try {
			await axios.patch(
				`/api/admin/customers/${id}`,
				{ action: "reactivate" },
				{
					headers: { Authorization: `Bearer ${accessToken}` },
				},
			);
			setTableData((prev) =>
				prev.map((customer) =>
					customer._id === id
						? { ...customer, membershipStatus: "approved" }
						: customer,
				),
			);
			toast.success("Customer reactivated successfully.");
			return true;
		} catch (error) {
			console.error("Error reactivating customer:", (error as Error).message);
			toast.error("Failed to reactivate customer.");
			return false;
		}
	};

	useEffect(() => {
		if (accessToken) {
			fetchCustomers();
		}
	}, [accessToken]);

	// Wording and handler for each confirmation
	const confirmCopy = (() => {
		if (!confirmAction) return null;
		const { type, customer } = confirmAction;
		const name = getFullName(customer) || "this customer";

		if (type === "delete") {
			return {
				title: "Delete customer",
				message: `Delete ${name}'s account? This can't be undone.`,
				button: "Delete customer",
				run: deleteCustomer,
			};
		}
		if (type === "suspend") {
			return {
				title: "Suspend customer",
				message: `Suspend ${name}'s account? You can reactivate it later.`,
				button: "Suspend customer",
				run: suspendCustomer,
			};
		}
		const verb =
			customer.membershipStatus === "suspended" ? "Reactivate" : "Approve";
		return {
			title: `${verb} customer`,
			message: `${verb} ${name}'s account?`,
			button: `${verb} customer`,
			run: reactivateCustomer,
		};
	})();

	const handleConfirm = async () => {
		if (!confirmAction || !confirmCopy || isSaving) return;

		setIsSaving(true);
		const succeeded = await confirmCopy.run(confirmAction.customer._id);
		setIsSaving(false);
		// Stay open after a failure so the admin can retry or cancel
		if (succeeded) setConfirmAction(null);
	};

	const columns: ColumnDef<Customer>[] = [
		{
			id: "select",
			header: ({ table }) => (
				<Checkbox
					checked={
						table.getIsAllPageRowsSelected() ||
						(table.getIsSomePageRowsSelected() && "indeterminate")
					}
					onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
					aria-label="Select all"
					className="check"
				/>
			),
			cell: ({ row }) => (
				<Checkbox
					checked={row.getIsSelected()}
					onCheckedChange={(value) => row.toggleSelected(!!value)}
					aria-label="Select row"
					className="check"
				/>
			),
		},
		{
			id: "name",
			accessorFn: (customer) => getFullName(customer),
			header: "Customer",
			cell: ({ row }) => {
				const customer = row.original;
				const initials = `${customer.firstName?.[0] ?? ""}${
					customer.lastName?.[0] ?? ""
				}`.toUpperCase();

				return (
					<div className="flex items-center gap-3">
						<span
							aria-hidden="true"
							className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
							{initials || "?"}
						</span>
						<div className="min-w-0">
							<Link
								href={`/customers/${customer._id}`}
								className="block truncate text-sm font-medium capitalize text-slate-900 hover:underline">
								{getFullName(customer) || "Unnamed customer"}
							</Link>
							<span className="block truncate text-xs text-slate-500">
								{customer.email}
							</span>
						</div>
					</div>
				);
			},
		},
		{
			accessorKey: "totalLoans",
			header: "Total loans",
			cell: ({ row }) => {
				const activeLoans = row.original.activeLoans ?? 0;

				return (
					<div className="flex flex-col tabular-nums">
						<span className="text-sm font-medium text-slate-900">
							{formatCurrency(row.original.totalLoans || 0)}
						</span>
						{activeLoans > 0 && (
							<span className="text-xs text-emerald-700">
								Active: {formatCurrency(activeLoans)}
							</span>
						)}
					</div>
				);
			},
		},
		{
			accessorKey: "savingsBalance",
			header: "Savings balance",
			cell: ({ row }) => (
				<span className="text-sm tabular-nums text-slate-700">
					{formatCurrency(row.original.savingsBalance || 0)}
				</span>
			),
		},
		{
			accessorKey: "totalInvestment",
			header: "Total investments",
			cell: ({ row }) => (
				<span className="text-sm tabular-nums text-slate-700">
					{formatCurrency(row.original.totalInvestment || 0)}
				</span>
			),
		},
		{
			accessorKey: "phone",
			header: "Phone number",
			cell: ({ row }) => (
				<span className="whitespace-nowrap text-sm text-slate-700">
					{row.original.phone || "Not provided"}
				</span>
			),
		},
		{
			accessorKey: "membershipStatus",
			header: "Membership",
			cell: ({ row }) => {
				const status = row.original.membershipStatus || "none";

				return (
					<span
						className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${
							STATUS_STYLES[status] ||
							"bg-slate-100 text-slate-600 ring-slate-500/20"
						}`}>
						<span
							aria-hidden="true"
							className="h-1.5 w-1.5 rounded-full bg-current"
						/>
						{status}
					</span>
				);
			},
		},
		{
			id: "actions",
			header: () => <span className="sr-only">Actions</span>,
			cell: ({ row }) => {
				const customer = row.original;
				const isApproved = customer.membershipStatus === "approved";

				return (
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button
								variant="ghost"
								className="h-9 w-9 rounded-lg p-0 text-slate-500 hover:bg-slate-100">
								<span className="sr-only">
									Actions for {getFullName(customer)}
								</span>
								<MoreHorizontal className="h-4 w-4" />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent
							align="end"
							className="w-52 rounded-xl border-slate-200 bg-white p-1.5 shadow-lg">
							<DropdownMenuItem asChild className={menuItemClass}>
								<Link href={`/customers/${customer._id}`}>
									<IconEye size={17} />
									View customer
								</Link>
							</DropdownMenuItem>
							<DropdownMenuItem
								className={menuItemClass}
								onClick={() => openEditModal(customer)}>
								<IconEdit size={17} />
								Edit details
							</DropdownMenuItem>
							{isSuperAdmin && (
								<DropdownMenuItem
									className={menuItemClass}
									onClick={() => openAdvancedEditModal(customer)}>
									<IconAdjustmentsDollar size={17} />
									Edit financial data
								</DropdownMenuItem>
							)}
							<DropdownMenuSeparator className="bg-slate-100" />
							<DropdownMenuItem
								className={menuItemClass}
								onClick={() =>
									setConfirmAction({
										type: isApproved ? "suspend" : "reactivate",
										customer,
									})
								}>
								{isApproved ? (
									<IconUserPause size={17} />
								) : (
									<IconRestore size={17} />
								)}
								{isApproved
									? "Suspend"
									: customer.membershipStatus === "suspended"
										? "Reactivate"
										: "Approve"}
							</DropdownMenuItem>
							<DropdownMenuItem
								className={`${menuItemClass} text-red-600 focus:bg-red-50 focus:text-red-700`}
								onClick={() => setConfirmAction({ type: "delete", customer })}>
								<IconTrash size={17} />
								Delete customer
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				);
			},
		},
	];

	const errorBanner = loadError && (
		<div
			role="alert"
			className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
			<IconAlertCircle size={18} aria-hidden="true" />
			<p className="flex-1">
				{hasLoaded
					? "Couldn't refresh customers. This list may be out of date."
					: "Couldn't load customers."}
			</p>
			<button
				type="button"
				onClick={fetchCustomers}
				className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100">
				Try again
			</button>
		</div>
	);

	return (
		<>
			{errorBanner}

			{hasLoaded ? (
				<CustomerDataTable
					columns={columns}
					data={tableData}
					onStaffAdded={refreshCustomerData}
				/>
			) : (
				!loadError && (
					<div
						role="status"
						className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
						<span className="sr-only">Loading customers</span>
						{Array.from({ length: 6 }, (_, i) => (
							<div
								key={i}
								className="h-12 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none"
							/>
						))}
					</div>
				)
			)}

			{isEditModalOpen && (
				<Modal
					isOpen={isEditModalOpen}
					onClose={closeEditModal}
					title="Edit customer">
					<form
						className="max-h-[75vh] w-full overflow-y-auto px-1 pt-3 font-inter md:w-[520px]"
						onSubmit={(event) => {
							event.preventDefault();
							handleEditCustomer();
						}}>
						<div className="grid gap-4 sm:grid-cols-2">
							{(
								[
									{ key: "firstName", label: "First name", type: "text" },
									{ key: "lastName", label: "Last name", type: "text" },
									{ key: "email", label: "Email address", type: "email" },
									{ key: "phone", label: "Phone number", type: "tel" },
									{
										key: "address",
										label: "Home address",
										type: "text",
										wide: true,
									},
								] as const
							).map((field) => (
								<Field
									key={field.key}
									id={`edit-${field.key}`}
									label={field.label}
									type={field.type}
									className={"wide" in field ? "sm:col-span-2" : ""}
									value={editData[field.key]}
									onChange={(e) =>
										setEditData({ ...editData, [field.key]: e.target.value })
									}
								/>
							))}

							<div className="sm:col-span-2">
								<p
									id="gender-label"
									className="text-sm font-medium text-slate-700">
									Gender
								</p>
								<Select
									value={editData.gender}
									onValueChange={(value) =>
										setEditData({ ...editData, gender: value })
									}>
									<SelectTrigger
										aria-labelledby="gender-label"
										className={inputClass}>
										<SelectValue placeholder="Select gender" />
									</SelectTrigger>
									<SelectContent className="bg-white">
										<SelectItem value="male">Male</SelectItem>
										<SelectItem value="female">Female</SelectItem>
									</SelectContent>
								</Select>
							</div>

							<Field
								id="edit-account"
								label="Account number"
								inputMode="numeric"
								value={editData.account_number}
								onChange={(e) =>
									setEditData({ ...editData, account_number: e.target.value })
								}
							/>
							<Field
								id="edit-bank"
								label="Bank name"
								value={editData.bank_name}
								onChange={(e) =>
									setEditData({ ...editData, bank_name: e.target.value })
								}
							/>
						</div>

						<FormActions
							onCancel={closeEditModal}
							isSaving={isSaving}
							submitLabel="Save changes"
						/>
					</form>
				</Modal>
			)}

			{isAdvancedEditModalOpen && isSuperAdmin && originalCustomer && (
				<Modal
					isOpen={isAdvancedEditModalOpen}
					onClose={closeAdvancedEditModal}
					title="Edit financial data">
					<form
						className="max-h-[75vh] w-full overflow-y-auto px-1 pt-3 font-inter md:w-[520px]"
						onSubmit={(event) => {
							event.preventDefault();
							if (changedFields.length === 0 || hasReviewed)
								handleAdvancedEditCustomer();
						}}>
						<div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
							<IconAlertTriangle size={18} className="mt-0.5 shrink-0" />
							<p>
								You're changing financial records for{" "}
								<strong>{getFullName(originalCustomer)}</strong> (
								{originalCustomer.email}).
							</p>
						</div>

						<div className="mt-4 grid gap-4 sm:grid-cols-2">
							<Field
								id="adv-firstName"
								label="First name"
								value={editData.firstName}
								onChange={(e) =>
									setEditData({ ...editData, firstName: e.target.value })
								}
							/>
							<Field
								id="adv-lastName"
								label="Last name"
								value={editData.lastName}
								onChange={(e) =>
									setEditData({ ...editData, lastName: e.target.value })
								}
							/>
							{FINANCIAL_FIELDS.map(({ key, label }) => (
								<Field
									key={key}
									id={`adv-${key}`}
									label={label}
									type="number"
									min="0"
									step="any"
									inputMode="decimal"
									required
									// Stops the mouse wheel from changing an amount
									onWheel={(e) => e.currentTarget.blur()}
									value={financials[key]}
									onChange={(e) => {
										setFinancials({ ...financials, [key]: e.target.value });
										setHasReviewed(false);
									}}
								/>
							))}
						</div>

						{changedFields.length > 0 && !hasInvalidAmount && (
							<div className="mt-4 rounded-xl border border-slate-200 p-3">
								<h3 className="text-sm font-semibold text-slate-900">
									Financial changes
								</h3>
								<dl className="mt-2 space-y-2 text-sm">
									{changedFields.map(({ key, label }) => (
										<div
											key={key}
											className="flex flex-wrap justify-between gap-2">
											<dt className="text-slate-600">{label}</dt>
											<dd className="tabular-nums text-slate-900">
												{(originalCustomer[key] || 0).toLocaleString("en-NG")}{" "}
												to{" "}
												<strong>
													{Number(financials[key]).toLocaleString("en-NG")}
												</strong>
											</dd>
										</div>
									))}
								</dl>
								<label className="mt-3 flex items-start gap-2 border-t border-slate-100 pt-3 text-sm text-slate-700">
									<input
										type="checkbox"
										className="mt-1"
										checked={hasReviewed}
										onChange={(e) => setHasReviewed(e.target.checked)}
									/>
									I've checked these changes.
								</label>
							</div>
						)}

						<FormActions
							onCancel={closeAdvancedEditModal}
							isSaving={isSaving}
							submitLabel="Save financial data"
							// Name-only changes don't need the financial review
							disabled={
								hasInvalidAmount || (changedFields.length > 0 && !hasReviewed)
							}
						/>
					</form>
				</Modal>
			)}

			{confirmAction && confirmCopy && (
				<Modal isOpen onClose={closeConfirmModal} title={confirmCopy.title}>
					<div className="w-full pt-3 font-inter md:w-[420px]">
						<p className="text-sm text-slate-700">{confirmCopy.message}</p>
						<div className="mt-5 flex justify-end gap-3">
							<Button
								type="button"
								className={cancelClass}
								onClick={closeConfirmModal}
								disabled={isSaving}>
								Cancel
							</Button>
							<Button
								type="button"
								className={
									confirmAction.type === "delete"
										? "h-10 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700"
										: primaryClass
								}
								onClick={handleConfirm}
								disabled={isSaving}>
								{isSaving && (
									<IconLoader2 size={16} className="mr-2 animate-spin" />
								)}
								{isSaving ? "Please wait..." : confirmCopy.button}
							</Button>
						</div>
					</div>
				</Modal>
			)}
		</>
	);
};

export default CustomerTable;
