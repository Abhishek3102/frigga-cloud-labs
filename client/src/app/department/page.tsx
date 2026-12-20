import { auth, currentUser } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Building2, Ticket as TicketIcon } from "lucide-react";
import Navbar from "@/components/Navbar";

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

export default async function DepartmentPage() {
  const user = await currentUser();
  const role = user?.publicMetadata?.role;
  const dept = user?.publicMetadata?.department as string | undefined;

  if (role === 'admin') {
    const { getToken } = await auth();
    const token = await getToken();
    let departments = [];
    if (token) {
      try {
        const res = await fetch(`${process.env.API_URL || 'http://localhost:8000'}/admin/departments`, {
          headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
        });
        if (res.ok) departments = await res.json();
      } catch (error) {
        console.error('Could not load departments:', error);
      }
    }
    return (
      <main className="app-shell-bg text-white">
        <Navbar />
        <div className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6 lg:px-8">
          <div className="app-panel mb-8 rounded-3xl p-6 sm:p-9">
            <div className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">Department directory</div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">All departments</h1>
            <p className="mt-2 text-slate-400">Choose a team to see its worker leaderboard, ranked by resolved tickets.</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {departments.map((item: any) => (
              <Link key={item.slug} href={`/department/${item.slug}`} className="app-panel app-panel-hover rounded-2xl p-6">
                <div className="mb-5 flex items-center justify-between">
                  <div className="rounded-xl bg-cyan-400/10 p-3 text-cyan-200"><Building2 size={22} /></div>
                  <ArrowRight size={18} className="text-slate-500" />
                </div>
                <h2 className="text-xl font-semibold">{item.name}</h2>
                <p className="mt-2 text-sm text-slate-400">{item.workers} workers · {item.current} current issues</p>
                <div className="mt-5 border-t border-white/10 pt-4 text-sm text-emerald-200">{item.resolved} resolved tickets</div>
              </Link>
            ))}
          </div>
        </div>
      </main>
    );
  }
  
  if (role !== 'worker' || !dept) {
    redirect('/dashboard');
  }

  const tickets = await getDepartmentTickets(dept);

  return (
    <main className="app-shell-bg text-white">
      <Navbar />
      <div className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-3 rounded-3xl border border-white/10 bg-gradient-to-br from-cyan-500/10 via-slate-900/70 to-indigo-500/5 p-6 sm:p-8">
          <div>
            <div className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">Team queue</div>
            <h1 className="text-3xl font-bold capitalize tracking-tight sm:text-4xl">{dept} Department</h1>
            <p className="mt-2 text-gray-400">Manage and resolve issues assigned to your team.</p>
          </div>
        </div>
        
        {tickets.length === 0 ? (
          <div className="app-panel rounded-3xl border-dashed px-6 py-20 text-center">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-cyan-400/10 text-cyan-200 ring-1 ring-cyan-300/20"><TicketIcon className="h-8 w-8" /></div>
            <h3 className="text-xl font-semibold mb-2">No tickets found</h3>
            <p className="text-gray-400 mb-6">Your department currently has no assigned tickets.</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {tickets.map((ticket: any) => {
              const ticketId = ticket.id || ticket._id;
              return (
                <Link 
                  href={`/dashboard/tickets/${ticketId}`} 
                  key={ticketId}
                className="app-panel app-panel-hover group relative block rounded-2xl p-5 sm:p-6"
                >
                  <div className="absolute top-4 right-4 flex gap-2">
                  <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                    ticket.status === 'resolved' ? 'bg-emerald-500/20 text-emerald-300' :
                    ticket.status === 'open' ? 'bg-blue-500/20 text-blue-300' :
                    'bg-yellow-500/20 text-yellow-300'
                  }`}>
                    {(ticket.status || 'Open').toUpperCase()}
                  </span>
                </div>
                {ticket.created_at && (
                  <div className="absolute bottom-4 right-4 text-xs text-gray-500">
                    {new Date(ticket.created_at).toLocaleString()}
                  </div>
                )}
                <div className="flex justify-between items-start">
                  <div className="flex-1 pr-24 pb-4">
                    <h3 className="font-semibold text-lg group-hover:text-blue-400 transition-colors">
                      {ticket.title}
                    </h3>
                    <p className="text-sm text-gray-400 mt-2 line-clamp-2">
                      {ticket.description}
                    </p>
                  </div>
                </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
