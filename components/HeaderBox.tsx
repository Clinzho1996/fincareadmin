"use client";

import Modal from "@/components/Modal";
import {
	IconBell,
	IconCheck,
	IconChevronDown,
	IconLoader2,
	IconLogout2,
	IconSend,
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
	title: string;
	message: string;
	read: boolean;
	senderEmail?: string;
	createdAt?: string;
}

function HeaderBox({ title }: { title: string }) {
	const { data: session } = useSession();
	const router = useRouter();
	const [isOpen, setIsOpen] = useState(false);
	const [isSigningOut, setIsSigningOut] = useState(false);
	const menuRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);

	// Notifications
	const [notifications, setNotifications] = useState<NotificationItem[]>([]);
	const [unreadCount, setUnreadCount] = useState(0);
	const [isNotifModalOpen, setNotifModalOpen] = useState(false);
	const [isSending, setIsSending] = useState(false);
	const [notifTitle, setNotifTitle] = useState("");
	const [notifMessage, setNotifMessage] = useState("");

	// session.user.role comes from your NextAuth callbacks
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
					: "Admin";
	const initial = email.charAt(0).toUpperCase() || "A";
	const canSendNotifications =
		user?.role === "super_admin" || user?.role === "admin";

	// Close the menu on an outside click or the Escape key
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
		// Poll every 60s so the badge stays fresh
		const timer = setInterval(fetchNotifications, 60000);
		return () => clearInterval(timer);
	}, [email, fetchNotifications]);

	const openNotifModal = () => {
		setNotifModalOpen(true);
		fetchNotifications();
	};

	const closeNotifModal = () => {
		if (!isSending) setNotifModalOpen(false);
	};

	const handleSendNotification = async () => {
		if (!notifTitle.trim() || !notifMessage.trim()) {
			toast.error("Enter a title and message.");
			return;
		}
		setIsSending(true);
		try {
			const res = await fetch("/api/admin/notifications", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					title: notifTitle.trim(),
					message: notifMessage.trim(),
				}),
			});
			const body = await res.json().catch(() => null);
			if (!res.ok || body?.status !== "success") {
				throw new Error(body?.error || "Failed to send notification");
			}
			toast.success(body.message || "Notification sent.");
			setNotifTitle("");
			setNotifMessage("");
			setNotifModalOpen(false);
			fetchNotifications();
		} catch (err) {
			toast.error((err as Error).message || "Failed to send notification");
		} finally {
			setIsSending(false);
		}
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
		<>
			<header className="flex h-[76px] items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 font-inter sm:px-6">
				<h1 className="min-w-0 truncate text-xl font-semibold capitalize tracking-tight text-slate-900">
					{title}
				</h1>

				{user && (
					<div className="flex shrink-0 items-center gap-2">
						{/* Bell */}
						<button
							type="button"
							onClick={openNotifModal}
							aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
							className="relative flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1]">
							<IconBell size={20} />
							{unreadCount > 0 && (
								<span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
									{unreadCount > 99 ? "99+" : unreadCount}
								</span>
							)}
						</button>

						{/* Account menu */}
						<div
							ref={menuRef}
							className="relative"
							onBlur={(event) => {
								const next = event.relatedTarget as Node | null;
								if (next && !event.currentTarget.contains(next))
									setIsOpen(false);
							}}>
							<button
								ref={triggerRef}
								type="button"
								onClick={() => setIsOpen((prev) => !prev)}
								aria-expanded={isOpen}
								aria-controls="account-menu"
								aria-label="Account menu"
								className="flex h-12 items-center gap-2.5 rounded-full border border-slate-200 bg-white p-1.5 transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] sm:pr-3">
								<span
									aria-hidden="true"
									className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-1 text-sm font-semibold text-white">
									{initial}
								</span>
								<span className="hidden text-sm font-medium text-slate-800 sm:block">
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

			{/* Notification modal */}
			{isNotifModalOpen && (
				<Modal
					isOpen={isNotifModalOpen}
					onClose={closeNotifModal}
					title="Notifications">
					<div className="max-h-[75vh] w-full overflow-y-auto pt-2 font-inter md:w-[560px]">
						{canSendNotifications && (
							<div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
								<p className="text-sm font-semibold text-slate-900">
									Send a notification
								</p>
								<p className="mt-0.5 text-xs text-slate-500">
									Goes to every active admin user.
								</p>
								<input
									type="text"
									placeholder="Title"
									value={notifTitle}
									onChange={(e) => setNotifTitle(e.target.value)}
									className="mt-2 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#126aa1] focus:ring-2 focus:ring-[#126aa1]/20"
								/>
								<textarea
									rows={3}
									placeholder="Message"
									value={notifMessage}
									onChange={(e) => setNotifMessage(e.target.value)}
									className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none focus:border-[#126aa1] focus:ring-2 focus:ring-[#126aa1]/20"
								/>
								<div className="mt-3 flex justify-end">
									<button
										type="button"
										onClick={handleSendNotification}
										disabled={isSending}
										className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#126aa1] px-4 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60">
										{isSending ? (
											<IconLoader2 size={16} className="animate-spin" />
										) : (
											<IconSend size={16} />
										)}
										{isSending ? "Sending..." : "Send"}
									</button>
								</div>
							</div>
						)}

						<div className="flex items-center justify-between">
							<p className="text-sm font-semibold text-slate-900">
								Recent notifications
							</p>
							{unreadCount > 0 && (
								<button
									type="button"
									onClick={markAllAsRead}
									className="inline-flex items-center gap-1.5 text-xs font-medium text-[#126aa1] hover:underline">
									<IconCheck size={14} />
									Mark all as read
								</button>
							)}
						</div>

						<div className="mt-2 space-y-2">
							{notifications.length === 0 ? (
								<p className="py-8 text-center text-sm text-slate-500">
									No notifications yet.
								</p>
							) : (
								notifications.map((n) => (
									<div
										key={n._id}
										className={`rounded-xl border p-3 ${
											n.read
												? "border-slate-200 bg-white"
												: "border-sky-200 bg-sky-50"
										}`}>
										<div className="flex items-start justify-between gap-2">
											<div className="min-w-0">
												<p className="text-sm font-semibold text-slate-900">
													{n.title}
												</p>
												<p className="mt-0.5 break-words text-sm text-slate-600">
													{n.message}
												</p>
												<p className="mt-1 text-xs text-slate-400">
													{n.senderEmail || "system"}
													{n.createdAt
														? ` · ${new Date(n.createdAt).toLocaleString()}`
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
									</div>
								))
							)}
						</div>
					</div>
				</Modal>
			)}
		</>
	);
}

export default HeaderBox;
