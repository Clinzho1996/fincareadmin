"use client";

import { sidebarLinks } from "@/constants";
import { cn } from "@/lib/utils";
import {
	IconChevronLeft,
	IconLoader2,
	IconLogout,
	IconSettings,
} from "@tabler/icons-react";
import { signOut, useSession } from "next-auth/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "react-toastify";

const SETTINGS_ROUTE = "/system-settings";
const LOGIN_ROUTE = "/admin/login";

const itemClass =
	"group relative flex h-11 w-full items-center justify-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";
const idleClass = "text-white/70 hover:bg-white/[0.07] hover:text-white";
const activeClass = "bg-white/[0.13] text-white";

const Sidebar = () => {
	const [isCollapsed, setIsCollapsed] = useState(false);
	const [isSigningOut, setIsSigningOut] = useState(false);
	const pathname = usePathname();
	const router = useRouter();
	const { data: session } = useSession();

	const isRouteActive = (route: string) =>
		pathname === route || pathname.startsWith(`${route}/`);

	// Below lg the sidebar is always an icon rail. From lg up, the toggle controls it.
	const labelClass = cn("hidden truncate", !isCollapsed && "lg:block");
	const alignClass = !isCollapsed && "lg:justify-start";

	const email = session?.user?.email;
	const roleLabel =
		(session?.user as { role?: string } | undefined)?.role === "super_admin"
			? "Super admin"
			: "Admin";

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

	const renderLink = ({
		route,
		label,
		icon,
	}: {
		route: string;
		label: string;
		icon: React.ReactNode;
	}) => {
		const isActive = isRouteActive(route);

		return (
			<Link
				key={route}
				href={route}
				title={label}
				aria-label={label}
				aria-current={isActive ? "page" : undefined}
				className={cn(
					itemClass,
					alignClass,
					isActive ? activeClass : idleClass,
				)}>
				{isActive && (
					<span
						aria-hidden="true"
						className="absolute -left-3 top-2.5 h-6 w-1 rounded-r-full bg-white"
					/>
				)}
				{icon}
				<span className={labelClass}>{label}</span>
			</Link>
		);
	};

	return (
		<aside
			className={cn(
				"sticky left-0 top-0 z-10 flex h-screen w-[76px] shrink-0 flex-col bg-primary-1 font-inter transition-[width] duration-200 motion-reduce:transition-none max-sm:hidden",
				!isCollapsed && "lg:w-[264px]",
			)}>
			{/* Logo */}
			<div
				className={cn(
					"flex h-[76px] shrink-0 items-center justify-center border-b border-white/10 px-4",
					!isCollapsed && "lg:justify-start",
				)}>
				<Link
					href="/"
					aria-label="Fincare CMS home"
					className="flex min-w-0 items-center gap-3 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
					<Image
						src="/images/icon.png"
						alt=""
						width={40}
						height={40}
						className="h-10 w-10 shrink-0 rounded-xl object-cover"
					/>
					<span
						className={cn(
							labelClass,
							"text-base font-semibold tracking-tight text-white",
						)}>
						Fincare CMS
					</span>
				</Link>
			</div>

			{/* Collapse toggle, sitting on the sidebar edge */}
			<button
				type="button"
				onClick={() => setIsCollapsed((prev) => !prev)}
				aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
				aria-expanded={!isCollapsed}
				className="absolute -right-3.5 top-[62px] hidden h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#126aa1] lg:flex">
				<IconChevronLeft
					size={16}
					className={cn("transition-transform", isCollapsed && "rotate-180")}
				/>
			</button>

			{/* Main links */}
			<nav
				aria-label="Main"
				className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 py-5">
				{sidebarLinks.map((item) =>
					renderLink({
						route: item.route,
						label: item.label,
						icon: (
							<Image
								src={item.imgUrl}
								alt=""
								width={20}
								height={20}
								className="h-5 w-5 shrink-0 object-contain opacity-80 group-hover:opacity-100 group-aria-[current=page]:opacity-100"
							/>
						),
					}),
				)}
			</nav>

			{/* Settings, account and sign out */}
			<div className="shrink-0 space-y-3 border-t border-white/10 p-3">
				{renderLink({
					route: SETTINGS_ROUTE,
					label: "Settings",
					icon: <IconSettings size={20} stroke={1.75} className="shrink-0" />,
				})}

				<div
					className={cn(
						"flex flex-col items-center gap-2 rounded-2xl bg-white/[0.06] py-2",
						!isCollapsed && "lg:flex-row lg:gap-3 lg:p-2.5",
					)}>
					{session?.user && (
						<>
							<div
								aria-hidden="true"
								className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold uppercase text-slate-900">
								{email?.charAt(0) || "A"}
							</div>
							<div
								className={cn(
									"hidden min-w-0 flex-1",
									!isCollapsed && "lg:block",
								)}>
								<p className="truncate text-sm font-medium text-white">
									{roleLabel}
								</p>
								<p className="truncate text-xs text-white/60">{email}</p>
							</div>
						</>
					)}
					<button
						type="button"
						onClick={handleLogout}
						disabled={isSigningOut}
						title="Sign out"
						aria-label="Sign out"
						className={cn(
							"flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50",
							!isCollapsed && "lg:ml-auto",
						)}>
						{isSigningOut ? (
							<IconLoader2
								size={19}
								className="animate-spin motion-reduce:animate-none"
							/>
						) : (
							<IconLogout size={19} stroke={1.75} />
						)}
					</button>
				</div>
			</div>
		</aside>
	);
};

export default Sidebar;
