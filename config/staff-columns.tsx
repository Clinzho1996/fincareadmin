"use client";

import { ColumnDef } from "@tanstack/react-table";
import { ArrowUpDown, MoreHorizontal } from "lucide-react";

import Loader from "@/components/Loader";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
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
	IconEdit,
	IconEye,
	IconRestore,
	IconTrash,
	IconUserPause,
} from "@tabler/icons-react";
import axios from "axios";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { StaffDataTable } from "./staff-table";

export type Staff = {
	id: string;
	name?: string;
	date: string;
	role: string;
	staff: string;
	status?: string;
	email: string;
};

type RoleDefinition = {
	key: string;
	name: string;
	permissions: string[];
	builtIn?: boolean;
};

const PERMISSION_GROUPS = [
	{
		label: "Staff & roles",
		permissions: [
			{
				key: "staff.manage",
				label: "Manage staff",
				description: "Add, edit, suspend, delete staff accounts",
			},
			{
				key: "roles.manage",
				label: "Manage roles",
				description: "Create roles and assign permissions",
			},
		],
	},
	{
		label: "Customers & onboarding",
		permissions: [
			{
				key: "customers.view",
				label: "View customers",
				description: "See the customer list and details",
			},
			{
				key: "customers.create",
				label: "Create customers",
				description: "Add new customer records",
			},
			{
				key: "customers.edit",
				label: "Edit customers",
				description: "Update customer details and KYC",
			},
			{
				key: "customers.delete",
				label: "Delete customers",
				description: "Delete customer records",
			},
			{
				key: "onboarding.recommend",
				label: "Recommend onboarding",
				description: "Submit new clients for approval",
			},
			{
				key: "onboarding.approve",
				label: "Approve onboarding",
				description: "Approve or decline onboarding recommendations",
			},
		],
	},
	{
		label: "Loans, investments & withdrawals",
		permissions: [
			{
				key: "loans.view",
				label: "View loans",
				description: "See loan applications and details",
			},
			{
				key: "loans.approve",
				label: "Approve loans",
				description: "Final approval on loan applications",
			},
			{
				key: "loans.reject",
				label: "Reject loans",
				description: "Decline loan applications",
			},
			{
				key: "investments.approve",
				label: "Approve investments",
				description: "Final approval on investment requests",
			},
			{
				key: "withdrawals.approve",
				label: "Approve withdrawals",
				description: "Final approval on withdrawal requests",
			},
		],
	},
	{
		label: "Oversight",
		permissions: [
			{
				key: "activities.view_all",
				label: "View all activities",
				description:
					"Read access to onboarding, applications and activity logs",
			},
		],
	},
];

const csvEscape = (value: unknown): string => {
	const text = value === undefined || value === null ? "" : String(value);
	if (/[",\n\r]|^\s|\s$/.test(text)) {
		return `"${text.replace(/"/g, '""')}"`;
	}
	return text;
};

const CSV_COLUMNS = [
	{ header: "ID", value: (s: Staff) => s.id },
	{ header: "Name", value: (s: Staff) => s.name },
	{ header: "Email", value: (s: Staff) => s.email },
	{ header: "Staff code", value: (s: Staff) => s.staff },
	{ header: "Role", value: (s: Staff) => s.role },
	{ header: "Status", value: (s: Staff) => s.status },
	{ header: "Registered", value: (s: Staff) => s.date },
];

function downloadStaffCsv(staff: Staff[]) {
	const header = CSV_COLUMNS.map((c) => csvEscape(c.header)).join(",");
	const rows = staff.map((s) =>
		CSV_COLUMNS.map((c) => csvEscape(c.value(s))).join(","),
	);
	const csv = "\uFEFF" + [header, ...rows].join("\r\n");
	const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	const stamp = new Date().toISOString().slice(0, 10);
	link.href = url;
	link.download = `staff-${stamp}.csv`;
	document.body.appendChild(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
}

declare module "next-auth" {
	interface Session {
		accessToken?: string;
	}
}

const StaffTable = () => {
	const [isRestoreModalOpen, setRestoreModalOpen] = useState(false);
	const [isReactivateModalOpen, setReactivateModalOpen] = useState(false);
	const [isDeleteModalOpen, setDeleteModalOpen] = useState(false);
	const [selectedRow, setSelectedRow] = useState<any>(null);
	const [isLoading, setIsLoading] = useState<boolean>(false);
	const [error, setError] = useState("");
	const [tableData, setTableData] = useState<Staff[]>([]);
	const [isEditModalOpen, setEditModalOpen] = useState(false);
	const [editData, setEditData] = useState({
		id: "",
		firstName: "",
		lastName: "",
		email: "",
		staffId: "",
		role: "super_admin",
	});

	// Roles + bulk
	const [roles, setRoles] = useState<RoleDefinition[]>([]);
	const [isRolesModalOpen, setRolesModalOpen] = useState(false);
	const [isCreateRoleOpen, setCreateRoleOpen] = useState(false);
	const [newRole, setNewRole] = useState({
		name: "",
		permissions: [] as string[],
	});
	const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
	const [bulkDeleteIds, setBulkDeleteIds] = useState<string[] | null>(null);
	const [isBulkDeleting, setIsBulkDeleting] = useState(false);

	const refreshStaffData = async () => {
		await fetchStaffs();
	};

	const fetchRoles = async () => {
		try {
			const res = await fetch("/api/admin/roles");
			const body = await res.json();
			if (res.ok && body.status === "success") setRoles(body.roles || []);
		} catch (err) {
			console.error("Error fetching roles:", err);
		}
	};

	const openEditModal = (row: any) => {
		const staff = row.original;
		setEditData({
			id: staff.id,
			firstName: staff.firstName || staff.name?.split(" ")[0] || "",
			lastName:
				staff.lastName || staff.name?.split(" ").slice(1).join(" ") || "",
			email: staff.email,
			staffId: staff.staff,
			role: staff.role,
		});
		setEditModalOpen(true);
	};

	const closeEditModal = () => setEditModalOpen(false);

	const openRestoreModal = (row: any) => {
		setSelectedRow(row.original);
		setRestoreModalOpen(true);
	};

	const openReactivateModal = (row: any) => {
		setSelectedRow(row.original);
		setReactivateModalOpen(true);
	};

	const openDeleteModal = (row: any) => {
		setSelectedRow(row.original);
		setDeleteModalOpen(true);
	};

	const closeRestoreModal = () => setRestoreModalOpen(false);
	const closeReactivateModal = () => setReactivateModalOpen(false);
	const closeDeleteModal = () => setDeleteModalOpen(false);

	const fetchStaffs = async () => {
		try {
			setIsLoading(true);
			const response = await fetch("/api/admin/users");
			const result = await response.json();

			if (response.status === 403) {
				setError("You don't have permission to access this page.");
				setIsLoading(false);
				return;
			}

			if (result.status === "success") {
				const formattedData = result.data.map((admin: any) => ({
					id: admin._id,
					name: admin.name,
					firstName: admin.first_name || admin.name?.split(" ")[0] || "",
					lastName:
						admin.last_name || admin.name?.split(" ").slice(1).join(" ") || "",
					email: admin.email,
					role: admin.role,
					staff: admin.staff_code || "N/A",
					status: admin.isActive ? "active" : "inactive",
					date: admin.createdAt,
				}));
				setTableData(formattedData);
			} else {
				console.error("API returned error:", result.error);
				toast.error(
					"Failed to fetch staff: " + (result.error || "Unknown error"),
				);
			}
		} catch (error) {
			console.error("Error fetching admins:", error);
			toast.error("Failed to fetch staff.");
		} finally {
			setIsLoading(false);
		}
	};

	const handleEditStaff = async () => {
		try {
			setIsLoading(true);
			await axios.put(`/api/admin/users/${editData.id}`, {
				name: `${editData.firstName} ${editData.lastName}`,
				email: editData.email,
				role: editData.role,
				staff_code: editData.staffId,
			});
			toast.success("Staff updated successfully.");
			fetchStaffs();
			closeEditModal();
		} catch (error) {
			console.error("Error updating staff:", error);
			toast.error("Failed to update staff.");
		} finally {
			setIsLoading(false);
		}
	};

	const deleteStaff = async (id: string) => {
		try {
			await axios.delete(`/api/admin/users/${id}`);
			setTableData((prev) => prev.filter((staff) => staff.id !== id));
			toast.success("Staff deleted successfully.");
		} catch (error) {
			console.error("Error deleting staff:", error);
			toast.error("Failed to delete staff.");
		}
	};

	const suspendStaff = async (id: string) => {
		try {
			await axios.patch(`/api/admin/users/${id}`, { action: "suspend" });
			setTableData((prev) =>
				prev.map((staff) =>
					staff.id === id ? { ...staff, status: "inactive" } : staff,
				),
			);
			toast.success("Staff suspended successfully.");
		} catch (error) {
			console.error("Error suspending staff:", error);
			toast.error("Failed to suspend staff.");
		}
	};

	const reactivateStaff = async (id: string) => {
		try {
			await axios.patch(`/api/admin/users/${id}`, { action: "reactivate" });
			setTableData((prev) =>
				prev.map((staff) =>
					staff.id === id ? { ...staff, status: "active" } : staff,
				),
			);
			toast.success("Staff reactivated successfully.");
		} catch (error) {
			console.error("Error reactivating staff:", error);
			toast.error("Failed to reactivate staff.");
		}
	};

	useEffect(() => {
		fetchStaffs();
		fetchRoles();
	}, []);

	const formatDate = (rawDate: string | Date) => {
		const options: Intl.DateTimeFormatOptions = {
			year: "numeric",
			month: "long",
			day: "numeric",
		};
		const parsedDate =
			typeof rawDate === "string" ? new Date(rawDate) : rawDate;
		return new Intl.DateTimeFormat("en-US", options).format(parsedDate);
	};

	/* ---------- Bulk actions ---------- */

	const handleExportSelected = () => {
		const selected = tableData.filter((s) => selectedIds.has(s.id));
		if (selected.length === 0) {
			toast.error("Select at least one staff member to export.");
			return;
		}
		downloadStaffCsv(selected);
		toast.success(
			`Exported ${selected.length} staff member${selected.length === 1 ? "" : "s"}.`,
		);
	};

	const openBulkDelete = () => {
		if (selectedIds.size === 0) {
			toast.error("Select at least one staff member to delete.");
			return;
		}
		setBulkDeleteIds(Array.from(selectedIds));
	};

	const closeBulkDelete = () => {
		if (!isBulkDeleting) setBulkDeleteIds(null);
	};

	const handleBulkDelete = async () => {
		if (!bulkDeleteIds || bulkDeleteIds.length === 0 || isBulkDeleting) return;

		setIsBulkDeleting(true);
		try {
			await axios.delete("/api/admin/users/bulk", {
				data: { ids: bulkDeleteIds },
			});
			toast.success(
				`Deleted ${bulkDeleteIds.length} staff member${bulkDeleteIds.length === 1 ? "" : "s"}.`,
			);
			setSelectedIds(new Set());
			setBulkDeleteIds(null);
			fetchStaffs();
		} catch (error: any) {
			console.error("Error deleting staff:", error);
			toast.error(error?.response?.data?.error || "Failed to delete staff.");
		} finally {
			setIsBulkDeleting(false);
		}
	};

	/* ---------- Role creation ---------- */

	const togglePermission = (key: string) => {
		setNewRole((prev) => ({
			...prev,
			permissions: prev.permissions.includes(key)
				? prev.permissions.filter((p) => p !== key)
				: [...prev.permissions, key],
		}));
	};

	const handleCreateRole = async () => {
		if (!newRole.name.trim()) {
			toast.error("Enter a role name.");
			return;
		}
		if (newRole.permissions.length === 0) {
			toast.error("Select at least one permission.");
			return;
		}
		try {
			const res = await fetch("/api/admin/roles", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					key: newRole.name,
					name: newRole.name,
					permissions: newRole.permissions,
				}),
			});
			const body = await res.json();
			if (!res.ok || body.status !== "success") {
				throw new Error(body.error || "Failed to create role");
			}
			toast.success("Role created.");
			setNewRole({ name: "", permissions: [] });
			setCreateRoleOpen(false);
			fetchRoles();
		} catch (error: any) {
			toast.error(error.message || "Failed to create role");
		}
	};

	/* ---------- Columns ---------- */

	const columns: ColumnDef<Staff>[] = [
		{
			id: "select",
			header: ({ table }) => (
				<Checkbox
					checked={
						table.getIsAllPageRowsSelected() ||
						(table.getIsSomePageRowsSelected() && "indeterminate")
					}
					onCheckedChange={(value) => {
						table.toggleAllPageRowsSelected(!!value);
						// Sync with our Set-based selection
						setSelectedIds((prev) => {
							const next = new Set(prev);
							if (value) {
								table
									.getRowModel()
									.rows.forEach((r) => next.add(r.original.id));
							} else {
								table
									.getRowModel()
									.rows.forEach((r) => next.delete(r.original.id));
							}
							return next;
						});
					}}
					aria-label="Select all"
					className="check"
				/>
			),
			cell: ({ row }) => (
				<Checkbox
					checked={row.getIsSelected()}
					onCheckedChange={(value) => {
						row.toggleSelected(!!value);
						setSelectedIds((prev) => {
							const next = new Set(prev);
							if (value) next.add(row.original.id);
							else next.delete(row.original.id);
							return next;
						});
					}}
					aria-label="Select row"
					className="check"
				/>
			),
		},
		{
			id: "user",
			header: "User",
			cell: ({ row }) => {
				const { name, email } = row.original;
				return (
					<div className="flex flex-row justify-start items-center gap-2">
						<Image
							src="/images/avatar.png"
							alt={name || "User"}
							width={40}
							height={40}
							className="w-10 h-10 rounded-full"
						/>
						<div className="flex flex-col">
							<span className="text-xs text-primary-6">{name || "N/A"}</span>
							<span className="text-xs text-primary-6">{email || "N/A"}</span>
						</div>
					</div>
				);
			},
		},
		{
			accessorKey: "id",
			header: "Staff Code",
			cell: ({ row }) => {
				const staff = row.getValue<string>("id") || "FIN0001";
				return <span className="text-xs text-primary-6">{staff}</span>;
			},
		},
		{
			accessorKey: "role",
			header: "Role (s)",
			cell: ({ row }) => {
				const staff = row.getValue<string>("role");
				return (
					<span className="text-xs text-primary-6 capitalize">
						{staff.replace(/_/g, " ")}
					</span>
				);
			},
		},
		{
			accessorKey: "date",
			header: "Registration Date",
			cell: ({ row }) => {
				const rawDate = row.original.date;
				const date = new Date(rawDate);
				return (
					<span className="text-xs text-primary-6">{formatDate(date)}</span>
				);
			},
		},
		{
			accessorKey: "status",
			header: ({ column }) => {
				return (
					<Button
						variant="ghost"
						className="text-[13px] text-start items-start"
						onClick={() =>
							column.toggleSorting(column.getIsSorted() === "asc")
						}>
						Status
						<ArrowUpDown className="ml-2 h-4 w-4" />
					</Button>
				);
			},
			cell: ({ row }) => {
				const status = row.getValue<string>("status");
				return (
					<div className={`status ${status === "active" ? "green" : "red"}`}>
						{status}
					</div>
				);
			},
		},
		{
			id: "actions",
			header: "Action",
			cell: ({ row }) => {
				const actions = row.original;
				return (
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button
								variant="ghost"
								className="h-8 w-8 p-2 bg-white border-[1px] bborder-[#E8E8E8]">
								<span className="sr-only">Open menu</span>
								<MoreHorizontal className="h-4 w-4" />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end" className="bg-white">
							<Link href={`/staff-management/${actions.id}`}>
								<DropdownMenuItem className="action cursor-pointer hover:bg-secondary-3">
									<IconEye />
									<p className="text-xs font-inter">View</p>
								</DropdownMenuItem>
							</Link>
							<DropdownMenuItem
								className="action cursor-pointer hover:bg-blue-100"
								onClick={() => openEditModal(row)}>
								<IconEdit />
								<p className="text-xs font-inter">Edit</p>
							</DropdownMenuItem>
							{actions.status === "active" ? (
								<DropdownMenuItem
									className="action cursor-pointer hover:bg-yellow-300"
									onClick={() => openRestoreModal(row)}>
									<IconUserPause />
									<p className="text-xs font-inter">Suspend</p>
								</DropdownMenuItem>
							) : (
								<DropdownMenuItem
									className="action cursor-pointer hover:bg-yellow-300"
									onClick={() => openReactivateModal(row)}>
									<IconRestore />
									<p className="text-xs font-inter">Reactivate</p>
								</DropdownMenuItem>
							)}
							<DropdownMenuItem
								className="action cursor-pointer hover:bg-red-500"
								onClick={() => openDeleteModal(row)}>
								<IconTrash color="#F43F5E" />
								<p className="text-[#F43F5E] delete text-xs font-inter">
									Delete
								</p>
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				);
			},
		},
	];

	if (error) {
		return (
			<div className="container mx-auto px-4 py-8">
				<div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative">
					<strong className="font-bold">Error: </strong>
					<span className="block sm:inline">{error}</span>
				</div>
			</div>
		);
	}

	return (
		<>
			{/* Bulk action bar */}
			{selectedIds.size > 0 && (
				<div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
					<p className="mr-auto text-sm text-slate-600">
						<span className="font-semibold text-slate-900">
							{selectedIds.size}
						</span>{" "}
						staff selected
					</p>
					<Button
						type="button"
						onClick={handleExportSelected}
						className="inline-flex h-9 flex-row items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
						Export ({selectedIds.size})
					</Button>
					<Button
						type="button"
						onClick={openBulkDelete}
						className="inline-flex h-9 flex-row items-center gap-2 rounded-lg border border-red-200 bg-white px-3 text-sm font-semibold text-red-700 hover:bg-red-50">
						Delete ({selectedIds.size})
					</Button>
				</div>
			)}

			{isLoading ? (
				<Loader />
			) : (
				<StaffDataTable
					columns={columns}
					data={tableData}
					onStaffAdded={refreshStaffData}
				/>
			)}

			{/* Roles & Permissions button (above the table) */}
			<div className="mt-3 flex justify-end">
				<Button
					type="button"
					onClick={() => setRolesModalOpen(true)}
					className="border border-slate-200 bg-white text-xs text-primary-6">
					Roles & Permissions
				</Button>
			</div>

			{/* Roles modal */}
			{isRolesModalOpen && (
				<Modal
					isOpen={isRolesModalOpen}
					onClose={() => {
						setRolesModalOpen(false);
						setCreateRoleOpen(false);
					}}
					title="Roles & Permissions">
					<div className="max-h-[75vh] w-full overflow-y-auto pt-2 md:w-[560px]">
						<div className="space-y-3">
							{roles.map((role) => (
								<div
									key={role.key}
									className="rounded-xl border border-slate-200 p-3">
									<div className="flex items-center justify-between gap-2">
										<p className="text-sm font-semibold capitalize text-slate-900">
											{role.name.replace(/_/g, " ")}
										</p>
										{role.builtIn && (
											<span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
												Built-in
											</span>
										)}
									</div>
									<p className="mt-1 text-xs text-slate-500">
										{role.permissions.length} permission
										{role.permissions.length === 1 ? "" : "s"}
									</p>
									<div className="mt-2 flex flex-wrap gap-1.5">
										{role.permissions.map((p) => (
											<span
												key={p}
												className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
												{p}
											</span>
										))}
									</div>
								</div>
							))}
						</div>

						{!isCreateRoleOpen ? (
							<div className="mt-4 flex justify-end">
								<Button
									type="button"
									onClick={() => setCreateRoleOpen(true)}
									className="bg-primary-1 text-white text-xs">
									New role
								</Button>
							</div>
						) : (
							<div className="mt-4 rounded-xl border border-slate-200 p-3">
								<p className="text-sm font-semibold text-slate-900">
									Create a role
								</p>
								<label className="mt-2 block text-xs font-medium text-slate-700">
									Role name
									<Input
										value={newRole.name}
										onChange={(e) =>
											setNewRole({ ...newRole, name: e.target.value })
										}
										placeholder="e.g. Credit Officer"
										className="mt-1 h-10 text-sm"
									/>
								</label>

								<div className="mt-3 space-y-3">
									{PERMISSION_GROUPS.map((group) => (
										<div key={group.label}>
											<p className="text-xs font-semibold text-slate-700">
												{group.label}
											</p>
											<div className="mt-1 space-y-1">
												{group.permissions.map((perm) => (
													<label
														key={perm.key}
														className="flex cursor-pointer items-start gap-2 rounded-md p-1.5 hover:bg-slate-50">
														<input
															type="checkbox"
															checked={newRole.permissions.includes(perm.key)}
															onChange={() => togglePermission(perm.key)}
															className="mt-0.5"
														/>
														<span>
															<span className="block text-xs font-medium text-slate-900">
																{perm.label}
															</span>
															<span className="block text-[11px] text-slate-500">
																{perm.description}
															</span>
														</span>
													</label>
												))}
											</div>
										</div>
									))}
								</div>

								<div className="mt-4 flex justify-end gap-2 border-t border-slate-200 pt-3">
									<Button
										type="button"
										onClick={() => {
											setCreateRoleOpen(false);
											setNewRole({ name: "", permissions: [] });
										}}
										className="border border-slate-200 bg-white text-xs text-slate-700">
										Cancel
									</Button>
									<Button
										type="button"
										onClick={handleCreateRole}
										className="bg-primary-1 text-white text-xs">
										Create role
									</Button>
								</div>
							</div>
						)}
					</div>
				</Modal>
			)}

			{/* Edit Staff modal */}
			{isEditModalOpen && (
				<Modal
					isOpen={isEditModalOpen}
					onClose={closeEditModal}
					title="Edit Staff">
					<div className="bg-white p-0 rounded-lg transition-transform ease-in-out form">
						<div className="mt-3 pt-2">
							<div className="flex flex-col gap-2">
								<p className="text-xs text-primary-6">First Name</p>
								<Input
									type="text"
									placeholder="Enter Full Name"
									className="focus:border-none mt-2"
									value={editData.firstName}
									onChange={(e) =>
										setEditData({ ...editData, firstName: e.target.value })
									}
								/>

								<p className="text-xs text-primary-6">Last Name</p>
								<Input
									type="text"
									placeholder="Enter Last Name"
									className="focus:border-none mt-2"
									value={editData.lastName}
									onChange={(e) =>
										setEditData({ ...editData, lastName: e.target.value })
									}
								/>
								<p className="text-xs text-primary-6 mt-2">Email Address</p>
								<Input
									type="text"
									placeholder="Enter Email Address"
									className="focus:border-none mt-2"
									value={editData.email}
									onChange={(e) =>
										setEditData({ ...editData, email: e.target.value })
									}
								/>

								<p className="text-xs text-primary-6 mt-2">Role</p>
								<Select
									value={editData.role}
									onValueChange={(value) =>
										setEditData({ ...editData, role: value })
									}>
									<SelectTrigger className="mt-2 h-10 w-full">
										<SelectValue placeholder="Select role" />
									</SelectTrigger>
									<SelectContent className="bg-white option">
										{roles.map((r) => (
											<SelectItem key={r.key} value={r.key}>
												{r.name.replace(/_/g, " ")}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							<hr className="mt-4 mb-4 text-[#9F9E9E40]" color="#9F9E9E40" />
							<div className="flex flex-row justify-end items-center gap-3 font-inter">
								<Button
									className="border-[#E8E8E8] border-[1px] text-primary-6 text-xs"
									onClick={closeEditModal}>
									Cancel
								</Button>
								<Button
									onClick={handleEditStaff}
									className="bg-primary-1 text-white font-inter text-xs"
									disabled={isLoading}>
									{isLoading ? "Updating Staff..." : "Update Staff"}
								</Button>
							</div>
						</div>
					</div>
				</Modal>
			)}

			{/* Suspend / reactivate / delete single modals (unchanged) */}
			{isRestoreModalOpen && (
				<Modal onClose={closeRestoreModal} isOpen={isRestoreModalOpen}>
					<p className="mt-4">
						Are you sure you want to suspend {selectedRow?.name}'s account?
					</p>
					<p className="text-sm text-primary-6">This can't be undone</p>
					<div className="flex flex-row justify-end items-center gap-3 font-inter mt-4">
						<Button
							className="border-[#E8E8E8] border-[1px] text-primary-6 text-xs"
							onClick={closeRestoreModal}>
							Cancel
						</Button>
						<Button
							className="bg-[#F04F4A] text-white font-inter text-xs modal-delete"
							onClick={async () => {
								await suspendStaff(selectedRow.id);
								closeRestoreModal();
							}}>
							Yes, Confirm
						</Button>
					</div>
				</Modal>
			)}

			{isReactivateModalOpen && (
				<Modal onClose={closeReactivateModal} isOpen={isReactivateModalOpen}>
					<p className="mt-4">
						Are you sure you want to reactivate {selectedRow?.name}'s account?
					</p>
					<p className="text-sm text-primary-6">This can't be undone</p>
					<div className="flex flex-row justify-end items-center gap-3 font-inter mt-4">
						<Button
							className="border-[#E8E8E8] border-[1px] text-primary-6 text-xs"
							onClick={closeReactivateModal}>
							Cancel
						</Button>
						<Button
							className="bg-[#F04F4A] text-white font-inter text-xs modal-delete"
							onClick={async () => {
								await reactivateStaff(selectedRow.id);
								closeReactivateModal();
							}}>
							Yes, Confirm
						</Button>
					</div>
				</Modal>
			)}

			{isDeleteModalOpen && (
				<Modal onClose={closeDeleteModal} isOpen={isDeleteModalOpen}>
					<p>Are you sure you want to delete {selectedRow?.name}'s account?</p>
					<p className="text-sm text-primary-6">This can't be undone</p>
					<div className="flex flex-row justify-end items-center gap-3 font-inter mt-4">
						<Button
							className="border-[#E8E8E8] border-[1px] text-primary-6 text-xs"
							onClick={closeDeleteModal}>
							Cancel
						</Button>
						<Button
							className="bg-[#F04F4A] text-white font-inter text-xs modal-delete"
							onClick={async () => {
								await deleteStaff(selectedRow.id);
								closeDeleteModal();
							}}>
							Yes, Confirm
						</Button>
					</div>
				</Modal>
			)}

			{/* Bulk delete confirm */}
			{bulkDeleteIds && (
				<Modal isOpen onClose={closeBulkDelete} title="Delete staff">
					<div className="w-full pt-3 font-inter md:w-[440px]">
						<p className="text-sm text-slate-700">
							Delete{" "}
							<strong>
								{bulkDeleteIds.length} staff member
								{bulkDeleteIds.length === 1 ? "" : "s"}
							</strong>
							? This can&apos;t be undone.
						</p>
						<div className="mt-5 flex justify-end gap-3 border-t border-slate-200 pt-4">
							<Button
								type="button"
								onClick={closeBulkDelete}
								disabled={isBulkDeleting}
								className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
								Cancel
							</Button>
							<Button
								type="button"
								onClick={handleBulkDelete}
								disabled={isBulkDeleting}
								className="h-10 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700">
								{isBulkDeleting
									? "Deleting..."
									: `Delete ${bulkDeleteIds.length}`}
							</Button>
						</div>
					</div>
				</Modal>
			)}
		</>
	);
};

export default StaffTable;
