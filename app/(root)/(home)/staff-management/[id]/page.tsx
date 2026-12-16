"use client";

import HeaderBox from "@/components/HeaderBox";
import Loader from "@/components/Loader";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { IconEdit, IconTrash } from "@tabler/icons-react";
import axios from "axios";
import { getSession } from "next-auth/react";
import Image from "next/image";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";

interface StaffMember {
	_id: string;
	id?: string;
	name?: string;
	first_name?: string;
	last_name?: string;
	email?: string;
	phone?: string;
	account_number?: string;
	bank_name?: string;
	staff_code?: string;
	role?: string;
	permissions?: string[];
	isActive?: boolean;
	profile_pic?: string;
	createdAt?: string;
	updatedAt?: string;
}

interface RoleDefinition {
	key: string;
	name: string;
	permissions: string[];
	builtIn?: boolean;
}

function StaffDetails() {
	const { id } = useParams();
	const staffId = Array.isArray(id) ? id[0] : id;

	const [isLoading, setIsLoading] = useState<boolean>(false);
	const [userData, setUserData] = useState<StaffMember | null>(null);
	const [roles, setRoles] = useState<RoleDefinition[]>([]);
	const [isRestoreModalOpen, setRestoreModalOpen] = useState(false);
	const [isEditModalOpen, setEditModalOpen] = useState(false);
	const [editData, setEditData] = useState({
		id: "",
		firstName: "",
		lastName: "",
		email: "",
		phone: "",
		accountNumber: "",
		bankName: "",
		staffId: "",
		role: "admin",
	});

	const authHeaders = async () => {
		const session = await getSession();
		const accessToken = (session as { accessToken?: string } | null)
			?.accessToken;
		if (!accessToken) {
			toast.error("Your session has expired. Sign in again.");
			return null;
		}
		return {
			Accept: "application/json",
			Authorization: `Bearer ${accessToken}`,
		};
	};

	/* ---------- Load staff + roles ---------- */

	const fetchStaff = useCallback(async () => {
		if (!staffId) return;
		setIsLoading(true);
		try {
			const headers = await authHeaders();
			if (!headers) return;

			const response = await axios.get(`/api/admin/users/${staffId}`, {
				headers,
			});
			if (response.data?.status === "success") {
				setUserData(response.data.data);
			} else {
				throw new Error(response.data?.error || "Failed to load staff");
			}
		} catch (error) {
			console.error("Error fetching staff:", error);
			toast.error("Failed to load staff details.");
		} finally {
			setIsLoading(false);
		}
	}, [staffId]);

	const fetchRoles = useCallback(async () => {
		try {
			const headers = await authHeaders();
			if (!headers) return;
			const response = await axios.get("/api/admin/roles", { headers });
			if (response.data?.status === "success") {
				setRoles(response.data.roles || []);
			}
		} catch (error) {
			console.error("Error fetching roles:", error);
		}
	}, []);

	useEffect(() => {
		fetchStaff();
		fetchRoles();
	}, [fetchStaff, fetchRoles]);

	/* ---------- Derived ---------- */

	const displayName = useMemo(() => {
		if (!userData) return "—";
		if (userData.name) return userData.name;
		return (
			[userData.first_name, userData.last_name].filter(Boolean).join(" ") || "—"
		);
	}, [userData]);

	const roleName = (key?: string) => {
		if (!key) return "—";
		const match = roles.find((r) => r.key === key);
		return match ? match.name.replace(/_/g, " ") : key.replace(/_/g, " ");
	};

	const rolePermissions = useMemo(() => {
		if (!userData?.role) return [];
		const match = roles.find((r) => r.key === userData.role);
		return match?.permissions ?? [];
	}, [userData, roles]);

	const statusLabel = userData?.isActive ? "active" : "inactive";

	const formatCreated = (value?: string) => {
		if (!value) return "—";
		const d = new Date(value);
		if (Number.isNaN(d.getTime())) return "—";
		return d.toLocaleDateString("en-GB", {
			day: "numeric",
			month: "long",
			year: "numeric",
		});
	};

	/* ---------- Actions ---------- */

	const openEditModal = () => {
		if (!userData) return;
		const [first, ...rest] = (userData.name || "").split(" ");
		setEditData({
			id: userData._id,
			firstName: userData.first_name || first || "",
			lastName: userData.last_name || rest.join(" ") || "",
			email: userData.email ?? "",
			phone: userData.phone ?? "",
			accountNumber: userData.account_number ?? "",
			bankName: userData.bank_name ?? "",
			staffId: userData.staff_code ?? "",
			role: userData.role ?? "admin",
		});
		setEditModalOpen(true);
	};

	const closeEditModal = () => setEditModalOpen(false);

	const handleEditStaff = async () => {
		try {
			setIsLoading(true);
			const headers = await authHeaders();
			if (!headers) return;

			await axios.put(
				`/api/admin/users/${editData.id}`,
				{
					name: `${editData.firstName} ${editData.lastName}`.trim(),
					first_name: editData.firstName,
					last_name: editData.lastName,
					email: editData.email,
					phone: editData.phone,
					account_number: editData.accountNumber,
					bank_name: editData.bankName,
					staff_code: editData.staffId,
					role: editData.role,
				},
				{ headers },
			);

			toast.success("Staff updated successfully.");
			closeEditModal();
			await fetchStaff();
		} catch (error: unknown) {
			console.error("Error updating staff:", error);
			if (axios.isAxiosError(error)) {
				toast.error(
					error.response?.data?.error ||
						error.message ||
						"Failed to update staff. Please try again.",
				);
			} else {
				toast.error("Failed to update staff. Please try again.");
			}
		} finally {
			setIsLoading(false);
		}
	};

	const openRestoreModal = () => setRestoreModalOpen(true);
	const closeRestoreModal = () => setRestoreModalOpen(false);

	const toggleActive = async () => {
		if (!userData) return;
		try {
			setIsLoading(true);
			const headers = await authHeaders();
			if (!headers) return;

			const action = userData.isActive ? "suspend" : "reactivate";
			await axios.patch(
				`/api/admin/users/${userData._id}`,
				{ action },
				{ headers },
			);
			toast.success(
				action === "suspend"
					? "Staff suspended successfully."
					: "Staff reactivated successfully.",
			);
			closeRestoreModal();
			await fetchStaff();
		} catch (error) {
			console.error("Error updating staff status:", error);
			toast.error("Failed to update staff status. Please try again.");
		} finally {
			setIsLoading(false);
		}
	};

	if (isLoading && !userData) {
		return <Loader />;
	}

	return (
		<div>
			<HeaderBox title="Staff Details" />

			{/* Edit Staff modal */}
			{isEditModalOpen && (
				<Modal
					isOpen={isEditModalOpen}
					onClose={closeEditModal}
					title="Edit Staff">
					<div className="bg-white p-0 budget rounded-lg transition-transform ease-in-out">
						<div className="mt-3 border-t-[1px] border-[#E2E4E9] pt-2">
							<div className="flex flex-col gap-2">
								<p className="text-xs text-primary-6">First Name</p>
								<Input
									type="text"
									placeholder="Enter First Name"
									className="focus:border-none mt-2"
									value={editData.firstName}
									onChange={(e) =>
										setEditData({ ...editData, firstName: e.target.value })
									}
								/>
								<p className="text-xs text-primary-6 mt-2">Last Name</p>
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
								<p className="text-xs text-primary-6 mt-2">Phone number</p>
								<Input
									type="text"
									placeholder="Enter Phone Number"
									className="focus:border-none mt-2"
									value={editData.phone}
									onChange={(e) =>
										setEditData({ ...editData, phone: e.target.value })
									}
								/>
								<p className="text-xs text-primary-6 mt-2">Account number</p>
								<Input
									type="text"
									placeholder="Enter Account Number"
									className="focus:border-none mt-2"
									value={editData.accountNumber}
									onChange={(e) =>
										setEditData({
											...editData,
											accountNumber: e.target.value,
										})
									}
								/>
								<p className="text-xs text-primary-6 mt-2">Bank</p>
								<Input
									type="text"
									placeholder="Enter Bank"
									className="focus:border-none mt-2"
									value={editData.bankName}
									onChange={(e) =>
										setEditData({ ...editData, bankName: e.target.value })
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
									<SelectContent className="bg-white">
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
									className="bg-primary-1 text-white font-inter text-xs"
									onClick={handleEditStaff}
									disabled={isLoading}>
									{isLoading ? "Updating..." : "Update Staff"}
								</Button>
							</div>
						</div>
					</div>
				</Modal>
			)}

			{/* Suspend / reactivate confirmation */}
			{isRestoreModalOpen && (
				<Modal onClose={closeRestoreModal} isOpen={isRestoreModalOpen}>
					<p className="mt-4">
						Are you sure you want to{" "}
						{userData?.isActive ? "suspend" : "reactivate"} {displayName}&apos;s
						account?
					</p>
					<p className="text-sm text-primary-6">
						{userData?.isActive
							? "They won't be able to sign in until reactivated."
							: "They'll regain access to the admin panel."}
					</p>
					<div className="flex flex-row justify-end items-center gap-3 font-inter mt-4">
						<Button
							className="border-[#E8E8E8] border-[1px] text-primary-6 text-xs"
							onClick={closeRestoreModal}>
							Cancel
						</Button>
						<Button
							className="bg-[#F04F4A] text-white font-inter text-xs modal-delete"
							onClick={toggleActive}
							disabled={isLoading}>
							Yes, Confirm
						</Button>
					</div>
				</Modal>
			)}

			<div className="w-full mx-auto p-6 bg-white rounded-lg shadow-sm">
				{/* Header Section */}
				<div className="mb-8">
					<p className="text-gray-500 text-sm mb-4">
						Created {formatCreated(userData?.createdAt)}
					</p>

					<div className="flex flex-wrap justify-between items-start gap-4">
						<div className="flex flex-row justify-start items-center gap-3">
							<Image
								src={userData?.profile_pic || "/images/use.png"}
								alt={displayName}
								width={80}
								height={80}
								className="w-[80px] h-[80px] rounded-full object-cover"
							/>
							<div>
								<h1 className="text-2xl font-semibold">{displayName}</h1>
								<div className="flex items-center gap-4 mt-2">
									<span className="text-gray-600">
										{userData?.email || "—"}
									</span>
									<span
										className={`px-3 py-1 text-xs rounded-full ${
											statusLabel === "active"
												? "bg-emerald-100 text-emerald-800"
												: "bg-red-100 text-red-800"
										}`}>
										{statusLabel}
									</span>
								</div>
							</div>
						</div>

						<div className="flex gap-3">
							<button
								className="px-4 py-2 border border-gray-300 rounded-md text-sm hover:bg-gray-50 flex flex-row justify-between items-center gap-3"
								onClick={openEditModal}>
								<IconEdit /> Edit
							</button>
							<button
								className={`px-4 py-2 border rounded-md text-sm flex flex-row justify-between items-center gap-3 ${
									userData?.isActive
										? "border-red-300 text-red-600 hover:bg-red-50"
										: "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
								}`}
								onClick={openRestoreModal}>
								<IconTrash /> {userData?.isActive ? "Deactivate" : "Reactivate"}
							</button>
						</div>
					</div>
				</div>

				{/* Details Sections */}
				<div className="space-y-8">
					{/* Personal Details */}
					<div>
						<h2 className="text-lg font-medium mb-4 pb-2 border-b border-gray-200">
							Personal details
						</h2>
						<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
							<div>
								<h3 className="text-sm font-medium text-gray-500 mb-1">
									Email
								</h3>
								<p className="text-gray-800">{userData?.email || "—"}</p>
							</div>
							<div>
								<h3 className="text-sm font-medium text-gray-500 mb-1">
									Phone number
								</h3>
								<p className="text-gray-800">{userData?.phone || "—"}</p>
							</div>
						</div>
					</div>

					{/* Role Details */}
					<div>
						<h2 className="text-lg font-medium mb-4 pb-2 border-b border-gray-200">
							Role details
						</h2>
						<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
							<div>
								<h3 className="text-sm font-medium text-gray-500 mb-1">Role</h3>
								<p className="text-gray-800 capitalize">
									{roleName(userData?.role)}
								</p>
							</div>
							<div>
								<h3 className="text-sm font-medium text-gray-500 mb-1">
									Destination account
								</h3>
								<p className="text-gray-800">
									{[userData?.account_number, userData?.bank_name]
										.filter(Boolean)
										.join(", ") || "—"}
								</p>
							</div>
						</div>

						{/* Permissions */}
						<div className="mt-6">
							<h3 className="text-sm font-medium text-gray-500 mb-2">
								Permissions
							</h3>
							{rolePermissions.length === 0 ? (
								<p className="text-sm text-gray-500">
									No permissions assigned to this role.
								</p>
							) : (
								<div className="flex flex-wrap gap-2">
									{rolePermissions.map((perm) => (
										<span
											key={perm}
											className="rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
											{perm}
										</span>
									))}
								</div>
							)}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}

export default StaffDetails;
