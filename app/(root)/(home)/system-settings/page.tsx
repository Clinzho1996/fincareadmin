// app/admin/settings/page.jsx
"use client";

import HeaderBox from "@/components/HeaderBox";
import {
	IconAlertCircle,
	IconClock,
	IconEdit,
	IconHistory,
	IconKey,
	IconLoader2,
	IconSettings,
	IconUser,
} from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, ReactNode, useEffect, useState } from "react";
import { toast } from "react-toastify";

/* ---------- Types ---------- */

interface LoanSettings {
	interestRate: number;
	processingFeeRate: number;
	updatedAt: string;
	updatedBy: string;
}

interface SettingsHistory {
	_id: string;
	previousSettings: LoanSettings;
	updatedBy: string;
	updatedAt: string;
}

interface Profile {
	_id?: string;
	name?: string;
	first_name?: string;
	last_name?: string;
	email?: string;
	phone?: string;
	role?: string;
	staff_code?: string;
	createdAt?: string;
}

type Tab = "loan" | "account";

/* ---------- Design tokens ---------- */

const CARD = "rounded-2xl border border-slate-200 bg-white";

const buttonBase =
	"inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-50";

const primaryButton = `${buttonBase} h-11 bg-primary-1 px-4 font-semibold text-white enabled:hover:brightness-110`;
const secondaryButton = `${buttonBase} h-9 border border-slate-200 bg-white px-3 text-slate-700 enabled:hover:bg-slate-50`;

const inputClass =
	"h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#126aa1] focus:ring-4 focus:ring-[#126aa1]/10";

/* ---------- Formatters ---------- */

const currencyFormatter = new Intl.NumberFormat("en-NG", {
	style: "currency",
	currency: "NGN",
});

const formatCurrency = (amount?: number | null) => {
	const n = Number(amount);
	return Number.isFinite(n) ? currencyFormatter.format(n) : "—";
};

const formatDate = (value?: string) => {
	if (!value) return "—";
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
};

const toNumber = (value: string, fallback = 0) => {
	const n = parseFloat(value);
	return Number.isFinite(n) ? n : fallback;
};

/* ---------- Small components ---------- */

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
			className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
			<IconAlertCircle size={18} aria-hidden="true" />
			<p className="flex-1">{message}</p>
			<button type="button" onClick={onRetry} className={secondaryButton}>
				Try again
			</button>
		</div>
	);
}

function InfoCard({
	title,
	description,
	icon,
	children,
}: {
	title: string;
	description?: string;
	icon?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className={`${CARD} p-5`}>
			<div className="mb-3">
				<h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
					{icon}
					{title}
				</h2>
				{description && (
					<p className="mt-0.5 text-sm text-slate-500">{description}</p>
				)}
			</div>
			{children}
		</section>
	);
}

/* ---------- Page ---------- */

export default function AdminSettingsPage() {
	const { data: session } = useSession();
	const accessToken = (session as { accessToken?: string } | null)?.accessToken;
	const router = useRouter();
	const searchParams = useSearchParams();

	const initialTab: Tab =
		searchParams.get("tab") === "account" ? "account" : "loan";
	const [tab, setTab] = useState<Tab>(initialTab);

	/* ---------- Loan settings state ---------- */

	const [settings, setSettings] = useState<LoanSettings | null>(null);
	const [history, setHistory] = useState<SettingsHistory[]>([]);
	const [error, setError] = useState("");
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [loadingHistory, setLoadingHistory] = useState(false);

	const [formData, setFormData] = useState({
		interestRate: "",
		processingFeeRate: "",
	});

	/* ---------- Account state ---------- */

	const [profile, setProfile] = useState<Profile | null>(null);
	const [profileLoading, setProfileLoading] = useState(false);
	const [profileSaving, setProfileSaving] = useState(false);
	const [profileForm, setProfileForm] = useState({
		firstName: "",
		lastName: "",
		phone: "",
	});

	const [passwordForm, setPasswordForm] = useState({
		currentPassword: "",
		newPassword: "",
		confirmPassword: "",
	});
	const [passwordSaving, setPasswordSaving] = useState(false);

	/* ---------- Fetchers ---------- */

	const fetchSettings = async () => {
		if (!accessToken) return;
		try {
			setLoading(true);
			setError("");

			const res = await fetch("/api/admin/loans/settings", {
				method: "GET",
				headers: { Authorization: `Bearer ${accessToken}` },
				cache: "no-store",
			});

			if (res.status === 403) {
				setError("You don't have permission to access this page.");
				return;
			}

			const data = await res.json();
			if (data.status === "success") {
				setSettings(data.data);
				setFormData({
					interestRate: String(data.data.interestRate ?? ""),
					processingFeeRate: String(data.data.processingFeeRate ?? ""),
				});
			} else {
				throw new Error(data.error || "Failed to load settings");
			}
		} catch (err) {
			console.error("Error fetching settings:", err);
			toast.error("Failed to load settings");
			setError("Couldn't load settings.");
		} finally {
			setLoading(false);
		}
	};

	const fetchHistory = async () => {
		if (!accessToken) return;
		try {
			setLoadingHistory(true);
			const res = await fetch("/api/admin/settings/history", {
				method: "GET",
				headers: { Authorization: `Bearer ${accessToken}` },
				cache: "no-store",
			});
			const data = await res.json();
			if (data.status === "success") {
				setHistory(data.data.history ?? []);
			}
		} catch (err) {
			console.error("Error fetching history:", (err as Error).message);
			toast.error("Failed to load history");
		} finally {
			setLoadingHistory(false);
		}
	};

	const fetchProfile = async () => {
		if (!accessToken) return;
		try {
			setProfileLoading(true);
			const res = await fetch("/api/admin/profile", {
				headers: { Authorization: `Bearer ${accessToken}` },
				cache: "no-store",
			});
			const data = await res.json();
			if (data.status === "success") {
				setProfile(data.data);
				const [first, ...rest] = (data.data.name || "").split(" ");
				setProfileForm({
					firstName: data.data.first_name || first || "",
					lastName: data.data.last_name || rest.join(" ") || "",
					phone: data.data.phone || "",
				});
			}
		} catch (err) {
			console.error("Error fetching profile:", (err as Error).message);
			toast.error("Failed to load profile");
		} finally {
			setProfileLoading(false);
		}
	};

	useEffect(() => {
		if (accessToken) fetchSettings();
	}, [accessToken]);

	useEffect(() => {
		if (tab === "account" && accessToken && !profile) fetchProfile();
	}, [tab, accessToken, profile]);

	/* ---------- Tab switching (keeps URL in sync) ---------- */

	const switchTab = (next: Tab) => {
		setTab(next);
		const params = new URLSearchParams(searchParams.toString());
		if (next === "loan") params.delete("tab");
		else params.set("tab", next);
		const query = params.toString();
		router.replace(query ? `/system-settings?${query}` : "/system-settings");
	};

	/* ---------- Save loan settings ---------- */

	const saveSettings = async (event: FormEvent) => {
		event.preventDefault();

		const interestRate = toNumber(formData.interestRate);
		if (interestRate <= 0) {
			toast.error("Please enter a valid interest rate.");
			return;
		}

		setSaving(true);
		try {
			const res = await fetch("/api/admin/loans/settings", {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({
					interestRate,
					processingFeeRate: formData.processingFeeRate
						? toNumber(formData.processingFeeRate)
						: undefined,
				}),
			});

			const data = await res.json();

			if (data.status === "success") {
				toast.success("Loan settings updated. New loans will use these rates.");
				await fetchSettings();
				await fetchHistory();
			} else {
				toast.error(data.error || "Failed to update settings");
			}
		} catch (err) {
			console.error("Error saving settings:", (err as Error).message);
			toast.error("Failed to update settings");
		} finally {
			setSaving(false);
		}
	};

	/* ---------- Save profile ---------- */

	const saveProfile = async (event: FormEvent) => {
		event.preventDefault();
		if (!profileForm.firstName.trim() || !profileForm.lastName.trim()) {
			toast.error("Enter your first and last name.");
			return;
		}

		setProfileSaving(true);
		try {
			const res = await fetch("/api/admin/profile", {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({
					name: `${profileForm.firstName.trim()} ${profileForm.lastName.trim()}`.trim(),
					first_name: profileForm.firstName.trim(),
					last_name: profileForm.lastName.trim(),
					phone: profileForm.phone.trim(),
				}),
			});
			const data = await res.json().catch(() => null);
			if (!res.ok || data?.status !== "success") {
				throw new Error(data?.error || "Failed to update profile");
			}
			toast.success("Profile updated successfully.");
			await fetchProfile();
		} catch (err) {
			toast.error((err as Error).message || "Failed to update profile");
		} finally {
			setProfileSaving(false);
		}
	};

	/* ---------- Change password ---------- */

	const changePassword = async (event: FormEvent) => {
		event.preventDefault();

		const { currentPassword, newPassword, confirmPassword } = passwordForm;
		if (!currentPassword || !newPassword || !confirmPassword) {
			toast.error("Fill in all password fields.");
			return;
		}
		if (newPassword.length < 8) {
			toast.error("New password must be at least 8 characters.");
			return;
		}
		if (newPassword !== confirmPassword) {
			toast.error("New password and confirmation don't match.");
			return;
		}
		if (newPassword === currentPassword) {
			toast.error("New password must be different from the current one.");
			return;
		}

		setPasswordSaving(true);
		try {
			const res = await fetch("/api/admin/profile/password", {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${accessToken}`,
				},
				body: JSON.stringify({ currentPassword, newPassword }),
			});
			const data = await res.json().catch(() => null);
			if (!res.ok || data?.status !== "success") {
				throw new Error(data?.error || "Failed to change password");
			}
			toast.success("Password changed successfully.");
			setPasswordForm({
				currentPassword: "",
				newPassword: "",
				confirmPassword: "",
			});
		} catch (err) {
			toast.error((err as Error).message || "Failed to change password");
		} finally {
			setPasswordSaving(false);
		}
	};

	/* ---------- Impact preview (NaN-safe) ---------- */

	const previewRows = [100000, 500000, 1000000].map((amount) => {
		const interestPct = toNumber(formData.interestRate);
		const feePct = toNumber(formData.processingFeeRate);
		const interest = amount * (interestPct / 100);
		const fee = amount * (feePct / 100);
		const total = amount + interest;
		const monthly = total / 12;
		return { amount, interest, fee, total, monthly };
	});

	const roleLabel = profile?.role ? profile.role.replace(/_/g, " ") : "—";

	/* ---------- Loading ---------- */

	if (loading && !settings) {
		return (
			<>
				<HeaderBox title="Settings" />
				<div className="flex h-64 items-center justify-center">
					<IconLoader2 className="animate-spin text-[#126aa1]" />
					<span className="sr-only">Loading settings</span>
				</div>
			</>
		);
	}

	if (error && !settings) {
		return (
			<>
				<HeaderBox title="Settings" />
				<div className="p-4 font-inter sm:p-6">
					<ErrorBanner message={error} onRetry={fetchSettings} />
				</div>
			</>
		);
	}

	/* ---------- Render ---------- */

	return (
		<>
			<HeaderBox title="Settings" />
			<div className="space-y-5 p-4 font-inter sm:p-6">
				{/* Tabs */}
				<div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
					{[
						{
							key: "loan" as Tab,
							label: "Loan settings",
							icon: <IconSettings size={16} />,
						},
						{
							key: "account" as Tab,
							label: "Account & profile",
							icon: <IconUser size={16} />,
						},
					].map(({ key, label, icon }) => (
						<button
							key={key}
							type="button"
							onClick={() => switchTab(key)}
							aria-pressed={tab === key}
							className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition ${
								tab === key
									? "bg-slate-600 text-white"
									: "text-slate-600 hover:bg-slate-50"
							}`}>
							{icon}
							{label}
						</button>
					))}
				</div>

				{tab === "loan" && (
					<>
						{error && settings && (
							<ErrorBanner
								message="Couldn't refresh settings. Values may be out of date."
								onRetry={fetchSettings}
							/>
						)}

						<div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
							{/* Current settings */}
							<InfoCard
								title="Current loan settings"
								description="These rates apply to all new loan applications"
								icon={<IconSettings size={18} />}>
								{settings ? (
									<dl className="divide-y divide-slate-100">
										<div className="flex items-center justify-between gap-4 py-3">
											<dt className="text-sm text-slate-500">Interest rate</dt>
											<dd className="text-lg font-semibold tabular-nums text-slate-900">
												{settings.interestRate}%
											</dd>
										</div>
										<div className="flex items-center justify-between gap-4 py-3">
											<dt className="text-sm text-slate-500">
												Processing fee rate
											</dt>
											<dd className="text-lg font-semibold tabular-nums text-slate-900">
												{settings.processingFeeRate}%
											</dd>
										</div>
										<div className="flex items-center gap-2 py-3 text-xs text-slate-400">
											<IconClock size={14} aria-hidden="true" />
											Last updated {formatDate(settings.updatedAt)}
										</div>
									</dl>
								) : (
									<p className="text-sm text-slate-500">No settings found.</p>
								)}
							</InfoCard>

							{/* Update form */}
							<InfoCard
								title="Update loan rates"
								description="Change the interest and processing fee rates for new loans"
								icon={<IconEdit size={18} />}>
								<form onSubmit={saveSettings} className="space-y-4">
									<div>
										<label
											htmlFor="interestRate"
											className="mb-1.5 block text-sm font-medium text-slate-700">
											Interest rate (%)
										</label>
										<input
											id="interestRate"
											type="number"
											step="0.1"
											min="0.1"
											max="50"
											required
											value={formData.interestRate}
											onChange={(e) =>
												setFormData({
													...formData,
													interestRate: e.target.value,
												})
											}
											placeholder="Enter interest rate"
											className={inputClass}
										/>
										<p className="mt-1 text-xs text-slate-400">
											Annual interest rate applied to loans
										</p>
									</div>

									<div>
										<label
											htmlFor="processingFeeRate"
											className="mb-1.5 block text-sm font-medium text-slate-700">
											Processing fee rate (%)
										</label>
										<input
											id="processingFeeRate"
											type="number"
											step="0.1"
											min="0"
											max="10"
											value={formData.processingFeeRate}
											onChange={(e) =>
												setFormData({
													...formData,
													processingFeeRate: e.target.value,
												})
											}
											placeholder="Enter processing fee rate"
											className={inputClass}
										/>
										<p className="mt-1 text-xs text-slate-400">
											One-time processing fee applied to loan amount
										</p>
									</div>

									<button
										type="submit"
										disabled={saving}
										className={`${primaryButton} w-full`}>
										{saving ? (
											<>
												<IconLoader2 size={16} className="animate-spin" />
												Updating settings…
											</>
										) : (
											<>
												<IconSettings size={16} />
												Update loan rates
											</>
										)}
									</button>
								</form>
							</InfoCard>
						</div>

						{/* Impact */}
						<InfoCard
							title="Rate change impact"
							description="How these rates affect loan calculations">
							<div className="overflow-hidden rounded-xl border border-slate-200">
								<table className="w-full text-sm">
									<thead className="bg-slate-50 text-xs text-slate-500">
										<tr>
											{[
												"Loan amount",
												"Duration",
												`Interest (${formData.interestRate || "0"}%)`,
												`Processing fee (${formData.processingFeeRate || "0"}%)`,
												"Total repayment",
												"Monthly payment",
											].map((h) => (
												<th
													key={h}
													scope="col"
													className="whitespace-nowrap px-4 py-3 text-left font-medium">
													{h}
												</th>
											))}
										</tr>
									</thead>
									<tbody className="divide-y divide-slate-100">
										{previewRows.map((row) => (
											<tr key={row.amount} className="hover:bg-slate-50">
												<td className="px-4 py-3 tabular-nums text-slate-700">
													{formatCurrency(row.amount)}
												</td>
												<td className="px-4 py-3 text-slate-500">12 months</td>
												<td className="px-4 py-3 tabular-nums text-slate-700">
													{formatCurrency(row.interest)}
												</td>
												<td className="px-4 py-3 tabular-nums text-slate-700">
													{formatCurrency(row.fee)}
												</td>
												<td className="px-4 py-3 font-semibold tabular-nums text-slate-900">
													{formatCurrency(row.total)}
												</td>
												<td className="px-4 py-3 tabular-nums text-slate-700">
													{formatCurrency(row.monthly)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</InfoCard>

						{/* History */}
						<InfoCard
							title="Settings change history"
							description="Track changes to loan rates over time"
							icon={<IconHistory size={18} />}>
							<div className="mb-3">
								<button
									type="button"
									onClick={fetchHistory}
									disabled={loadingHistory}
									className={secondaryButton}>
									<IconHistory
										size={16}
										aria-hidden="true"
										className={loadingHistory ? "animate-spin" : ""}
									/>
									{loadingHistory ? "Loading history…" : "Load history"}
								</button>
							</div>

							{history.length === 0 ? (
								<div className="rounded-xl border border-slate-200 p-8 text-center">
									<p className="text-sm font-medium text-slate-900">
										No history yet
									</p>
									<p className="mt-1 text-sm text-slate-500">
										Past rate changes will appear here.
									</p>
								</div>
							) : (
								<div className="overflow-hidden rounded-xl border border-slate-200">
									<table className="w-full text-sm">
										<thead className="bg-slate-50 text-xs text-slate-500">
											<tr>
												{[
													"Date changed",
													"Interest rate",
													"Processing fee",
													"Changed by",
												].map((h) => (
													<th
														key={h}
														scope="col"
														className="whitespace-nowrap px-4 py-3 text-left font-medium">
														{h}
													</th>
												))}
											</tr>
										</thead>
										<tbody className="divide-y divide-slate-100">
											{history.map((record) => (
												<tr key={record._id} className="hover:bg-slate-50">
													<td className="whitespace-nowrap px-4 py-3 text-slate-600">
														{formatDate(record.updatedAt)}
													</td>
													<td className="px-4 py-3 tabular-nums text-slate-700">
														<span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
															{record.previousSettings?.interestRate ?? "—"}%
														</span>
													</td>
													<td className="px-4 py-3 tabular-nums text-slate-700">
														<span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
															{record.previousSettings?.processingFeeRate ??
																"—"}
															%
														</span>
													</td>
													<td className="px-4 py-3 text-xs text-slate-500">
														{record.updatedBy || "Admin"}
													</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							)}
						</InfoCard>
					</>
				)}

				{tab === "account" && (
					<>
						{profileLoading && !profile ? (
							<div className="flex h-48 items-center justify-center">
								<IconLoader2 className="animate-spin text-[#126aa1]" />
								<span className="sr-only">Loading profile</span>
							</div>
						) : (
							<div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
								{/* Profile details */}
								<InfoCard
									title="Profile details"
									description="Your account information"
									icon={<IconUser size={18} />}>
									<form onSubmit={saveProfile} className="space-y-4">
										<div className="grid gap-4 sm:grid-cols-2">
											<div>
												<label
													htmlFor="firstName"
													className="mb-1.5 block text-sm font-medium text-slate-700">
													First name
												</label>
												<input
													id="firstName"
													type="text"
													value={profileForm.firstName}
													onChange={(e) =>
														setProfileForm({
															...profileForm,
															firstName: e.target.value,
														})
													}
													className={inputClass}
												/>
											</div>
											<div>
												<label
													htmlFor="lastName"
													className="mb-1.5 block text-sm font-medium text-slate-700">
													Last name
												</label>
												<input
													id="lastName"
													type="text"
													value={profileForm.lastName}
													onChange={(e) =>
														setProfileForm({
															...profileForm,
															lastName: e.target.value,
														})
													}
													className={inputClass}
												/>
											</div>
										</div>

										<div>
											<label
												htmlFor="profileEmail"
												className="mb-1.5 block text-sm font-medium text-slate-700">
												Email address
											</label>
											<input
												id="profileEmail"
												type="email"
												value={profile?.email || ""}
												readOnly
												disabled
												className={`${inputClass} cursor-not-allowed bg-slate-50 text-slate-500`}
											/>
											<p className="mt-1 text-xs text-slate-400">
												Email can&apos;t be changed here. Contact a super admin.
											</p>
										</div>

										<div>
											<label
												htmlFor="profilePhone"
												className="mb-1.5 block text-sm font-medium text-slate-700">
												Phone number
											</label>
											<input
												id="profilePhone"
												type="tel"
												value={profileForm.phone}
												onChange={(e) =>
													setProfileForm({
														...profileForm,
														phone: e.target.value,
													})
												}
												className={inputClass}
											/>
										</div>

										<dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
											<div>
												<dt className="text-xs text-slate-500">Role</dt>
												<dd className="font-medium capitalize text-slate-900">
													{roleLabel}
												</dd>
											</div>
											<div>
												<dt className="text-xs text-slate-500">Staff code</dt>
												<dd className="font-medium text-slate-900">
													{profile?.staff_code || "—"}
												</dd>
											</div>
											<div>
												<dt className="text-xs text-slate-500">Joined</dt>
												<dd className="font-medium text-slate-900">
													{formatDate(profile?.createdAt)}
												</dd>
											</div>
										</dl>

										<button
											type="submit"
											disabled={profileSaving}
											className={`${primaryButton} w-full`}>
											{profileSaving ? (
												<>
													<IconLoader2 size={16} className="animate-spin" />
													Saving…
												</>
											) : (
												"Save profile"
											)}
										</button>
									</form>
								</InfoCard>

								{/* Change password */}
								<InfoCard
									title="Change password"
									description="Update the password used to sign in"
									icon={<IconKey size={18} />}>
									<form onSubmit={changePassword} className="space-y-4">
										<div>
											<label
												htmlFor="currentPassword"
												className="mb-1.5 block text-sm font-medium text-slate-700">
												Current password
											</label>
											<input
												id="currentPassword"
												type="password"
												autoComplete="current-password"
												value={passwordForm.currentPassword}
												onChange={(e) =>
													setPasswordForm({
														...passwordForm,
														currentPassword: e.target.value,
													})
												}
												className={inputClass}
											/>
										</div>
										<div>
											<label
												htmlFor="newPassword"
												className="mb-1.5 block text-sm font-medium text-slate-700">
												New password
											</label>
											<input
												id="newPassword"
												type="password"
												autoComplete="new-password"
												value={passwordForm.newPassword}
												onChange={(e) =>
													setPasswordForm({
														...passwordForm,
														newPassword: e.target.value,
													})
												}
												className={inputClass}
											/>
											<p className="mt-1 text-xs text-slate-400">
												At least 8 characters
											</p>
										</div>
										<div>
											<label
												htmlFor="confirmPassword"
												className="mb-1.5 block text-sm font-medium text-slate-700">
												Confirm new password
											</label>
											<input
												id="confirmPassword"
												type="password"
												autoComplete="new-password"
												value={passwordForm.confirmPassword}
												onChange={(e) =>
													setPasswordForm({
														...passwordForm,
														confirmPassword: e.target.value,
													})
												}
												className={inputClass}
											/>
										</div>

										<button
											type="submit"
											disabled={passwordSaving}
											className={`${primaryButton} w-full`}>
											{passwordSaving ? (
												<>
													<IconLoader2 size={16} className="animate-spin" />
													Changing password…
												</>
											) : (
												"Change password"
											)}
										</button>
									</form>
								</InfoCard>
							</div>
						)}
					</>
				)}
			</div>
		</>
	);
}
