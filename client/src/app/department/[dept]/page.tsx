import { auth, currentUser } from '@clerk/nextjs/server';
import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { ArrowLeft, ClipboardList, Medal, UserRound } from 'lucide-react';

const departmentNames: Record<string, string> = {
  network: 'Network',
  identity: 'Identity',
  endpoint: 'Endpoint',
  business_apps: 'Business Apps',
};

export default async function DepartmentLeaderboardPage({ params }: { params: Promise<{ dept: string }> }) {
  const user = await currentUser();
  if (user?.publicMetadata?.role !== 'admin') redirect('/dashboard');
  const { dept } = await params;
  const departmentName = departmentNames[dept];
  if (!departmentName) notFound();

  const { getToken } = await auth();
  const token = await getToken();
  let workers = [];
  if (token) {
    try {
      const res = await fetch(`${process.env.API_URL || 'http://localhost:8000'}/admin/departments/${dept}/workers`, {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
      });
      if (res.ok) workers = await res.json();
    } catch (error) {
      console.error(`Could not load ${dept} worker leaderboard:`, error);
    }
  }

  return (
    <main className="app-shell-bg min-h-screen text-white">
      <Navbar />
      <div className="mx-auto max-w-5xl px-4 pb-24 pt-28 sm:px-6 lg:px-8">
        <div className="app-panel mb-7 rounded-3xl p-6 sm:p-9">
          <Link href="/department" className="mb-6 inline-flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"><ArrowLeft size={16} /> All departments</Link>
          <div className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">Team performance</div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{departmentName} workers</h1>
          <p className="mt-2 text-slate-400">Workers are listed even before onboarding. Ticket totals include their seeded and active issues.</p>
          <Link href={`/admin/${dept}`} className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-cyan-100 transition hover:bg-white/[0.08]"><ClipboardList size={16} /> View department issues</Link>
        </div>

        <div className="app-panel overflow-hidden rounded-3xl">
          <div className="grid grid-cols-[3rem_1fr_auto_auto] items-center gap-4 border-b border-white/10 px-5 py-4 text-xs font-semibold uppercase tracking-wider text-slate-500 sm:px-7">
            <span>Rank</span><span>Worker</span><span className="text-right">Current</span><span className="text-right">Resolved</span>
          </div>
          {workers.length === 0 ? (
            <div className="px-6 py-16 text-center text-slate-400">No workers are assigned to this department yet.</div>
          ) : workers.map((worker: { user_id: string; name: string; resolved: number; current: number; total: number }, index: number) => (
            <div key={worker.user_id} className={`grid grid-cols-[3rem_1fr_auto_auto] items-center gap-4 px-5 py-5 sm:px-7 ${index > 0 ? 'border-t border-white/[0.06]' : ''}`}>
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold ${index === 0 ? 'bg-amber-300/10 text-amber-200 ring-1 ring-amber-200/20' : 'bg-white/[0.05] text-slate-400'}`}>
                {index === 0 ? <Medal size={18} /> : index + 1}
              </div>
              <div className="flex min-w-0 items-center gap-3">
                <div className="hidden rounded-full bg-indigo-400/10 p-2 text-indigo-200 sm:block"><UserRound size={17} /></div>
                <div className="truncate font-medium text-slate-100">{worker.name}</div>
              </div>
              <div className="text-right"><span className="text-xl font-bold text-cyan-200">{worker.current}</span></div>
              <div className="text-right"><span className="text-xl font-bold text-emerald-200">{worker.resolved}</span></div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
