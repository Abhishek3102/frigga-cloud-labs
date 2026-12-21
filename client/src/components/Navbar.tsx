"use client";

import { UserButton, useUser } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Navbar() {
  const { isSignedIn, isLoaded, user } = useUser();
  const pathname = usePathname();
  const role = user?.publicMetadata?.role;

  return (
    <nav className="fixed top-0 z-50 w-full border-b border-white/[0.08] bg-[#080a10]/80 shadow-[0_8px_32px_rgba(0,0,0,0.18)] backdrop-blur-2xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex-shrink-0 flex items-center">
            <Link href="/" className="flex items-center gap-1 text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-emerald-400 sm:gap-2">
              <img src="/logo.png" alt="" className="h-9 w-12 shrink-0 object-contain sm:h-12 sm:w-16" />
              <span className="hidden sm:inline">Frigga Cloud Labs</span>
            </Link>
          </div>
          <div className="flex items-center gap-0.5 sm:gap-2">
            {isLoaded && !isSignedIn && (
                <Link href="/sign-in" className="rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white transition-all hover:bg-white/20">
                  Log in
                </Link>
            )}
            {isLoaded && isSignedIn && (
              <>
                <Link href="/dashboard" className={`rounded-lg px-2 py-2 text-xs font-medium transition sm:px-3 sm:text-sm ${pathname === '/dashboard' ? 'bg-white/[0.08] text-white' : 'text-gray-400 hover:bg-white/[0.05] hover:text-white'}`}>
                  Dashboard
                </Link>
                <Link href={role === 'admin' ? '/admin#current-issues' : '/dashboard#current-issues'} className="rounded-lg px-2 py-2 text-xs font-medium text-gray-400 transition hover:bg-white/[0.05] hover:text-white sm:px-3 sm:text-sm">
                  <span className="sm:hidden">Issues</span><span className="hidden sm:inline">Current issues</span>
                </Link>
                {(role === 'admin' || role === 'worker') && <Link href="/incidents" className={`rounded-lg px-2 py-2 text-xs font-medium transition sm:px-3 sm:text-sm ${pathname.startsWith('/incidents') ? 'bg-white/[0.08] text-white' : 'text-gray-400 hover:bg-white/[0.05] hover:text-white'}`}>Incidents</Link>}
                {role === 'admin' && <>
                  <Link href="/department" className={`rounded-lg px-2 py-2 text-xs font-medium transition sm:px-3 sm:text-sm ${pathname.startsWith('/department') ? 'bg-white/[0.08] text-white' : 'text-gray-400 hover:bg-white/[0.05] hover:text-white'}`}>
                    Department
                  </Link>
                  <Link href="/admin" className={`rounded-lg px-2 py-2 text-xs font-medium transition sm:px-3 sm:text-sm ${pathname.startsWith('/admin') ? 'bg-white/[0.08] text-white' : 'text-gray-400 hover:bg-white/[0.05] hover:text-white'}`}>
                    Admin
                  </Link>
                </>}
                <UserButton />
              </>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
