"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { X, ExternalLink, LoaderCircle, TicketCheck } from "lucide-react";

type TicketRecord = {
  id?: string;
  _id?: string;
  title?: string;
  description?: string;
  department?: string;
  status?: string;
  severity?: string;
  assignee_email?: string;
  jira_issue_key?: string;
  suggestions?: string;
  created_at?: string;
  resolution_note?: string;
};

const statusLabels: Record<string, string> = {
  pending_analysis: "Received · analyzing",
  analysis_failed: "Received · awaiting triage",
  open: "Received",
  in_progress: "In progress",
  resolved: "Done",
  closed: "Closed",
};

export default function TicketPreview({
  ticketId,
  role,
  preview,
  onClose,
}: {
  ticketId: string;
  role: string;
  preview?: TicketRecord;
  onClose: () => void;
}) {
  const { getToken } = useAuth();
  const [ticket, setTicket] = useState<TicketRecord | null>(preview ?? null);
  const [loading, setLoading] = useState(!preview);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const token = await getToken();
        const response = await fetch(`${apiUrl}/tickets/${ticketId}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!response.ok) throw new Error(response.status === 404 ? "Ticket not found." : "Could not load this ticket.");
        const data = await response.json();
        if (alive) setTicket(data);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Could not load this ticket.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [apiUrl, getToken, ticketId]);

  const updateStatus = async (status: "open" | "in_progress" | "resolved") => {
    setSaving(true);
    setError("");
    try {
      const token = await getToken();
      const response = await fetch(`${apiUrl}/tickets/${ticketId}/status`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not update ticket status.");
      setTicket(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update ticket status.");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const currentStatus = ticket?.status || "open";
  const canManage = role === "worker" && ["open", "in_progress", "resolved"].includes(currentStatus);
  const selectValue = currentStatus === "pending_analysis" || currentStatus === "analysis_failed" ? "open" : currentStatus;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="ticket-preview-title" className="app-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/10 p-5 shadow-2xl sm:p-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-2 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200"><TicketCheck size={15} /> Ticket preview</div>
            <h2 id="ticket-preview-title" className="text-xl font-bold sm:text-2xl">{ticket?.title || preview?.title || "Loading ticket"}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close ticket preview" className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/10"><X size={18} /></button>
        </div>

        {loading ? <div className="flex items-center gap-3 py-12 text-slate-400"><LoaderCircle className="animate-spin" size={20} /> Loading ticket details…</div> : error && !ticket ? <p className="py-8 text-rose-300">{error}</p> : ticket && <>
          <div className="mb-5 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-cyan-300/15 bg-cyan-300/[0.06] px-3 py-1.5 text-cyan-100">{ticket.department?.replaceAll("_", " ") || "Unassigned department"}</span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-slate-200">{statusLabels[currentStatus] || currentStatus}</span>
            {ticket.severity && <span className="rounded-full border border-amber-300/15 bg-amber-300/[0.06] px-3 py-1.5 text-amber-100">{ticket.severity}</span>}
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-black/20 p-4 sm:p-5">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Request details</div>
            <p className="whitespace-pre-wrap text-sm leading-7 text-slate-200">{ticket.description || "No description was provided."}</p>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-4"><div className="text-xs text-slate-500">Assigned to</div><div className="mt-1 text-sm text-slate-200">{ticket.assignee_email || "Not assigned"}</div></div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-4"><div className="text-xs text-slate-500">Submitted</div><div className="mt-1 text-sm text-slate-200">{ticket.created_at ? new Date(ticket.created_at).toLocaleString() : "Date unavailable"}</div></div>
          </div>
          {ticket.suggestions && <div className="mt-4 rounded-xl border border-violet-300/10 bg-violet-300/[0.04] p-4"><div className="mb-2 text-xs font-semibold uppercase tracking-wider text-violet-200">AI suggestions</div><p className="whitespace-pre-wrap text-sm leading-6 text-slate-300">{ticket.suggestions}</p></div>}
          {ticket.resolution_note && <div className="mt-4 rounded-xl border border-emerald-300/10 bg-emerald-300/[0.04] p-4"><div className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-200">Resolution note</div><p className="whitespace-pre-wrap text-sm leading-6 text-slate-300">{ticket.resolution_note}</p></div>}

          {canManage && <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div><div className="text-sm font-semibold">Update ticket status</div><p className="mt-1 text-xs text-slate-500">Only workers in this ticket’s department can change it.</p></div>
            <select aria-label="Ticket status" disabled={saving || currentStatus === "pending_analysis" || currentStatus === "analysis_failed"} value={selectValue} onChange={(event) => void updateStatus(event.target.value as "open" | "in_progress" | "resolved")} className="app-input rounded-xl px-3 py-2.5 text-sm text-white disabled:opacity-50">
              <option value="open">Received</option><option value="in_progress">In progress</option><option value="resolved">Done</option>
            </select>
          </div>}
          {ticket.jira_issue_key && <a href={`https://support-digi-it.atlassian.net/browse/${ticket.jira_issue_key}`} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-cyan-200 hover:text-white">Jira {ticket.jira_issue_key}<ExternalLink size={14} /></a>}
        </>}
        {error && ticket && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
        {saving && <span className="sr-only">Saving status</span>}
      </section>
    </div>
  );
}
