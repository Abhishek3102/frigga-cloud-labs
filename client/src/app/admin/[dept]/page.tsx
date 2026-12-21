import { auth, currentUser } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Ticket as TicketIcon } from "lucide-react";
import Navbar from "@/components/Navbar";
import TicketCard from "@/components/TicketCard";

async function getDepartmentTickets(dept: string) {
  const { getToken } = await auth();
  const token = await getToken();

  if (!token) return [];

  const backendUrl = process.env.API_URL || "http://localhost:8000";

  try {
    const res = await fetch(`${backendUrl}/tickets/department/${dept}`, {
      headers: {
        Authorization: `Bearer ${token}`
      },
      cache: "no-store",
    });

    if (!res.ok) {
      console.error("Failed to fetch tickets");
      return [];
    }

    return res.json();
  } catch (error) {
    console.error("Error fetching tickets:", error);
    return [];
  }
}

async function getDepartmentWorkers(dept: string) {
  const { getToken } = await auth();
  const token = await getToken();
  if (!token) return [];
  try {
    const res = await fetch(`${process.env.API_URL || 'http://localhost:8000'}/admin/departments/${dept}/workers`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    return res.ok ? res.json() : [];
  } catch (error) {
    console.error(`Failed to load workers for ${dept}:`, error);
    return [];
  }
}

export default async function AdminDepartmentPage({ params }: { params: Promise<{ dept: string }> }) {
  const user = await currentUser();
  const role = user?.publicMetadata?.role;

  if (role !== 'admin') {
    redirect('/dashboard');
  }

  const { dept } = await params;
  const [tickets, workers] = await Promise.all([getDepartmentTickets(dept), getDepartmentWorkers(dept)]);

  const resolvedTickets = tickets.filter((t: any) => t.status === 'resolved');
  const unresolvedTickets = tickets.filter((t: any) => t.status !== 'resolved');

  return (
    <main className="app-shell-bg text-white">
      <Navbar />
      <div className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6 lg:px-8">
        <div className="app-panel mb-8 rounded-3xl p-6 sm:p-8">
          <Link href="/admin" className="mb-5 inline-flex items-center text-sm text-gray-400 transition hover:text-white">
            &larr; Back to Admin Overview
          </Link>
          <div className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-200">Department queue</div>
          <h1 className="text-3xl font-bold capitalize tracking-tight sm:text-4xl">{dept.replace('-', ' ')} Department</h1>
          <p className="mt-2 text-gray-400">Viewing all tickets for this department.</p>
        </div>

        <section className="mb-10">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold">Department workers</h2>
              <p className="mt-1 text-sm text-slate-400">Ticket workload for every worker assigned to this team.</p>
            </div>
          </div>
          {workers.length === 0 ? (
            <div className="app-panel rounded-2xl p-5 text-sm text-slate-400">No workers are assigned to this department yet.</div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {workers.map((worker: { user_id: string; name: string; current: number; resolved: number; total: number }) => (
                <div key={worker.user_id} className="app-panel rounded-2xl p-5">
                  <div className="truncate font-semibold text-white">{worker.name}</div>
                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-center">
                    <div><div className="text-lg font-bold text-cyan-200">{worker.current}</div><div className="text-[10px] uppercase tracking-wide text-slate-500">Current</div></div>
                    <div><div className="text-lg font-bold text-emerald-200">{worker.resolved}</div><div className="text-[10px] uppercase tracking-wide text-slate-500">Resolved</div></div>
                    <div><div className="text-lg font-bold text-slate-200">{worker.total}</div><div className="text-[10px] uppercase tracking-wide text-slate-500">Total</div></div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {tickets.length === 0 ? (
          <div className="app-panel rounded-3xl border-dashed px-6 py-20 text-center">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-400/10 text-indigo-200 ring-1 ring-indigo-300/20"><TicketIcon className="h-8 w-8" /></div>
            <h3 className="text-xl font-semibold mb-2">No tickets found</h3>
            <p className="text-gray-400 mb-6">This department currently has no tickets.</p>
          </div>
        ) : (
          <div className="space-y-12">
            <div>
              <h2 className="text-2xl font-semibold mb-4 text-blue-400 border-b border-white/10 pb-2">Unresolved ({unresolvedTickets.length})</h2>
              {unresolvedTickets.length === 0 ? (
                <p className="text-gray-500 italic">No unresolved tickets.</p>
              ) : (
                <div className="grid gap-4">
                  {unresolvedTickets.map((ticket: any) => (
                    <TicketCard ticket={ticket} role="admin" key={ticket.id || ticket._id} />
                  ))}
                </div>
              )}
            </div>

            <div>
              <h2 className="text-2xl font-semibold mb-4 text-emerald-400 border-b border-white/10 pb-2">Resolved ({resolvedTickets.length})</h2>
              {resolvedTickets.length === 0 ? (
                <p className="text-gray-500 italic">No resolved tickets.</p>
              ) : (
                <div className="grid gap-4">
                  {resolvedTickets.map((ticket: any) => (
                    <TicketCard ticket={ticket} role="admin" className="opacity-75" key={ticket.id || ticket._id} />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
