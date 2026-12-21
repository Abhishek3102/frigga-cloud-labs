"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import TicketPreview from "@/components/TicketPreview";

type TicketCardData = {
  id?: string;
  _id?: string;
  title?: string;
  issue?: string;
  description?: string;
  department?: string;
  status?: string;
  severity?: string;
  assignee_email?: string;
  jira_issue_key?: string;
  created_at?: string;
};

export default function TicketCard({ ticket, role = "user", className = "" }: { ticket: TicketCardData; role?: string; className?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const id = ticket.id || ticket._id;
  if (!id) return null;
  const status = ticket.status || "open";
  const statusLabel: Record<string, string> = {
    pending_analysis: "Received", analysis_failed: "Received", open: "Received",
    in_progress: "In progress", resolved: "Done", closed: "Closed",
  };

  return <>
    <button type="button" onClick={() => setIsOpen(true)} className={`app-panel app-panel-hover group relative block w-full rounded-2xl p-5 text-left sm:p-6 ${className}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-lg font-semibold transition-colors group-hover:text-cyan-100">{ticket.title || ticket.issue || "Support ticket"}</h3>
            {ticket.severity && <span className="rounded-md bg-amber-300/[0.08] px-2 py-1 text-[10px] font-semibold text-amber-200">{ticket.severity}</span>}
          </div>
          <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-400">{ticket.description || "No description provided."}</p>
        </div>
        <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-300">{statusLabel[status] || status}</span>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
        {ticket.department && <span className="capitalize">{ticket.department.replaceAll("_", " ")}</span>}
        {ticket.assignee_email && <span>Assigned to {ticket.assignee_email}</span>}
        {ticket.jira_issue_key && <span className="text-cyan-200">Jira {ticket.jira_issue_key}</span>}
        {ticket.created_at && <span>{new Date(ticket.created_at).toLocaleDateString()}</span>}
        <span className="ml-auto inline-flex items-center gap-1 text-cyan-200 opacity-80 transition group-hover:translate-x-0.5 group-hover:opacity-100">Preview <ArrowUpRight size={14} /></span>
      </div>
    </button>
    {isOpen && <TicketPreview ticketId={id} role={role} preview={ticket} onClose={() => setIsOpen(false)} />}
  </>;
}
