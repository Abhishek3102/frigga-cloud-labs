import { auth, currentUser } from "@clerk/nextjs/server";
import Link from "next/link";
import { ArrowUpRight, Check, Layers3, PlusCircle, Ticket as TicketIcon } from "lucide-react";
import { redirect } from "next/navigation";

async function getTickets() {
  const { getToken } = await auth();
  const token = await getToken();
  
  if (!token) return [];
  
  const backendUrl = process.env.API_URL || "http://localhost:8000";
  
  try {
    const res = await fetch(`${backendUrl}/tickets/`, {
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

async function getWorkerSummary() {
  const { getToken } = await auth();
  const token = await getToken();
  if (!token) return null;
  try {
    const res = await fetch(`${process.env.API_URL || 'http://localhost:8000'}/tickets/worker/summary`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    return res.ok ? res.json() : null;
  } catch (error) {
    console.error('Error fetching worker summary:', error);
    return null;
  }
}

export default async function DashboardPage() {
  const user = await currentUser();
  const role = user?.publicMetadata?.role;
  
  if (role === 'admin') {
    redirect('/admin');
  }

  const isWorker = role === 'worker';
  const [tickets, workerSummary] = await Promise.all([
    isWorker ? Promise.resolve([]) : getTickets(),
    isWorker ? getWorkerSummary() : Promise.resolve(null),
  ]);
  const activeTickets = isWorker
    ? workerSummary?.active_tickets || []
    : tickets.filter((ticket: any) => !['resolved', 'closed'].includes(ticket.status));
  const completedTickets = isWorker
    ? workerSummary?.resolved_total || 0
    : tickets.filter((ticket: any) => ['resolved', 'closed'].includes(ticket.status)).length;

  return (
    <div>
      <div className="mb-8 flex flex-col gap-5 rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-500/10 via-slate-900/70 to-cyan-500/5 p-6 sm:flex-row sm:items-end sm:justify-between sm:p-8">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-300/15 bg-indigo-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> {isWorker ? 'Engineer workspace' : 'Support workspace'}
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{isWorker ? 'Your resolution activity' : 'Your tickets'}</h1>
          <p className="mt-2 text-gray-400">{isWorker ? 'Track your workload and resolved support issues.' : 'Manage requests, follow progress, and get back to work.'}</p>
        </div>
        {!isWorker && <Link
          href="/dashboard/tickets/new" 
          className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 px-5 py-3 font-semibold text-white shadow-lg shadow-indigo-950/40 transition hover:brightness-110"
        >
          <PlusCircle size={20} />
          New Ticket
        </Link>}
      </div>

      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        {[
          { label: isWorker ? 'Resolved by you' : 'Completed requests', value: completedTickets, tone: 'text-emerald-300', icon: <Check size={20} /> },
          { label: 'Current issues', value: activeTickets.length, tone: 'text-cyan-200', icon: <ArrowUpRight size={20} /> },
          { label: 'Total requests', value: isWorker ? (workerSummary?.resolved_total || 0) + activeTickets.length : tickets.length, tone: 'text-indigo-200', icon: <Layers3 size={20} /> },
        ].map((stat) => (
          <div key={stat.label} className="app-panel rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between text-sm text-slate-400"><span>{stat.label}</span><span className={`text-xl ${stat.tone}`}>{stat.icon}</span></div>
            <div className={`text-3xl font-bold tracking-tight ${stat.tone}`}>{stat.value}</div>
          </div>
        ))}
      </div>

      {isWorker && workerSummary && <section className="app-panel mb-8 rounded-3xl p-6 sm:p-7">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div><h2 className="text-lg font-semibold">Resolved issues</h2><p className="mt-1 text-sm text-slate-400">Tickets you resolved over the last six months</p></div>
          <span className="rounded-full border border-emerald-300/15 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-200">6 month view</span>
        </div>
        <div className="grid grid-cols-6 items-end gap-3 border-b border-l border-white/10 px-3 pb-2 pt-3">
          {workerSummary.monthly.map((month: { key: string; label: string; resolved: number }) => {
            const maximum = Math.max(1, ...workerSummary.monthly.map((item: { resolved: number }) => item.resolved));
            const height = month.resolved === 0 ? 4 : Math.max(12, (month.resolved / maximum) * 128);
            return <div key={month.key} className="flex min-w-0 flex-col items-center gap-2">
              <span className="text-xs text-slate-300">{month.resolved}</span>
              <div className="w-full max-w-14 rounded-t-lg bg-gradient-to-t from-indigo-600 to-cyan-300 shadow-[0_0_20px_rgba(99,102,241,0.2)]" style={{ height: `${height}px` }} />
              <span className="text-xs text-slate-500">{month.label}</span>
            </div>;
          })}
        </div>
      </section>}
      
      <section id="current-issues" className="scroll-mt-24">
      <div className="mb-4 flex items-end justify-between">
        <div><h2 className="text-xl font-semibold">Current issues</h2><p className="mt-1 text-sm text-slate-400">Open and in progress tickets that need attention.</p></div>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-slate-400">{activeTickets.length} active</span>
      </div>
      {activeTickets.length === 0 ? (
        <div className="app-panel rounded-3xl border-dashed px-6 py-20 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-400/10 text-indigo-200 ring-1 ring-indigo-300/20"><TicketIcon className="h-8 w-8" /></div>
          <h3 className="mb-2 text-xl font-semibold">{isWorker ? 'No current issues' : 'No tickets yet'}</h3>
          <p className="text-gray-400 mb-6">{isWorker ? 'Your queue is clear for now.' : "You haven't submitted any support requests yet."}</p>
          {!isWorker && <Link
            href="/dashboard/tickets/new" 
            className="text-blue-400 hover:text-blue-300 font-medium"
          >
            Create your first ticket &rarr;
          </Link>}
        </div>
      ) : (
        <div className="grid gap-4">
          {activeTickets.map((ticket: any) => {
            const ticketId = ticket.id || ticket._id;
            return (
              <Link 
                href={`/dashboard/tickets/${ticketId}`} 
                key={ticketId}
                className="app-panel app-panel-hover group relative block rounded-2xl p-5 sm:p-6"
              >
                {ticket.department && (
                  <div className="absolute top-4 right-4 bg-white/10 text-white text-[10px] font-bold px-2 py-1 rounded uppercase tracking-wider">
                    {ticket.department}
                  </div>
                )}
                {ticket.created_at && (
                  <div className="absolute bottom-4 right-4 text-xs text-gray-500">
                    {new Date(ticket.created_at).toLocaleString()}
                  </div>
                )}
                <div className="flex justify-between items-start">
                  <div className="flex-1 pr-16 pb-4">
                    <h3 className="font-semibold text-lg transition-colors group-hover:text-indigo-200">
                      {ticket.title}
                    </h3>
                    <p className="mt-2 line-clamp-2 text-sm leading-6 text-gray-400">
                      {ticket.description}
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      </section>
    </div>
  );
}
