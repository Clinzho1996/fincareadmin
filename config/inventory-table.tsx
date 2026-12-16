"use client";

import {
	ColumnDef,
	ColumnFiltersState,
	flexRender,
	getCoreRowModel,
	getFilteredRowModel,
	getPaginationRowModel,
	getSortedRowModel,
	RowSelectionState,
	SortingState,
	useReactTable,
	VisibilityState,
} from "@tanstack/react-table";

import Modal from "@/components/Modal";
import { Checkbox } from "@/components/ui/checkbox";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Input } from "@/components/ui/input";
import {
	IconAlertCircle,
	IconEdit,
	IconLoader2,
	IconPlus,
	IconRefresh,
	IconSearch,
	IconTrash,
	IconX,
} from "@tabler/icons-react";
import {
	ChevronLeft,
	ChevronRight,
	ChevronsLeft,
	ChevronsRight,
} from "lucide-react";
import { useSession } from "next-auth/react";
import Image from "next/image";
import React, { useEffect, useState } from "react";
import { DateRange } from "react-day-picker";
import { toast } from "react-toastify";

/* ---------- Types ---------- */

interface Investment {
	_id: string;
	name: string;
	unitPrice: number;
	interestRate: number;
	type: string;
	maturityDate: string;
	image?: string;
	createdAt: string;
	updatedAt: string;
}

/* ---------- Permissions (client-side hints; server still enforces) ---------- */

const MANAGER_ROLES = ["super_admin", "director"];

function roleCanManage(role?: string) {
	return Boolean(role && MANAGER_ROLES.includes(role));
}

/* ---------- Design tokens ---------- */

const CARD = "rounded-2xl border border-slate-200 bg-white";

const buttonBase =
	"inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-50";

const primaryButton = `${buttonBase} h-11 bg-primary-1 px-4 font-semibold text-white enabled:hover:brightness-110`;
const secondaryButton = `${buttonBase} h-9 border border-slate-200 bg-white px-3 text-slate-700 enabled:hover:bg-slate-50`;
const dangerButton = `${buttonBase} h-9 border border-red-200 bg-white px-3 text-red-700 enabled:hover:bg-red`;

const inputClass =
	"h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#126aa1] focus:ring-4 focus:ring-[#126aa1]/10";

const TYPE_STYLES: Record<string, string> = {
	fixed: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	flexible: "bg-sky-50 text-sky-700 ring-sky-600/20",
};

/* ---------- Small components ---------- */

function TypePill({ type }: { type?: string }) {
	const label = type ?? "unknown";
	return (
		<span
			className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${
				TYPE_STYLES[label] || "bg-slate-100 text-slate-600 ring-slate-500/20"
			}`}>
			<span
				aria-hidden="true"
				className="h-1.5 w-1.5 rounded-full bg-current"
			/>
			{label}
		</span>
	);
}

function ErrorBanner({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<div
			role="alert"
			className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red p-3 text-sm text-red-800">
			<IconAlertCircle size={18} aria-hidden="true" />
			<p className="flex-1">{message}</p>
			<button type="button" onClick={onRetry} className={secondaryButton}>
				Try again
			</button>
		</div>
	);
}

/* ---------- Helpers ---------- */

const currencyFormatter = new Intl.NumberFormat("en-NG", {
	style: "currency",
	currency: "NGN",
});

const formatCurrency = (value: string | number | null | undefined) => {
	const n = Number(value);
	return Number.isFinite(n) ? currencyFormatter.format(n) : "—";
};

const formatDate = (value: string | number | Date | null | undefined) => {
	if (!value) return "—";
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
};

/* ---------- Page ---------- */

export function InvestmentDataTable() {
	const { data: session } = useSession();
	const role = (session?.user as { role?: string } | undefined)?.role;
	const canManage = roleCanManage(role);

	const [isSending, setIsSending] = useState(false);
	const [isEditing, setIsEditing] = useState(false);
	const [editingInvestment, setEditingInvestment] = useState<Investment | null>(
		null,
	);

	const [sorting, setSorting] = useState<SortingState>([]);
	const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
	const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
	const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
	const [selectedStatus, setSelectedStatus] = useState("View All");
	const [globalFilter, setGlobalFilter] = useState("");
	const [isModalOpen, setModalOpen] = useState(false);
	const [tableData, setTableData] = useState<Investment[]>([]);
	const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
	const [previewImage, setPreviewImage] = useState<string | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [loadError, setLoadError] = useState(false);

	// Delete state
	const [deleteTarget, setDeleteTarget] = useState<Investment | null>(null);
	const [isBulkDeleteOpen, setBulkDeleteOpen] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);

	// Form state
	const [name, setName] = useState("");
	const [unitPrice, setUnitPrice] = useState("");
	const [interestRate, setInterestRate] = useState("");
	const [type, setType] = useState("fixed");
	const [maturityDate, setMaturityDate] = useState("");
	const [imageFile, setImageFile] = useState<File | null>(null);

	/* ---------- Fetch ---------- */

	const fetchInvestments = async () => {
		try {
			setIsLoading(true);
			setLoadError(false);

			const response = await fetch("/api/admin/investments", {
				cache: "no-store",
			});
			const data = await response.json().catch(() => null);

			if (!response.ok) {
				toast.error(data?.error || "Failed to fetch investments");
				setLoadError(true);
				return;
			}

			setTableData(data?.investments || []);
		} catch (error) {
			console.error("Error fetching investments:", error);
			setLoadError(true);
			toast.error("Failed to load investments");
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchInvestments();
	}, []);

	/* ---------- Modal open/close ---------- */

	const openModal = () => {
		if (!canManage) {
			toast.error("You don't have permission to add investment plans.");
			return;
		}
		setModalOpen(true);
	};
	const closeModal = () => {
		setModalOpen(false);
		setIsEditing(false);
		setEditingInvestment(null);
		setName("");
		setUnitPrice("");
		setInterestRate("");
		setType("fixed");
		setMaturityDate("");
		setImageFile(null);
		setPreviewImage(null);
	};

	const handleEditInvestment = (investment: Investment) => {
		if (!canManage) {
			toast.error("You don't have permission to edit investment plans.");
			return;
		}
		setIsEditing(true);
		setEditingInvestment(investment);
		setName(investment.name);
		setUnitPrice(investment.unitPrice.toString());
		setInterestRate(investment.interestRate.toString());
		setType(investment.type);
		setMaturityDate(
			new Date(investment.maturityDate).toISOString().split("T")[0],
		);
		setPreviewImage(investment.image || null);
		setModalOpen(true);
	};

	const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (file) {
			setImageFile(file);
			const reader = new FileReader();
			reader.onloadend = () => setPreviewImage(reader.result as string);
			reader.readAsDataURL(file);
		}
	};

	/* ---------- Create / update ---------- */

	const handleAddInvestment = async () => {
		if (!canManage) {
			toast.error("You don't have permission to modify investment plans.");
			return;
		}
		if (!name || !unitPrice || !interestRate || !type || !maturityDate) {
			toast.error("Please fill all required fields");
			return;
		}

		try {
			setIsSending(true);

			const formData = new FormData();
			formData.append("name", name);
			formData.append("unitPrice", unitPrice);
			formData.append("interestRate", interestRate);
			formData.append("type", "fixed");
			formData.append("maturityDate", maturityDate);

			if (imageFile) formData.append("image", imageFile);
			if (isEditing && editingInvestment?._id) {
				formData.append("id", editingInvestment._id);
			}

			const method = isEditing ? "PUT" : "POST";
			const response = await fetch("/api/admin/investments", {
				method,
				body: formData,
			});
			const data = await response.json().catch(() => null);

			if (!response.ok) {
				toast.error(
					data?.error ||
						`Failed to ${isEditing ? "update" : "create"} investment`,
				);
				return;
			}

			toast.success(
				`Investment ${isEditing ? "updated" : "created"} successfully!`,
			);
			await fetchInvestments();
			closeModal();
		} catch (error) {
			console.error(
				`Error ${isEditing ? "updating" : "creating"} investment:`,
				error,
			);
			toast.error("Something went wrong. Try again.");
		} finally {
			setIsSending(false);
		}
	};

	/* ---------- Delete ---------- */

	const requestDeleteInvestment = (investment: Investment) => {
		if (!canManage) {
			toast.error("You don't have permission to delete investment plans.");
			return;
		}
		setDeleteTarget(investment);
	};

	const confirmDeleteInvestment = async () => {
		if (!deleteTarget) return;
		if (!canManage) {
			toast.error("You don't have permission to delete investment plans.");
			return;
		}

		try {
			setIsDeleting(true);
			const response = await fetch(
				`/api/admin/investments?id=${deleteTarget._id}`,
				{ method: "DELETE" },
			);
			const data = await response.json().catch(() => null);

			if (!response.ok) {
				throw new Error(data?.error || "Failed to delete investment");
			}

			setTableData((prev) =>
				prev.filter((item) => item._id !== deleteTarget._id),
			);
			toast.success("Investment deleted successfully!");
			setDeleteTarget(null);
		} catch (error) {
			console.error("Error deleting investment:", error);
			toast.error((error as Error).message || "Failed to delete investment");
		} finally {
			setIsDeleting(false);
		}
	};

	const requestBulkDelete = () => {
		if (!canManage) {
			toast.error("You don't have permission to delete investment plans.");
			return;
		}
		if (Object.keys(rowSelection).length === 0) {
			toast.warn("No investments selected for deletion.");
			return;
		}
		setBulkDeleteOpen(true);
	};

	const confirmBulkDelete = async () => {
		if (!canManage) {
			toast.error("You don't have permission to delete investment plans.");
			return;
		}
		const selectedIds = Object.keys(rowSelection).map(
			(index) => tableData[parseInt(index)]._id,
		);

		try {
			setIsDeleting(true);
			const results = await Promise.allSettled(
				selectedIds.map((id) =>
					fetch(`/api/admin/investments?id=${id}`, {
						method: "DELETE",
					}).then(async (res) => {
						if (!res.ok) {
							const body = await res.json().catch(() => null);
							throw new Error(body?.error || `Failed to delete ${id}`);
						}
						return res;
					}),
				),
			);

			const failedIds = selectedIds.filter(
				(_, i) => results[i].status === "rejected",
			);
			const deletedCount = selectedIds.length - failedIds.length;

			setTableData((prev) =>
				prev.filter((item) => !selectedIds.includes(item._id)),
			);
			setRowSelection({});

			if (deletedCount > 0) {
				toast.success(
					`Deleted ${deletedCount} investment${deletedCount === 1 ? "" : "s"}.`,
				);
			}
			if (failedIds.length > 0) {
				toast.error(
					`Couldn't delete ${failedIds.length} investment${failedIds.length === 1 ? "" : "s"}.`,
				);
			}

			setBulkDeleteOpen(false);
		} catch (error) {
			console.error("Error deleting investments:", error);
			toast.error("Failed to delete investments");
		} finally {
			setIsDeleting(false);
		}
	};

	/* ---------- Filters ---------- */

	const filterDataByDateRange = () => {
		if (!dateRange?.from || !dateRange?.to) {
			fetchInvestments();
			return;
		}
		const filtered = tableData.filter((item) => {
			const maturityDate = new Date(item.maturityDate);
			return maturityDate >= dateRange.from! && maturityDate <= dateRange.to!;
		});
		setTableData(filtered);
	};

	const handleStatusFilter = (status: string) => {
		setSelectedStatus(status);
		if (status === "View All") fetchInvestments();
		else {
			const filtered = tableData.filter(
				(item) => item.type.toLowerCase() === status.toLowerCase(),
			);
			setTableData(filtered);
		}
	};

	/* ---------- Columns ---------- */

	const columns: ColumnDef<Investment>[] = [
		{
			id: "select",
			header: ({ table }) => (
				<Checkbox
					checked={table.getIsAllPageRowsSelected()}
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
			enableSorting: false,
			enableHiding: false,
		},
		{
			accessorKey: "name",
			header: "Investment",
			cell: ({ row }) => (
				<div className="flex items-center gap-3">
					<Image
						src={row.original.image || "/images/default-investment.jpg"}
						alt={row.original.name}
						width={40}
						height={40}
						className="h-10 w-10 rounded-lg object-cover"
					/>
					<span className="text-sm font-medium text-slate-900">
						{row.getValue("name")}
					</span>
				</div>
			),
		},
		{
			accessorKey: "unitPrice",
			header: "Unit price",
			cell: ({ row }) => (
				<span className="text-sm tabular-nums text-slate-700">
					{formatCurrency(row.getValue("unitPrice"))}
				</span>
			),
		},
		{
			accessorKey: "interestRate",
			header: "Interest rate",
			cell: ({ row }) => (
				<span className="text-sm tabular-nums text-slate-700">
					{row.getValue("interestRate")}%
				</span>
			),
		},
		{
			accessorKey: "type",
			header: "Type",
			cell: ({ row }) => <TypePill type={row.getValue("type")} />,
		},
		{
			accessorKey: "maturityDate",
			header: "Maturity date",
			cell: ({ row }) => (
				<span className="whitespace-nowrap text-xs text-slate-500">
					{formatDate(row.getValue("maturityDate"))}
				</span>
			),
		},
		{
			accessorKey: "createdAt",
			header: "Created",
			cell: ({ row }) => (
				<span className="whitespace-nowrap text-xs text-slate-500">
					{formatDate(row.getValue("createdAt"))}
				</span>
			),
		},
		{
			id: "actions",
			header: () => <span className="sr-only">Actions</span>,
			cell: ({ row }) => {
				const investment = row.original;
				if (!canManage) return null;
				return (
					<div className="flex justify-end gap-2">
						<button
							type="button"
							aria-label={`Edit ${investment.name}`}
							onClick={() => handleEditInvestment(investment)}
							className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">
							<IconEdit size={16} />
						</button>
						<button
							type="button"
							aria-label={`Delete ${investment.name}`}
							onClick={() => requestDeleteInvestment(investment)}
							className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red">
							<IconTrash size={16} />
						</button>
					</div>
				);
			},
		},
	];

	/* ---------- Table ---------- */

	const table = useReactTable({
		data: tableData,
		columns,
		getRowId: (row, index) => row._id ?? String(index),
		getCoreRowModel: getCoreRowModel(),
		getPaginationRowModel: getPaginationRowModel(),
		onSortingChange: setSorting,
		getSortedRowModel: getSortedRowModel(),
		onColumnFiltersChange: setColumnFilters,
		getFilteredRowModel: getFilteredRowModel(),
		onColumnVisibilityChange: setColumnVisibility,
		onRowSelectionChange: setRowSelection,
		onGlobalFilterChange: setGlobalFilter,
		state: {
			sorting,
			columnFilters,
			columnVisibility,
			rowSelection,
			globalFilter,
		},
	});

	const selectedCount = table.getFilteredSelectedRowModel().rows.length;
	const filteredCount = table.getFilteredRowModel().rows.length;

	/* ---------- Loading ---------- */

	if (isLoading && tableData.length === 0) {
		return (
			<div className={CARD}>
				<div className="flex h-64 items-center justify-center">
					<IconLoader2 className="animate-spin text-[#126aa1]" />
					<span className="sr-only">Loading investments</span>
				</div>
			</div>
		);
	}

	/* ---------- Render ---------- */

	return (
		<div className={CARD}>
			{/* Create / edit modal */}
			{isModalOpen && (
				<Modal
					isOpen
					onClose={closeModal}
					title={isEditing ? "Edit investment plan" : "Add investment plan"}>
					<div className="max-h-[75vh] w-full overflow-y-auto px-1 pt-2 font-inter md:w-[520px]">
						<div className="space-y-4">
							<div>
								<label className="mb-1.5 block text-sm font-medium text-slate-700">
									Investment image
								</label>
								<div className="flex items-center gap-3">
									{previewImage ? (
										<img
											src={previewImage}
											alt="Preview"
											className="h-20 w-20 rounded-lg border border-slate-200 object-cover"
										/>
									) : (
										<div className="flex h-20 w-20 items-center justify-center rounded-lg border border-slate-200 bg-slate-50">
											<span className="text-xs text-slate-400">No image</span>
										</div>
									)}
									<label className="cursor-pointer">
										<span className={secondaryButton}>Upload image</span>
										<input
											type="file"
											className="hidden"
											accept="image/*"
											onChange={handleImageUpload}
										/>
									</label>
								</div>
							</div>

							<div>
								<label
									htmlFor="inv-name"
									className="mb-1.5 block text-sm font-medium text-slate-700">
									Investment name
								</label>
								<Input
									id="inv-name"
									type="text"
									placeholder="Enter investment name"
									className={inputClass}
									value={name}
									onChange={(e) => setName(e.target.value)}
								/>
							</div>

							<div className="grid grid-cols-2 gap-3">
								<div>
									<label
										htmlFor="inv-price"
										className="mb-1.5 block text-sm font-medium text-slate-700">
										Unit price (₦)
									</label>
									<Input
										id="inv-price"
										type="number"
										placeholder="0"
										className={inputClass}
										value={unitPrice}
										onChange={(e) => setUnitPrice(e.target.value)}
									/>
								</div>
								<div>
									<label
										htmlFor="inv-rate"
										className="mb-1.5 block text-sm font-medium text-slate-700">
										Interest rate (%)
									</label>
									<Input
										id="inv-rate"
										type="number"
										placeholder="0"
										className={inputClass}
										value={interestRate}
										onChange={(e) => setInterestRate(e.target.value)}
									/>
								</div>
							</div>

							<div>
								<label
									htmlFor="inv-maturity"
									className="mb-1.5 block text-sm font-medium text-slate-700">
									Maturity date
								</label>
								<Input
									id="inv-maturity"
									type="date"
									className={inputClass}
									value={maturityDate}
									onChange={(e) => setMaturityDate(e.target.value)}
								/>
							</div>
						</div>

						<div className="mt-5 flex justify-end gap-3 border-t border-slate-200 pt-4">
							<button
								type="button"
								onClick={closeModal}
								disabled={isSending}
								className={secondaryButton}>
								Cancel
							</button>
							<button
								type="button"
								onClick={handleAddInvestment}
								disabled={isSending}
								className={primaryButton}>
								{isSending && (
									<IconLoader2 size={16} className="animate-spin" />
								)}
								{isSending
									? isEditing
										? "Updating…"
										: "Adding…"
									: isEditing
										? "Update investment"
										: "Add investment"}
							</button>
						</div>
					</div>
				</Modal>
			)}

			{/* Single delete confirmation */}
			{deleteTarget && (
				<Modal
					isOpen
					onClose={() => {
						if (!isDeleting) setDeleteTarget(null);
					}}
					title="Delete investment">
					<div className="w-full pt-2 font-inter md:w-[420px]">
						<p className="text-sm text-slate-700">
							Delete{" "}
							<span className="font-medium text-slate-900">
								{deleteTarget.name}
							</span>
							? This can&apos;t be undone.
						</p>
						<div className="mt-5 flex justify-end gap-3 border-t border-slate-200 pt-4">
							<button
								type="button"
								onClick={() => setDeleteTarget(null)}
								disabled={isDeleting}
								className={secondaryButton}>
								Cancel
							</button>
							<button
								type="button"
								onClick={confirmDeleteInvestment}
								disabled={isDeleting}
								className={`${buttonBase} h-10 bg-red px-4 font-semibold text-white enabled:hover:bg-red`}>
								{isDeleting && (
									<IconLoader2 size={16} className="animate-spin" />
								)}
								{isDeleting ? "Please wait…" : "Delete investment"}
							</button>
						</div>
					</div>
				</Modal>
			)}

			{/* Bulk delete confirmation */}
			{isBulkDeleteOpen && (
				<Modal
					isOpen
					onClose={() => {
						if (!isDeleting) setBulkDeleteOpen(false);
					}}
					title="Delete selected investments">
					<div className="w-full pt-2 font-inter md:w-[420px]">
						<p className="text-sm text-slate-700">
							Delete{" "}
							<span className="font-medium text-slate-900">
								{Object.keys(rowSelection).length}
							</span>{" "}
							selected investment
							{Object.keys(rowSelection).length === 1 ? "" : "s"}? This
							can&apos;t be undone.
						</p>
						<div className="mt-5 flex justify-end gap-3 border-t border-slate-200 pt-4">
							<button
								type="button"
								onClick={() => setBulkDeleteOpen(false)}
								disabled={isDeleting}
								className={secondaryButton}>
								Cancel
							</button>
							<button
								type="button"
								onClick={confirmBulkDelete}
								disabled={isDeleting}
								className={`${buttonBase} h-10 bg-red px-4 font-semibold text-white enabled:hover:bg-red`}>
								{isDeleting && (
									<IconLoader2 size={16} className="animate-spin" />
								)}
								{isDeleting ? "Please wait…" : "Delete investments"}
							</button>
						</div>
					</div>
				</Modal>
			)}

			{/* Header + add action */}
			<div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center">
				<div>
					<h2 className="text-base font-semibold text-slate-900">
						Investments
					</h2>
					<p className="mt-0.5 text-sm text-slate-500">
						{tableData.length} investment
						{tableData.length === 1 ? "" : "s"} total
					</p>
				</div>

				<div className="flex flex-wrap items-center gap-2 lg:ml-auto">
					{canManage && (
						<button onClick={openModal} className={primaryButton}>
							<IconPlus size={16} aria-hidden="true" />
							Add investment
						</button>
					)}
				</div>
			</div>

			{/* Toolbar */}
			<div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center">
				<div className="flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 transition focus-within:border-[#126aa1] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#126aa1]/10 sm:w-72">
					<IconSearch
						size={18}
						aria-hidden="true"
						className="shrink-0 text-slate-400"
					/>
					<input
						type="text"
						aria-label="Search investments"
						placeholder="Search investments..."
						value={globalFilter}
						onChange={(e) => setGlobalFilter(e.target.value)}
						className="h-full min-w-0 flex-1 mini border-0 bg-transparent p-0 text-sm text-slate-900 shadow-none outline-none ring-0 placeholder:text-slate-400 focus:ring-0"
					/>
					{globalFilter && (
						<button
							type="button"
							aria-label="Clear search"
							onClick={() => setGlobalFilter("")}
							className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700">
							<IconX size={15} />
						</button>
					)}
				</div>

				<div className="flex flex-wrap items-center gap-2 lg:ml-auto">
					<div className="w-[250px]">
						<DateRangePicker
							dateRange={dateRange}
							onSelect={(range) => {
								setDateRange(range);
								filterDataByDateRange();
							}}
						/>
					</div>

					{canManage && (
						<button
							type="button"
							onClick={requestBulkDelete}
							disabled={Object.keys(rowSelection).length === 0}
							className={dangerButton}>
							<IconTrash size={16} aria-hidden="true" />
							Delete selected
							{selectedCount > 0 && ` (${selectedCount})`}
						</button>
					)}

					<button
						type="button"
						onClick={fetchInvestments}
						className={secondaryButton}>
						<IconRefresh
							size={16}
							aria-hidden="true"
							className={isLoading ? "animate-spin" : ""}
						/>
						Refresh
					</button>
				</div>
			</div>

			{loadError && (
				<div className="p-4">
					<ErrorBanner
						message="Couldn't load investments."
						onRetry={fetchInvestments}
					/>
				</div>
			)}

			{/* Table */}
			<div className="overflow-x-auto p-4">
				<div className="overflow-hidden rounded-xl border border-slate-200">
					<table className="w-full text-sm">
						<thead className="bg-slate-50 text-xs text-slate-500">
							{table.getHeaderGroups().map((headerGroup) => (
								<tr key={headerGroup.id}>
									{headerGroup.headers.map((header) => (
										<th
											key={header.id}
											scope="col"
											className={`whitespace-nowrap px-4 py-3 font-medium ${
												header.id === "actions" ? "text-right" : "text-left"
											}`}>
											{header.isPlaceholder
												? null
												: flexRender(
														header.column.columnDef.header,
														header.getContext(),
													)}
										</th>
									))}
								</tr>
							))}
						</thead>
						<tbody className="divide-y divide-slate-100">
							{isLoading ? (
								Array.from({ length: 5 }).map((_, i) => (
									<tr key={i}>
										{columns.map((_, j) => (
											<td key={j} className="px-4 py-3">
												<div className="h-4 w-3/4 animate-pulse rounded bg-slate-100 motion-reduce:animate-none" />
											</td>
										))}
									</tr>
								))
							) : table.getRowModel().rows.length === 0 ? (
								<tr>
									<td colSpan={columns.length} className="h-40 text-center">
										<p className="text-sm font-medium text-slate-900">
											No investment plans
										</p>
										<p className="mt-1 text-sm text-slate-500">
											{canManage
												? "Add your first investment to get started."
												: "No plans available yet."}
										</p>
									</td>
								</tr>
							) : (
								table.getRowModel().rows.map((row) => (
									<tr
										key={row.id}
										data-state={row.getIsSelected() ? "selected" : undefined}
										className="hover:bg-slate-50 data-[state=selected]:bg-sky-50">
										{row.getVisibleCells().map((cell) => (
											<td key={cell.id} className="px-4 py-3">
												{flexRender(
													cell.column.columnDef.cell,
													cell.getContext(),
												)}
											</td>
										))}
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>

				{/* Pagination */}
				<div className="mt-4 flex flex-col items-center gap-3 text-sm text-slate-600 sm:flex-row sm:justify-between">
					<p aria-live="polite">
						{filteredCount ? (
							<>
								Showing{" "}
								<span className="font-semibold text-slate-900">
									{table.getState().pagination.pageIndex *
										table.getState().pagination.pageSize +
										1}
									–
									{Math.min(
										(table.getState().pagination.pageIndex + 1) *
											table.getState().pagination.pageSize,
										filteredCount,
									)}
								</span>{" "}
								of{" "}
								<span className="font-semibold text-slate-900">
									{filteredCount}
								</span>
							</>
						) : (
							"Showing 0 investments"
						)}
						{selectedCount > 0 && ` (${selectedCount} selected)`}
					</p>

					<div className="flex items-center gap-3">
						<label className="flex items-center gap-2">
							Rows per page
							<select
								value={table.getState().pagination.pageSize}
								onChange={(e) => table.setPageSize(Number(e.target.value))}
								className="h-9 w-[84px] cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-sm font-medium text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#126aa1]">
								{[5, 10, 20, 30, 40, 50].map((size) => (
									<option key={size} value={size}>
										{size}
									</option>
								))}
							</select>
						</label>

						<nav aria-label="Pagination" className="flex items-center gap-1.5">
							<button
								type="button"
								aria-label="First page"
								onClick={() => table.setPageIndex(0)}
								disabled={!table.getCanPreviousPage()}
								className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50 disabled:opacity-40">
								<ChevronsLeft size={16} />
							</button>
							<button
								type="button"
								aria-label="Previous page"
								onClick={() => table.previousPage()}
								disabled={!table.getCanPreviousPage()}
								className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50 disabled:opacity-40">
								<ChevronLeft size={16} />
							</button>
							<span className="px-2 text-xs tabular-nums text-slate-500">
								Page{" "}
								<span className="font-semibold text-slate-900">
									{table.getState().pagination.pageIndex + 1}
								</span>{" "}
								of{" "}
								<span className="font-semibold text-slate-900">
									{Math.max(table.getPageCount(), 1)}
								</span>
							</span>
							<button
								type="button"
								aria-label="Next page"
								onClick={() => table.nextPage()}
								disabled={!table.getCanNextPage()}
								className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50 disabled:opacity-40">
								<ChevronRight size={16} />
							</button>
							<button
								type="button"
								aria-label="Last page"
								onClick={() => table.setPageIndex(table.getPageCount() - 1)}
								disabled={!table.getCanNextPage()}
								className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50 disabled:opacity-40">
								<ChevronsRight size={16} />
							</button>
						</nav>
					</div>
				</div>
			</div>
		</div>
	);
}
