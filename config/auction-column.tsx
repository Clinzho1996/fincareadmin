// app/admin/auctions/page.jsx
"use client";

import { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal } from "lucide-react";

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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { IconEye, IconTrash } from "@tabler/icons-react";
import axios from "axios";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { AuctionDataTable } from "./auction-table";

export type Auction = {
	_id: string;
	title: string;
	description: string;
	auctionName: string;
	investmentName: string;
	reservePrice: number;
	currentBid: number;
	status: string;
	startDate: string;
	endDate: string;
	createdAt: string;
	updatedAt: string;
	bidsCount?: number;
};

declare module "next-auth" {
	interface Session {
		accessToken?: string;
	}
}

const STATUS_STYLES: Record<string, string> = {
	active: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	completed: "bg-sky-50 text-sky-700 ring-sky-600/20",
	cancelled: "bg-red-50 text-red-700 ring-red-600/20",
	pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
};

const AuctionTable = () => {
	const { data: session } = useSession();
	const accessToken = session?.accessToken;
	const [isDeleteModalOpen, setDeleteModalOpen] = useState(false);
	const [selectedRow, setSelectedRow] = useState<any>(null);
	const [isLoading, setIsLoading] = useState<boolean>(false);
	const [tableData, setTableData] = useState<Auction[]>([]);
	const [statusFilter, setStatusFilter] = useState<string>("all");

	const openDeleteModal = (row: any) => {
		setSelectedRow(row.original);
		setDeleteModalOpen(true);
	};

	const closeDeleteModal = () => {
		setDeleteModalOpen(false);
	};

	// -------------- Fetch Auctions --------------
	const fetchAuctions = async () => {
		if (!accessToken) return;

		try {
			setIsLoading(true);
			const response = await fetch("/api/admin/auctions", {
				headers: {
					Authorization: `Bearer ${accessToken}`,
				},
			});

			const result = await response.json();

			if (result.auctions) {
				setTableData(result.auctions);
			}
		} catch (error) {
			console.error("Error fetching auctions:", error);
			toast.error("Failed to fetch auctions.");
		} finally {
			setIsLoading(false);
		}
	};

	// -------------- Delete Auction --------------
	const deleteAuction = async (id: string) => {
		if (!accessToken) return;

		try {
			await axios.delete(`/api/admin/auctions?auctionId=${id}`, {
				headers: { Authorization: `Bearer ${accessToken}` },
			});
			setTableData((prev) => prev.filter((auction) => auction._id !== id));
			toast.success("Auction deleted successfully.");
		} catch (error) {
			console.error("Error deleting auction:", error);
			const message =
				axios.isAxiosError(error) && error.response?.data?.error
					? error.response.data.error
					: "Failed to delete auction.";
			toast.error(message);
		}
	};

	useEffect(() => {
		if (accessToken) {
			fetchAuctions();
		}
	}, [accessToken]);

	const formatCurrency = (amount: number) => {
		return new Intl.NumberFormat("en-NG", {
			style: "currency",
			currency: "NGN",
		}).format(amount);
	};

	const formatDate = (rawDate: string | Date) => {
		const options: Intl.DateTimeFormatOptions = {
			year: "numeric",
			month: "short",
			day: "numeric",
		};
		const parsedDate =
			typeof rawDate === "string" ? new Date(rawDate) : rawDate;
		return new Intl.DateTimeFormat("en-US", options).format(parsedDate);
	};

	const filteredAuctions =
		statusFilter === "all"
			? tableData
			: tableData.filter((auction) => auction.status === statusFilter);

	const columns: ColumnDef<Auction>[] = [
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
			accessorKey: "auctionName",
			header: "Auction name",
			cell: ({ row }) => {
				const auction = row.original;
				return (
					<span className="text-sm font-medium text-slate-900">
						{auction.auctionName || auction.title}
					</span>
				);
			},
		},
		{
			accessorKey: "investmentName",
			header: "Investment",
			cell: ({ row }) => {
				const investment = row.original.investmentName;
				const auction = row.original;
				return (
					<span className="text-sm capitalize text-slate-700">
						{investment} {auction.description && `- ${auction.description}`}
					</span>
				);
			},
		},
		{
			accessorKey: "reservePrice",
			header: "Reserve price",
			cell: ({ row }) => {
				const price = row.original.reservePrice || 0;
				return (
					<span className="text-sm tabular-nums text-slate-700">
						{formatCurrency(price)}
					</span>
				);
			},
		},
		{
			accessorKey: "currentBid",
			header: "Current bid",
			cell: ({ row }) => {
				const bid = row.original.currentBid || 0;
				return (
					<span className="text-sm font-semibold tabular-nums text-slate-900">
						{formatCurrency(bid)}
					</span>
				);
			},
		},
		{
			accessorKey: "bidsCount",
			header: "Bids",
			cell: ({ row }) => {
				const bids = row.original.bidsCount || 0;
				return (
					<span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium tabular-nums text-slate-700">
						{bids}
					</span>
				);
			},
		},
		{
			accessorKey: "startDate",
			header: "Start date",
			cell: ({ row }) => {
				const date = row.original.startDate;
				return (
					<span className="whitespace-nowrap text-xs text-slate-500">
						{formatDate(date)}
					</span>
				);
			},
		},
		{
			accessorKey: "endDate",
			header: "End date",
			cell: ({ row }) => {
				const date = row.original.endDate;
				return (
					<span className="whitespace-nowrap text-xs text-slate-500">
						{formatDate(date)}
					</span>
				);
			},
		},
		{
			accessorKey: "status",
			header: "Status",
			cell: ({ row }) => {
				const status = row.getValue<string>("status");
				return (
					<span
						className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${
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
			header: "Action",
			cell: ({ row }) => {
				const auction = row.original;

				return (
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button
								variant="ghost"
								className="h-9 w-9 rounded-lg border border-slate-200 bg-white p-0 text-slate-600 hover:bg-slate-50">
								<span className="sr-only">Open menu</span>
								<MoreHorizontal className="h-4 w-4" />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent
							align="end"
							className="w-52 rounded-xl border-slate-200 bg-white p-1.5 shadow-lg">
							<Link href={`/auctions/${auction._id}`}>
								<DropdownMenuItem className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-700 focus:bg-slate-100">
									<IconEye size={17} />
									<p className="text-sm font-inter">View auction</p>
								</DropdownMenuItem>
							</Link>
							<DropdownMenuItem
								className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-red-600 focus:bg-red-50 focus:text-red-700"
								onClick={() => openDeleteModal(row)}>
								<IconTrash size={17} />
								<p className="text-sm font-inter">Delete auction</p>
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				);
			},
		},
	];

	return (
		<>
			{/* Toolbar */}
			<div className="mb-4 mt-3 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
				<div>
					{/* <h2 className="text-base font-semibold text-slate-900">
						Auction management
					</h2> */}
					<p className="mt-0.5 text-sm text-slate-500">
						Manage auctions, bids, and status
					</p>
				</div>

				<div className="flex flex-wrap items-center gap-2">
					<span className="text-sm text-slate-600">Filter by status:</span>
					<Select value={statusFilter} onValueChange={setStatusFilter}>
						<SelectTrigger
							aria-label="Filter by status"
							className="h-11 w-40 rounded-xl border-slate-200 text-sm">
							<SelectValue placeholder="All statuses" />
						</SelectTrigger>
						<SelectContent className="bg-white">
							<SelectItem value="all">All</SelectItem>
							<SelectItem value="active">Active</SelectItem>
							<SelectItem value="completed">Completed</SelectItem>
							<SelectItem value="cancelled">Cancelled</SelectItem>
							<SelectItem value="pending">Pending</SelectItem>
						</SelectContent>
					</Select>
				</div>
			</div>

			{isLoading ? (
				<Loader />
			) : (
				<AuctionDataTable columns={columns} data={filteredAuctions} />
			)}

			{isDeleteModalOpen && (
				<Modal onClose={closeDeleteModal} isOpen={isDeleteModalOpen}>
					<div className="font-inter">
						<p className="text-sm text-slate-700">
							Are you sure you want to delete the auction "{selectedRow?.title}
							"?
						</p>
						<p className="mt-1 text-sm text-slate-500">
							This action cannot be undone.
						</p>
						<div className="mt-5 flex flex-row items-center justify-end gap-3 border-t border-slate-200 pt-4">
							<Button
								className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
								onClick={closeDeleteModal}>
								Cancel
							</Button>
							<Button
								className="h-10 rounded-lg bg-red px-4 text-sm font-semibold text-white hover:bg-red-700"
								onClick={async () => {
									await deleteAuction(selectedRow._id);
									closeDeleteModal();
								}}>
								Yes, delete
							</Button>
						</div>
					</div>
				</Modal>
			)}
		</>
	);
};

export default AuctionTable;
