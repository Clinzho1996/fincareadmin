"use client";

import {
	IconChevronDown,
	IconLoader2,
	IconLogout2,
	IconUser,
} from "@tabler/icons-react";
import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";

const ACCOUNT_ROUTE = "/system-settings";
const LOGIN_ROUTE = "/admin/login";

const menuItemClass =
	"flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#126aa1]";

function HeaderBox({ title }: { title: string }) {
	const { data: session } = useSession();
	const router = useRouter();
	const [isOpen, setIsOpen] = useState(false);
	const [isSigningOut, setIsSigningOut] = useState(false);
	const menuRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);

	// session.user.role comes from your NextAuth callbacks
	const user = session?.user as
		| { email?: string | null; role?: string }
		| undefined;
	const email = user?.email ?? "";
	const roleLabel = user?.role === "super_admin" ? "Super admin" : "Admin";
	const initial = email.charAt(0).toUpperCase() || "A";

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
				<div
					ref={menuRef}
					className="relative shrink-0"
					onBlur={(event) => {
						// Close when keyboard focus leaves the menu
						const next = event.relatedTarget as Node | null;
						if (next && !event.currentTarget.contains(next)) setIsOpen(false);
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
			)}
		</header>
	);
}

export default HeaderBox;
