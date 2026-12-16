// app/admin/login/page.js
"use client";

import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { signIn, useSession } from "next-auth/react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

// Every role that can access the admin area
const ADMIN_ROLES = [
	"super_admin",
	"director",
	"general_manager",
	"admin",
	"customer_service",
];

// Only allow redirects to paths on this site (prevents open redirects).
function getSafeCallbackUrl(url) {
	if (!url || !url.startsWith("/") || /^\/[\/\\]|[\t\r\n]/.test(url)) {
		return "/";
	}
	return url;
}

function getErrorMessage(error) {
	if (error === "CredentialsSignin") {
		return "Incorrect email or password. Check your details and try again.";
	}
	return error;
}

// Fine-line rosette, inspired by the security patterns printed on banknotes.
function Guilloche() {
	return (
		<svg
			aria-hidden="true"
			viewBox="-200 -200 400 400"
			className="pointer-events-none absolute -bottom-[22%] -right-[28%] w-[110%] text-white opacity-[0.13]">
			{Array.from({ length: 36 }, (_, i) => (
				<ellipse
					key={i}
					rx="190"
					ry="72"
					fill="none"
					stroke="currentColor"
					strokeWidth="0.5"
					transform={`rotate(${i * 5})`}
				/>
			))}
		</svg>
	);
}

function Brand({ className = "" }) {
	return (
		<div className={`flex items-center gap-3 ${className}`}>
			<Image
				src="/images/icon.png"
				alt=""
				width={40}
				height={40}
				className="h-10 w-10 rounded-xl object-cover"
				priority
			/>
			<span className="text-lg font-semibold tracking-tight">
				Fincare Admin
			</span>
		</div>
	);
}

const inputClass =
	"h-12 w-full rounded-xl border border-slate-300 bg-white pl-11 text-base text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-[#126aa1] focus:ring-4 focus:ring-[#126aa1]/15 disabled:cursor-not-allowed disabled:bg-slate-50 sm:text-sm";

const iconClass =
	"pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400";

function AdminLoginForm() {
	const { data: session, status } = useSession();
	const router = useRouter();
	const searchParams = useSearchParams();
	const callbackUrl = getSafeCallbackUrl(searchParams.get("callbackUrl"));

	const [form, setForm] = useState({ email: "", password: "" });
	const [showPassword, setShowPassword] = useState(false);
	const [capsLock, setCapsLock] = useState(false);
	const [error, setError] = useState("");
	const [isLoading, setIsLoading] = useState(false);

	const role = session?.user?.role;
	const isAdmin = status === "authenticated" && ADMIN_ROLES.includes(role);
	const isBusy = isLoading || isAdmin;

	useEffect(() => {
		if (isAdmin) router.push(callbackUrl);
	}, [isAdmin, callbackUrl, router]);

	if (status === "loading") return <PageLoader />;

	const handleChange = (event) => {
		const { name, value } = event.target;
		setForm((prev) => ({ ...prev, [name]: value }));
		setError("");
	};

	const checkCapsLock = (event) => {
		setCapsLock(Boolean(event.getModifierState?.("CapsLock")));
	};

	const handleSubmit = async (event) => {
		event.preventDefault();

		const email = form.email.trim();
		if (!email || !form.password) {
			setError("Enter your email address and password.");
			return;
		}

		setError("");
		setIsLoading(true);

		try {
			const result = await signIn("admin-credentials", {
				redirect: false,
				email,
				password: form.password,
				callbackUrl,
			});

			if (result?.error) {
				setError(getErrorMessage(result.error));
			} else if (!result?.ok) {
				setError("Sign-in failed. Try again.");
			}
		} catch (err) {
			console.error("Login error:", err);
			setError("We couldn't sign you in. Check your connection and try again.");
		} finally {
			setIsLoading(false);
		}
	};

	return (
		<main className="grid min-h-screen w-full bg-white font-inter lg:grid-cols-[1.05fr_1fr]">
			{/* Brand panel (desktop) */}
			<aside className="relative hidden flex-col justify-between overflow-hidden bg-primary-1 p-12 text-white lg:flex xl:p-16">
				<Guilloche />
				<Brand className="relative" />
				<div className="relative max-w-md pb-[30%]">
					<h2 className="text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
						The control centre for Fincare.
					</h2>
					<p className="mt-5 text-base leading-relaxed text-white/75">
						Sign in to access the admin dashboard.
					</p>
				</div>
				<p className="relative text-sm text-white/70">
					For authorised administrators only.
				</p>
			</aside>

			{/* Form panel */}
			<section className="flex flex-col bg-white">
				<div className="bg-primary-1 px-6 py-5 text-white lg:hidden">
					<Brand />
				</div>

				<div className="flex flex-1 items-start justify-center px-6 py-10 sm:items-center">
					<div className="w-full max-w-[400px]">
						<h1 className="text-3xl font-semibold tracking-tight text-slate-900">
							Welcome back
						</h1>
						<p className="mt-2 text-sm text-slate-600">
							Enter your admin email and password to continue.
						</p>

						<form className="mt-8 space-y-5" onSubmit={handleSubmit} noValidate>
							{error && (
								<div
									id="login-error"
									role="alert"
									className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
									<AlertCircle size={18} className="mt-0.5 shrink-0" />
									<p>{error}</p>
								</div>
							)}

							<div>
								<label
									htmlFor="email"
									className="mb-1.5 block text-sm font-medium text-slate-700">
									Email address
								</label>
								<div className="relative">
									<Mail size={18} className={iconClass} />
									<input
										id="email"
										name="email"
										type="email"
										autoComplete="username"
										autoCapitalize="none"
										spellCheck={false}
										autoFocus
										placeholder="name@company.com"
										value={form.email}
										onChange={handleChange}
										disabled={isBusy}
										aria-describedby={error ? "login-error" : undefined}
										className={`${inputClass} pr-4`}
										required
									/>
								</div>
							</div>

							<div>
								<label
									htmlFor="password"
									className="mb-1.5 block text-sm font-medium text-slate-700">
									Password
								</label>
								<div className="relative">
									<Lock size={18} className={iconClass} />
									<input
										id="password"
										name="password"
										type={showPassword ? "text" : "password"}
										autoComplete="current-password"
										placeholder="Enter your password"
										value={form.password}
										onChange={handleChange}
										onKeyDown={checkCapsLock}
										onKeyUp={checkCapsLock}
										onBlur={() => setCapsLock(false)}
										disabled={isBusy}
										aria-describedby={error ? "login-error" : undefined}
										className={`${inputClass} pr-12`}
										required
									/>
									<button
										type="button"
										onClick={() => setShowPassword((prev) => !prev)}
										aria-label={
											showPassword ? "Hide password" : "Show password"
										}
										aria-pressed={showPassword}
										className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#126aa1]">
										{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
									</button>
								</div>
								<p aria-live="polite" className="mt-1.5 text-sm text-amber-700">
									{capsLock ? "Caps Lock is on." : ""}
								</p>
							</div>

							<button
								type="submit"
								disabled={isBusy}
								className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-1 text-sm font-semibold text-white transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#126aa1] disabled:cursor-not-allowed disabled:opacity-70">
								{isBusy && (
									<Loader2
										size={18}
										className="animate-spin motion-reduce:animate-none"
									/>
								)}
								{isAdmin
									? "Opening dashboard..."
									: isLoading
										? "Signing in..."
										: "Sign in"}
							</button>
						</form>

						<p className="mt-8 border-t border-slate-200 pt-5 text-center text-sm text-slate-500">
							Trouble signing in? Contact your system administrator.
						</p>
					</div>
				</div>
			</section>
		</main>
	);
}

function PageLoader() {
	return (
		<div
			role="status"
			className="flex min-h-screen w-full items-center justify-center bg-white">
			<Loader2 className="animate-spin text-[#126aa1] motion-reduce:animate-none" />
			<span className="sr-only">Loading</span>
		</div>
	);
}

// useSearchParams needs a Suspense boundary in the Next.js App Router.
export default function AdminLogin() {
	return (
		<Suspense fallback={<PageLoader />}>
			<AdminLoginForm />
		</Suspense>
	);
}
