"use client";

import {
	ColumnDef,
	FilterFn,
	flexRender,
	getCoreRowModel,
	getFilteredRowModel,
	getPaginationRowModel,
	getSortedRowModel,
	PaginationState,
	RowSelectionState,
	SortingState,
	useReactTable,
} from "@tanstack/react-table";

import Modal from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	IconArrowDown,
	IconArrowsSort,
	IconArrowUp,
	IconDownload,
	IconLoader2,
	IconPlus,
	IconSearch,
	IconTrash,
	IconX,
} from "@tabler/icons-react";
import axios from "axios";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSession } from "next-auth/react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { DateRange } from "react-day-picker";
import { toast } from "react-toastify";

// Same route that the customer list, edit and delete actions use
const CUSTOMERS_API = "/api/admin/customers";

interface DataTableProps<TData, TValue> {
	columns: ColumnDef<TData, TValue>[];
	data: TData[];
	// Reloads the list after a customer is added or deleted
	onStaffAdded: () => void | Promise<void>;
}

// Customer fields used for searching and date filtering
interface SearchableCustomer {
	_id?: string;
	firstName?: string;
	lastName?: string;
	otherName?: string;
	email?: string;
	phone?: string;
	createdAt?: string;
}

// Fields we need for the CSV export
interface ExportableCustomer {
	_id?: string;
	firstName?: string;
	lastName?: string;
	otherName?: string;
	email?: string;
	phone?: string;
	address?: string;
	gender?: string;
	savingsBalance?: number;
	totalInvestment?: number;
	totalLoans?: number;
	totalAuctions?: number;
	membershipLevel?: string;
	membershipStatus?: string;
	kycCompleted?: boolean;
	createdAt?: string;
}

const EMPTY_FORM = {
	firstName: "",
	lastName: "",
	email: "",
	phone: "",
	address: "",
	gender: "",
};

const FORM_FIELDS = [
	{ key: "firstName", label: "First name", type: "text", required: true },
	{ key: "lastName", label: "Last name", type: "text", required: true },
	{ key: "email", label: "Email address", type: "email", required: true },
	{ key: "phone", label: "Phone number", type: "tel", required: false },
	{ key: "address", label: "Home address", type: "text", required: false },
] as const;

const inputClass =
	"h-11 w-full rounded-lg border-slate-300 text-sm text-slate-900";
const DEFAULT_PAGE_SIZE = 50;
const PAGE_SIZES = [10, 25, 50, 100];
// A page size large enough to hold every row
const ALL_ROWS = Number.MAX_SAFE_INTEGER;

const pageButtonClass =
	"inline-flex h-9 min-w-[36px] items-center justify-center rounded-lg border px-2 text-sm font-medium tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-40";
const idlePageClass =
	"border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50";
const currentPageClass = "border-[#126aa1] bg-[#126aa1] text-white";

// First, last and the pages around the current one, with gaps in between
function getPageItems(current: number, total: number): (number | "gap")[] {
	if (total <= 7) return Array.from({ length: total }, (_, i) => i);

	const start = Math.max(1, Math.min(current - 1, total - 4));
	const end = Math.min(total - 2, Math.max(current + 1, 3));
	const middle = Array.from({ length: end - start + 1 }, (_, i) => start + i);

	return [
		0,
		...(start > 1 ? ["gap" as const] : []),
		...middle,
		...(end < total - 2 ? ["gap" as const] : []),
		total - 1,
	];
}

// Every word typed must appear somewhere in the name, email or phone number
const matchesSearch: FilterFn<any> = (row, _columnId, search: string) => {
	const c = row.original as SearchableCustomer;
	const text = [c.firstName, c.lastName, c.otherName, c.email, c.phone]
		.filter(Boolean)
		.join(" ")
		.toLowerCase();

	return search
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.every((word) => text.includes(word));
};

// Includes the whole of the first and last day. One date on its own filters nothing.
function filterByDateRange<T>(rows: T[], range: DateRange | undefined) {
	if (!range?.from || !range?.to) return rows;

	const start = new Date(range.from);
	start.setHours(0, 0, 0, 0);
	const end = new Date(range.to);
	end.setHours(23, 59, 59, 999);

	return rows.filter((row) => {
		const { createdAt } = row as SearchableCustomer;
		if (!createdAt) return false;

		const joined = new Date(createdAt);
		return joined >= start && joined <= end;
	});
}

function getErrorMessage(error: unknown) {
	if (axios.isAxiosError(error)) {
		const body = error.response?.data;
		// toast needs text, so ignore anything that isn't a string
		const message = [body?.error, body?.message].find(
			(value) => typeof value === "string",
		);
		if (message) return message as string;
	}
	return "Couldn't add the customer. Try again.";
}

/* ---------- CSV export ---------- */

const csvEscape = (value: unknown): string => {
	const text = value === undefined || value === null ? "" : String(value);
	// Quote if it contains a comma, quote, newline, or leading/trailing space
	if (/[",\n\r]|^\s|\s$/.test(text)) {
		return `"${text.replace(/"/g, '""')}"`;
	}
	return text;
};

const getFullName = (c: Partial<ExportableCustomer>) =>
	[c.firstName, c.lastName, c.otherName].filter(Boolean).join(" ");

const CSV_COLUMNS: {
	header: string;
	value: (c: ExportableCustomer) => unknown;
}[] = [
	{ header: "ID", value: (c) => c._id },
	{ header: "Full name", value: (c) => getFullName(c) },
	{ header: "Email", value: (c) => c.email },
	{ header: "Phone", value: (c) => c.phone },
	{ header: "Address", value: (c) => c.address },
	{ header: "Gender", value: (c) => c.gender },
	{ header: "Savings balance", value: (c) => c.savingsBalance ?? 0 },
	{ header: "Total investment", value: (c) => c.totalInvestment ?? 0 },
	{ header: "Total loans", value: (c) => c.totalLoans ?? 0 },
	{ header: "Total auctions", value: (c) => c.totalAuctions ?? 0 },
	{ header: "Membership level", value: (c) => c.membershipLevel },
	{ header: "Membership status", value: (c) => c.membershipStatus },
	{ header: "KYC completed", value: (c) => (c.kycCompleted ? "Yes" : "No") },
	{ header: "Created at", value: (c) => c.createdAt },
];

function downloadCustomersCsv(customers: ExportableCustomer[]) {
	const header = CSV_COLUMNS.map((col) => csvEscape(col.header)).join(",");
	const rows = customers.map((customer) =>
		CSV_COLUMNS.map((col) => csvEscape(col.value(customer))).join(","),
	);
	// CRLF + UTF-8 BOM so Excel opens it correctly
	const csv = "\uFEFF" + [header, ...rows].join("\r\n");

	const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	const stamp = new Date().toISOString().slice(0, 10);
	link.href = url;
	link.download = `customers-${stamp}.csv`;
	document.body.appendChild(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
}

export function CustomerDataTable<TData, TValue>({
	columns,
	data,
	onStaffAdded,
}: DataTableProps<TData, TValue>) {
	const { data: session } = useSession();
	const accessToken = (session as { accessToken?: string } | null)?.accessToken;

	const [sorting, setSorting] = useState<SortingState>([]);
	const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
	const [globalFilter, setGlobalFilter] = useState("");
	const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
	const [pagination, setPagination] = useState<PaginationState>({
		pageIndex: 0,
		pageSize: DEFAULT_PAGE_SIZE,
	});

	const [isModalOpen, setModalOpen] = useState(false);
	const [form, setForm] = useState(EMPTY_FORM);
	const [isAdding, setIsAdding] = useState(false);

	// Bulk actions
	const [isBulkDeleting, setIsBulkDeleting] = useState(false);
	const [bulkDeleteIds, setBulkDeleteIds] = useState<string[] | null>(null);

	// Derived from the data prop, so a refresh keeps the date filter applied
	const filteredData = useMemo(
		() => filterByDateRange(data, dateRange),
		[data, dateRange],
	);

	const goToFirstPage = () =>
		setPagination((prev) => ({ ...prev, pageIndex: 0 }));

	const table = useReactTable({
		data: filteredData,
		columns,
		// Keeps selection on the right customer after a delete or refresh
		getRowId: (row, index) => (row as SearchableCustomer)._id ?? String(index),
		getCoreRowModel: getCoreRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getPaginationRowModel: getPaginationRowModel(),
		globalFilterFn: matchesSearch,
		// Stay on the current page after editing or suspending someone
		autoResetPageIndex: false,
		onSortingChange: (updater) => {
			setSorting(updater);
			goToFirstPage();
		},
		onRowSelectionChange: setRowSelection,
		onPaginationChange: setPagination,
		state: { sorting, rowSelection, globalFilter, pagination },
	});

	const totalRows = table.getFilteredRowModel().rows.length;
	const pageCount = Math.max(table.getPageCount(), 1);
	const { pageIndex, pageSize } = pagination;
	const hasFilters = Boolean(globalFilter || dateRange);
	const selectedRows = table.getFilteredSelectedRowModel().rows;
	const selectedCount = selectedRows.length;

	// Step back if the last row on the last page is removed
	useEffect(() => {
		if (pageIndex >= pageCount) {
			setPagination((prev) => ({ ...prev, pageIndex: pageCount - 1 }));
		}
	}, [pageIndex, pageCount]);

	const clearFilters = () => {
		setGlobalFilter("");
		setDateRange(undefined);
		goToFirstPage();
	};

	const closeModal = () => {
		if (!isAdding) setModalOpen(false);
	};

	/* ---------- Bulk actions ---------- */

	const handleExportSelected = () => {
		const customers = selectedRows.map(
			(row) => row.original as ExportableCustomer,
		);
		if (customers.length === 0) {
			toast.error("Select at least one customer to export.");
			return;
		}
		downloadCustomersCsv(customers);
		toast.success(
			`Exported ${customers.length} customer${customers.length === 1 ? "" : "s"}.`,
		);
	};

	const openBulkDelete = () => {
		const ids = selectedRows
			.map((row) => (row.original as SearchableCustomer)._id)
			.filter((id): id is string => Boolean(id));
		if (ids.length === 0) {
			toast.error("Select at least one customer to delete.");
			return;
		}
		setBulkDeleteIds(ids);
	};

	const closeBulkDelete = () => {
		if (!isBulkDeleting) setBulkDeleteIds(null);
	};

	const handleBulkDelete = async () => {
		if (!bulkDeleteIds || bulkDeleteIds.length === 0 || isBulkDeleting) return;
		if (!accessToken) {
			toast.error("Your session has expired. Sign in again.");
			return;
		}

		setIsBulkDeleting(true);
		const results = await Promise.allSettled(
			bulkDeleteIds.map((id) =>
				axios.delete(`/api/admin/customers/${id}`, {
					headers: { Authorization: `Bearer ${accessToken}` },
				}),
			),
		);

		const failedIds = bulkDeleteIds.filter(
			(_, i) => results[i].status === "rejected",
		);
		const deletedCount = bulkDeleteIds.length - failedIds.length;

		if (deletedCount > 0) {
			toast.success(
				`Deleted ${deletedCount} customer${deletedCount === 1 ? "" : "s"}.`,
			);
		}
		if (failedIds.length > 0) {
			toast.error(
				`Couldn't delete ${failedIds.length} customer${failedIds.length === 1 ? "" : "s"}.`,
			);
		}

		// Clear selection and refresh the list
		setRowSelection({});
		setIsBulkDeleting(false);
		setBulkDeleteIds(null);
		await onStaffAdded();
	};

	const handleAddCustomer = async (event: FormEvent) => {
		event.preventDefault();
		if (isAdding) return;

		if (!accessToken) {
			toast.error("Your session has expired. Sign in again.");
			return;
		}

		const { gender, ...details } = form;
		const payload = {
			...details,
			firstName: form.firstName.trim(),
			lastName: form.lastName.trim(),
			email: form.email.trim(),
			// Only sent when chosen
			...(gender && { gender }),
		};

		if (!payload.firstName || !payload.lastName || !payload.email) {
			toast.error("Enter a first name, last name and email address.");
			return;
		}

		setIsAdding(true);
		try {
			const response = await axios.post(CUSTOMERS_API, payload, {
				headers: { Authorization: `Bearer ${accessToken}` },
			});

			if (response.data?.status && response.data.status !== "success") {
				toast.error(response.data.error || "Couldn't add the customer.");
				return;
			}

			toast.success("Customer added.");
			setForm(EMPTY_FORM);
			setModalOpen(false);
			await onStaffAdded();
		} catch (error) {
			// The full error object includes the token and form details, so don't log it
			console.error(
				"Error adding customer:",
				error instanceof Error ? error.message : "Unknown error",
			);
			toast.error(getErrorMessage(error));
		} finally {
			setIsAdding(false);
		}
	};

	return (
		<div className="w-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white font-inter">
			{isModalOpen && (
				<Modal isOpen={isModalOpen} onClose={closeModal} title="Add customer">
					<form
						onSubmit={handleAddCustomer}
						className="max-h-[75vh] w-full overflow-y-auto px-1 pt-3 md:w-[520px]">
						<div className="grid gap-4 sm:grid-cols-2">
							{FORM_FIELDS.map(({ key, label, type, required }) => (
								<div
									key={key}
									className={key === "address" ? "sm:col-span-2" : ""}>
									<label
										htmlFor={`add-${key}`}
										className="mb-1.5 block text-sm font-medium text-slate-700">
										{label}
										{!required && (
											<span className="font-normal text-slate-400">
												{" "}
												(optional)
											</span>
										)}
									</label>
									<Input
										id={`add-${key}`}
										type={type}
										required={required}
										className={inputClass}
										value={form[key]}
										onChange={(e) =>
											setForm({ ...form, [key]: e.target.value })
										}
									/>
								</div>
							))}
							<div className="sm:col-span-2">
								<p
									id="add-gender-label"
									className="mb-1.5 text-sm font-medium text-slate-700">
									Gender
									<span className="font-normal text-slate-400">
										{" "}
										(optional)
									</span>
								</p>
								<Select
									value={form.gender}
									onValueChange={(gender) => setForm({ ...form, gender })}>
									<SelectTrigger
										aria-labelledby="add-gender-label"
										className={inputClass}>
										<SelectValue placeholder="Select gender" />
									</SelectTrigger>
									<SelectContent className="bg-white">
										<SelectItem value="male">Male</SelectItem>
										<SelectItem value="female">Female</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>

						<div className="mt-5 flex justify-end gap-3 border-t border-slate-200 pt-4">
							<Button
								type="button"
								onClick={closeModal}
								disabled={isAdding}
								className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
								Cancel
							</Button>
							<Button
								type="submit"
								disabled={isAdding}
								className="h-10 rounded-lg bg-primary-1 px-4 text-sm font-semibold text-white hover:bg-primary-1 hover:brightness-110">
								{isAdding && (
									<IconLoader2 size={16} className="mr-2 animate-spin" />
								)}
								{isAdding ? "Adding..." : "Add customer"}
							</Button>
						</div>
					</form>
				</Modal>
			)}

			{/* Toolbar */}
			<div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center">
				<div className="flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 transition focus-within:border-[#126aa1] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#126aa1]/10">
					<IconSearch
						size={18}
						aria-hidden="true"
						className="shrink-0 text-slate-400"
					/>
					<input
						type="text"
						inputMode="search"
						aria-label="Search customers"
						placeholder="Search name, email or phone"
						value={globalFilter}
						onChange={(e) => {
							setGlobalFilter(e.target.value);
							goToFirstPage();
						}}
						className="h-full min-w-0 flex-1 budget border-0 bg-transparent p-0 text-sm text-slate-900 shadow-none outline-none ring-0 placeholder:text-slate-400 focus:ring-0"
					/>
					{globalFilter && (
						<button
							type="button"
							aria-label="Clear search"
							onClick={() => {
								setGlobalFilter("");
								goToFirstPage();
							}}
							className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700">
							<IconX size={15} />
						</button>
					)}
				</div>
				<div className="flex flex-wrap items-center gap-3 lg:ml-auto">
					<DateRangePicker
						dateRange={dateRange}
						onSelect={(range) => {
							setDateRange(range);
							goToFirstPage();
						}}
					/>
					{hasFilters && (
						<button
							type="button"
							onClick={clearFilters}
							className="text-sm font-medium text-slate-600 underline-offset-4 hover:underline">
							Clear filters
						</button>
					)}

					{selectedCount > 0 && (
						<>
							<Button
								type="button"
								onClick={handleExportSelected}
								className="inline-flex h-11 flex-row items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
								<IconDownload size={18} />
								Export ({selectedCount})
							</Button>
							<Button
								type="button"
								onClick={openBulkDelete}
								className="inline-flex h-11 flex-row items-center gap-2 whitespace-nowrap rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red">
								<IconTrash size={18} />
								Delete ({selectedCount})
							</Button>
						</>
					)}

					<Button
						type="button"
						onClick={() => setModalOpen(true)}
						className="inline-flex h-11 flex-row items-center gap-2 whitespace-nowrap rounded-xl bg-primary-1 px-4 text-sm font-semibold text-white hover:bg-primary-1 hover:brightness-110">
						<IconPlus size={18} />
						Add customer
					</Button>
				</div>
			</div>

			<div className="overflow-x-auto">
				<Table className="w-full">
					<TableHeader>
						{table.getHeaderGroups().map((headerGroup) => (
							<TableRow
								key={headerGroup.id}
								className="bg-slate-50 hover:bg-slate-50">
								{headerGroup.headers.map((header) => {
									const sorted = header.column.getIsSorted();
									const isSortable =
										typeof header.column.columnDef.header === "string" &&
										header.column.getCanSort();
									const content = header.isPlaceholder
										? null
										: flexRender(
												header.column.columnDef.header,
												header.getContext(),
											);
									const SortIcon =
										sorted === "asc"
											? IconArrowUp
											: sorted === "desc"
												? IconArrowDown
												: IconArrowsSort;

									return (
										<TableHead
											key={header.id}
											aria-sort={
												sorted === "asc"
													? "ascending"
													: sorted === "desc"
														? "descending"
														: undefined
											}
											className="h-11 whitespace-nowrap px-4 text-xs font-medium text-slate-500">
											{isSortable ? (
												<button
													type="button"
													onClick={header.column.getToggleSortingHandler()}
													className="inline-flex items-center gap-1.5 hover:text-slate-900">
													{content}
													<SortIcon
														size={14}
														aria-hidden="true"
														className={
															sorted ? "text-slate-900" : "text-slate-400"
														}
													/>
												</button>
											) : (
												content
											)}
										</TableHead>
									);
								})}
							</TableRow>
						))}
					</TableHeader>
					<TableBody>
						{table.getRowModel().rows.length ? (
							table.getRowModel().rows.map((row) => (
								<TableRow
									key={row.id}
									data-state={row.getIsSelected() ? "selected" : undefined}
									className="border-slate-100 hover:bg-slate-50 data-[state=selected]:bg-sky-50">
									{row.getVisibleCells().map((cell) => (
										<TableCell key={cell.id} className="px-4 py-3">
											{flexRender(
												cell.column.columnDef.cell,
												cell.getContext(),
											)}
										</TableCell>
									))}
								</TableRow>
							))
						) : (
							<TableRow>
								<TableCell
									colSpan={columns.length}
									className="h-40 text-center">
									<p className="text-sm font-medium text-slate-900">
										{hasFilters ? "No matching customers" : "No customers yet"}
									</p>
									<p className="mt-1 text-sm text-slate-500">
										{hasFilters
											? "Try a different search or date range."
											: "Select Add customer to create the first one."}
									</p>
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</div>

			{/* Footer */}
			<div className="flex flex-row w-full justify-between items-center gap-3 border-t border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 xl:flex-row xl:justify-between">
				<div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
					<p aria-live="polite">
						{totalRows ? (
							<>
								Showing{" "}
								<span className="font-semibold text-slate-900">
									{pageIndex * pageSize + 1}–
									{Math.min((pageIndex + 1) * pageSize, totalRows)}
								</span>{" "}
								of{" "}
								<span className="font-semibold text-slate-900">
									{totalRows}
								</span>
							</>
						) : (
							"Showing 0 customers"
						)}
						{selectedCount > 0 && ` (${selectedCount} selected)`}
					</p>

					<label className="flex items-center gap-2">
						Rows per page
						<select
							value={pageSize === ALL_ROWS ? "all" : String(pageSize)}
							onChange={(e) =>
								setPagination({
									pageIndex: 0,
									pageSize:
										e.target.value === "all"
											? ALL_ROWS
											: Number(e.target.value),
								})
							}
							className="h-9 w-[84px] cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-sm font-medium text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#126aa1]">
							{PAGE_SIZES.map((size) => (
								<option key={size} value={size}>
									{size}
								</option>
							))}
							<option value="all">All</option>
						</select>
					</label>
				</div>

				{pageCount > 1 && (
					<nav
						aria-label="Pagination"
						className="flex flex-wrap items-center justify-center gap-1.5">
						<button
							type="button"
							aria-label="Previous page"
							onClick={() => table.previousPage()}
							disabled={!table.getCanPreviousPage()}
							className={`${pageButtonClass} ${idlePageClass}`}>
							<ChevronLeft className="h-4 w-4" />
						</button>

						{getPageItems(pageIndex, pageCount).map((item, i) =>
							item === "gap" ? (
								<span
									key={`gap-${i}`}
									aria-hidden="true"
									className="px-1 text-slate-400">
									…
								</span>
							) : (
								<button
									key={item}
									type="button"
									aria-label={`Page ${item + 1}`}
									aria-current={item === pageIndex ? "page" : undefined}
									onClick={() => table.setPageIndex(item)}
									className={`${pageButtonClass} ${
										item === pageIndex ? currentPageClass : idlePageClass
									}`}>
									{item + 1}
								</button>
							),
						)}

						<button
							type="button"
							aria-label="Next page"
							onClick={() => table.nextPage()}
							disabled={!table.getCanNextPage()}
							className={`${pageButtonClass} ${idlePageClass}`}>
							<ChevronRight className="h-4 w-4" />
						</button>
					</nav>
				)}
			</div>

			{/* Bulk delete confirmation */}
			{bulkDeleteIds && (
				<Modal isOpen onClose={closeBulkDelete} title="Delete customers">
					<div className="w-full pt-3 font-inter md:w-[440px]">
						<p className="text-sm text-slate-700">
							Delete{" "}
							<strong>
								{bulkDeleteIds.length} customer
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
								className="h-10 rounded-lg bg-red px-4 text-sm font-semibold text-white hover:bg-red">
								{isBulkDeleting && (
									<IconLoader2 size={16} className="mr-2 animate-spin" />
								)}
								{isBulkDeleting
									? "Deleting..."
									: `Delete ${bulkDeleteIds.length}`}
							</Button>
						</div>
					</div>
				</Modal>
			)}
		</div>
	);
}
