import React from 'react';
import { auth, currentUser } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { ArrowUpRight, Building2 } from 'lucide-react';

type DepartmentSummary = {
  slug: string;
  name: string;
  workers: number;
  resolved: number;
  current: number;
  total: number;
};

async function getDepartments(): Promise<DepartmentSummary[]> {
  const { getToken } = await auth();
  const token = await getToken();
  if (!token) return [];
  try {
    const res = await fetch(`${process.env.API_URL || 'http://localhost:8000'}/admin/departments`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    return res.ok ? (await res.json()) as DepartmentSummary[] : [];
  } catch (error) {
    console.error('Could not load department analytics:', error);
    return [];
  }
}

export default async function AdminDashboard() {
  const user = await currentUser();
  
  // Basic RBAC checking
  const role = user?.publicMetadata?.role;
  
  if (role !== 'admin') {
    redirect('/dashboard');
  }

  const departments = await getDepartments();

  return (
    <main className="app-shell-bg text-white">
      <Navbar />
      <div className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6 lg:px-8">
        <div className="app-panel mb-8 rounded-3xl p-6 sm:p-9">
          <div className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-200">Operations overview</div>
          <h1 className="mb-3 text-3xl font-bold tracking-tight sm:text-4xl">Admin overview</h1>
          <p className="max-w-2xl text-zinc-400">
            Monitor department efficiency, workload, and resolution rates.
          </p>
        </div>

        <div id="current-issues" className="grid scroll-mt-24 grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
          {departments.map((dept) => (
            <Link href={`/department/${dept.slug}`} key={dept.slug} className="app-panel app-panel-hover rounded-2xl p-6">
              <div className="mb-5 flex items-start justify-between">
                <div>
                  <h3 className="text-xl font-semibold">{dept.name}</h3>
                  <div className="mt-2 flex items-center gap-2 text-sm text-zinc-400"><span className="h-2 w-2 rounded-full bg-emerald-400" />{dept.workers} active workers</div>
                </div>
                <div className="rounded-xl bg-indigo-400/10 p-2 text-indigo-200"><Building2 size={20} /></div>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-4">
                <div>
                  <div className="text-3xl font-bold text-emerald-400">{dept.resolved}</div>
                  <div className="text-xs text-zinc-500 uppercase tracking-wider mt-1">Resolved</div>
                </div>
                <div className="text-right">
                  <div className="text-xl font-bold text-cyan-300">{dept.current}</div>
                  <div className="text-xs text-zinc-500 uppercase tracking-wider mt-1">Current</div>
                </div>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-slate-500"><span>{dept.total} total tickets</span><span className="flex items-center gap-1 text-indigo-200">Open queue <ArrowUpRight size={14} /></span></div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
