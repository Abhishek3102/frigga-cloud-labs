import { auth, currentUser } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Ticket as TicketIcon } from "lucide-react";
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

export default async function AdminDepartmentPage({ params }: { params: Promise<{ dept: string }> }) {
  const user = await currentUser();
  const role = user?.publicMetadata?.role;
  
  if (role !== 'admin') {
    redirect('/dashboard');
  }
  
  const { dept } = await params;
  const tickets = await getDepartmentTickets(dept);
  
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
                    <Link 
                      href={`/dashboard/tickets/${ticket._id}`} 
                      key={ticket._id}
                      className="app-panel app-panel-hover group block rounded-2xl p-5"
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <h3 className="text-xl font-semibold text-white group-hover:text-blue-400 transition-colors">
                            {ticket.title || ticket.issue}
                          </h3>
                          <p className="text-sm text-gray-400 mt-2 line-clamp-2 max-w-2xl">
                            {ticket.description || "No description provided."}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                            ticket.status === 'open' ? 'bg-blue-500/20 text-blue-300' :
                            'bg-yellow-500/20 text-yellow-300'
                          }`}>
                            {(ticket.status || 'Open').toUpperCase()}
                          </span>
                        </div>
                      </div>
                    </Link>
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
                    <Link 
                      href={`/dashboard/tickets/${ticket._id}`} 
                      key={ticket._id}
                      className="app-panel app-panel-hover group block rounded-2xl p-5 opacity-75"
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <h3 className="text-xl font-semibold text-white group-hover:text-emerald-400 transition-colors">
                            {ticket.title || ticket.issue}
                          </h3>
                          <p className="text-sm text-gray-400 mt-2 line-clamp-2 max-w-2xl">
                            {ticket.description || "No description provided."}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <span className="px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/20 text-emerald-300">
                            RESOLVED
                          </span>
                        </div>
                      </div>
                    </Link>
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
