"use client";

import {
	IconBell,
	IconCheck,
	IconChevronDown,
	IconExternalLink,
	IconLoader2,
	IconLogout2,
	IconUser,
} from "@tabler/icons-react";
import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";

const ACCOUNT_ROUTE = "/system-settings";
const LOGIN_ROUTE = "/admin/login";

const menuItemClass =
	"flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#126aa1]";

interface NotificationItem {
	_id: string;
	type?: string;
	title: string;
	message: string;
	read: boolean;
	customerName?: string;
	customerEmail?: string;
	customerId?: string;
	referenceId?: string;
	link?: string | null;
	createdAt?: string;
}

const TYPE_META: Record<string, { label: string; className: string }> = {
	signup: { label: "Signup", className: "bg-sky-100 text-sky-800" },
	loan_request: {
		label: "Loan request",
		className: "bg-amber-100 text-amber-800",
	},
	investment_request: {
		label: "Investment",
		className: "bg-emerald-100 text-emerald-800",
	},
	savings_goal: {
		label: "Savings",
		className: "bg-violet-100 text-violet-800",
	},
	withdrawal_request: {
		label: "Withdrawal",
		className: "bg-orange-100 text-orange-800",
	},
	kyc_submitted: { label: "KYC", className: "bg-cyan-100 text-cyan-800" },
	general: { label: "Notice", className: "bg-slate-100 text-slate-700" },
};

function getTypeMeta(type?: string) {
	return TYPE_META[type || "general"] || TYPE_META.general;
}

function HeaderBox({ title }: { title: string }) {
	const { data: session } = useSession();
	const router = useRouter();

	const [isOpen, setIsOpen] = useState(false);
	const [isSigningOut, setIsSigningOut] = useState(false);
	const menuRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);

	// Notifications (inbox popover)
	const [isNotifOpen, setNotifOpen] = useState(false);
	const [notifications, setNotifications] = useState<NotificationItem[]>([]);
	const [unreadCount, setUnreadCount] = useState(0);
	const notifRef = useRef<HTMLDivElement>(null);
	const bellRef = useRef<HTMLButtonElement>(null);

	const user = session?.user as
		| { email?: string | null; role?: string }
		| undefined;
	const email = user?.email ?? "";
	const roleLabel =
		user?.role === "super_admin"
			? "Super admin"
			: user?.role === "director"
				? "Director"
				: user?.role === "general_manager"
					? "General manager"
					: user?.role === "admin"
						? "Admin"
						: user?.role
							? user.role.replace(/_/g, " ")
							: "Admin";
	const initial = email.charAt(0).toUpperCase() || "A";

	// Close account menu on outside click / Escape
	useEffect(() => {
		if (!isOpen) return;
		const handlePointerDown = (event: PointerEvent) => {
			if (!menuRef.current?.contains(event.target as Node)) setIsOpen(false);
		};
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setIsOpen(false);
				triggerRef.current?.focus();
			}
		};
		document.addEventListener("pointerdown", handlePointerDown);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("pointerdown", handlePointerDown);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [isOpen]);

	// Close notification popover on outside click / Escape
	useEffect(() => {
		if (!isNotifOpen) return;
		const handlePointerDown = (event: PointerEvent) => {
			if (!notifRef.current?.contains(event.target as Node))
				setNotifOpen(false);
		};
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setNotifOpen(false);
				bellRef.current?.focus();
			}
		};
		document.addEventListener("pointerdown", handlePointerDown);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("pointerdown", handlePointerDown);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [isNotifOpen]);

	/* ---------- Notifications ---------- */

	const fetchNotifications = useCallback(async () => {
		try {
			const res = await fetch("/api/admin/notifications", {
				cache: "no-store",
			});
			if (!res.ok) return;
			const body = await res.json();
			if (body?.status === "success") {
				setNotifications(body.notifications || []);
				setUnreadCount(body.unreadCount || 0);
			}
		} catch (err) {
			console.error("Error fetching notifications:", err);
		}
	}, []);

	useEffect(() => {
		if (!email) return;
		fetchNotifications();
		const timer = setInterval(fetchNotifications, 30000);
		return () => clearInterval(timer);
	}, [email, fetchNotifications]);

	const openNotif = () => {
		setNotifOpen((prev) => !prev);
		setIsOpen(false);
		if (!isNotifOpen) fetchNotifications();
	};

	const markAsRead = async (id: string) => {
		try {
			const res = await fetch("/api/admin/notifications", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ notificationId: id }),
			});
			if (!res.ok) return;
			setNotifications((prev) =>
				prev.map((n) => (n._id === id ? { ...n, read: true } : n)),
			);
			setUnreadCount((c) => Math.max(0, c - 1));
		} catch (err) {
			console.error("Error marking notification read:", err);
		}
	};

	const markAllAsRead = async () => {
		try {
			const res = await fetch("/api/admin/notifications", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ markAll: true }),
			});
			if (!res.ok) return;
			setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
			setUnreadCount(0);
		} catch (err) {
			console.error("Error marking all read:", err);
		}
	};

	const handleLogout = async () => {
		setIsSigningOut(true);
		try {
			await signOut({ redirect: false });
			toast.success("Signed out.");
			router.replace(LOGIN_ROUTE);
		} catch (error) {
			toast.error("Couldn't sign out. Try again.");
			console.error("Sign-out error:", error);
			setIsSigningOut(false);
		}
	};

	return (
		<header className="flex h-[76px] items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 font-inter sm:px-6">
			<h1 className="min-w-0 truncate text-xl font-semibold capitalize tracking-tight text-slate-900">
				{title}
			</h1>

			{user && (
				<div className="flex shrink-0 items-center gap-2">
					{/* Notification bell + popover */}
					<div ref={notifRef} className="relative">
						<button
							ref={bellRef}
							type="button"
							onClick={openNotif}
							aria-expanded={isNotifOpen}
							aria-controls="notif-popover"
							aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
							className="relative flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1]">
							<IconBell size={20} />
							{unreadCount > 0 && (
								<span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
									{unreadCount > 99 ? "99+" : unreadCount}
								</span>
							)}
						</button>

						{isNotifOpen && (
							<div
								id="notif-popover"
								className="absolute right-0 top-full z-50 mt-2 flex w-[380px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-900/10">
								<div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
									<p className="text-sm font-semibold text-slate-900">
										Notifications
									</p>
									{unreadCount > 0 && (
										<button
											type="button"
											onClick={markAllAsRead}
											className="inline-flex items-center gap-1 text-xs font-medium text-[#126aa1] hover:underline">
											<IconCheck size={13} />
											Mark all as read
										</button>
									)}
								</div>

								<div className="max-h-[420px] overflow-y-auto">
									{notifications.length === 0 ? (
										<p className="px-4 py-10 text-center text-sm text-slate-500">
											No notifications yet. New signups, loan applications and
											other customer requests will appear here.
										</p>
									) : (
										<ul className="divide-y divide-slate-100">
											{notifications.map((n) => {
												const meta = getTypeMeta(n.type);
												const targetHref =
													n.link ||
													(n.type === "loan_request" && n.referenceId
														? `/admin/loans/${n.referenceId}`
														: n.customerId
															? `/customers/${n.customerId}`
															: null);

												return (
													<li
														key={n._id}
														className={`px-4 py-3 ${
															n.read ? "bg-white" : "bg-sky-50"
														}`}>
														<div className="flex items-start justify-between gap-2">
															<div className="min-w-0 flex-1">
																<div className="flex flex-wrap items-center gap-1.5">
																	<span
																		className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.className}`}>
																		{meta.label}
																	</span>
																	<p className="text-sm font-semibold text-slate-900">
																		{n.title}
																	</p>
																</div>
																<p className="mt-1 break-words text-sm text-slate-600">
																	{n.message}
																</p>
																<p className="mt-1 text-xs text-slate-400">
																	{n.createdAt
																		? new Date(n.createdAt).toLocaleString()
																		: ""}
																</p>
															</div>
															{!n.read && (
																<button
																	type="button"
																	onClick={() => markAsRead(n._id)}
																	aria-label="Mark as read"
																	className="shrink-0 rounded-md p-1.5 text-[#126aa1] hover:bg-white">
																	<IconCheck size={16} />
																</button>
															)}
														</div>

														{targetHref && (
															<div className="mt-2 flex justify-end">
																<Link
																	href={targetHref}
																	onClick={() => {
																		if (!n.read) markAsRead(n._id);
																		setNotifOpen(false);
																	}}
																	className="inline-flex items-center gap-1 text-xs font-semibold text-[#126aa1] hover:underline">
																	View
																	<IconExternalLink size={12} />
																</Link>
															</div>
														)}
													</li>
												);
											})}
										</ul>
									)}
								</div>
							</div>
						)}
					</div>

					{/* Account menu */}
					<div
						ref={menuRef}
						className="relative"
						onBlur={(event) => {
							const next = event.relatedTarget as Node | null;
							if (next && !event.currentTarget.contains(next)) setIsOpen(false);
						}}>
						<button
							ref={triggerRef}
							type="button"
							onClick={() => {
								setIsOpen((prev) => !prev);
								setNotifOpen(false);
							}}
							aria-expanded={isOpen}
							aria-controls="account-menu"
							aria-label="Account menu"
							className="flex h-12 items-center gap-2.5 rounded-full border border-slate-200 bg-white p-1.5 transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] sm:pr-3">
							<span
								aria-hidden="true"
								className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-1 text-sm font-semibold text-white">
								{initial}
							</span>
							<span className="hidden text-sm font-medium capitalize text-slate-800 sm:block">
								{roleLabel}
							</span>
							<IconChevronDown
								size={16}
								aria-hidden="true"
								className={`hidden text-slate-500 transition-transform sm:block ${
									isOpen ? "rotate-180" : ""
								}`}
							/>
						</button>

						{isOpen && (
							<div
								id="account-menu"
								className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/10">
								<div className="mb-1.5 border-b border-slate-100 px-3 pb-3 pt-2">
									<p className="text-xs text-slate-500">Signed in as</p>
									<p
										title={email}
										className="mt-0.5 truncate text-sm font-medium text-slate-900">
										{email}
									</p>
								</div>
								<Link
									href={ACCOUNT_ROUTE}
									onClick={() => setIsOpen(false)}
									className={`${menuItemClass} text-slate-700 hover:bg-slate-100`}>
									<IconUser size={18} className="text-slate-500" />
									My account
								</Link>
								<button
									type="button"
									onClick={handleLogout}
									disabled={isSigningOut}
									className={`${menuItemClass} text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60`}>
									{isSigningOut ? (
										<IconLoader2
											size={18}
											className="animate-spin motion-reduce:animate-none"
										/>
									) : (
										<IconLogout2 size={18} />
									)}
									{isSigningOut ? "Signing out..." : "Log out"}
								</button>
							</div>
						)}
					</div>
				</div>
			)}
		</header>
	);
}

export default HeaderBox;
