"use client";

import { useAuth, useUser } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";
import Navbar from "@/components/Navbar";
import { Activity, Bot, Check, ChevronDown, RefreshCw, ShieldCheck } from "lucide-react";

type Incident = { id: string; title: string; service: string; description: string; department: string; severity: string; status: string; source: string; alert_count?: number; updated_at?: string; timeline?: { action: string; details?: string; source?: string; created_at?: string }[]; ticket_ids?: string[]; last_investigation?: { summary?: string; confidence?: number; likely_causes?: string[]; next_steps?: string[]; evidence_count?: number } };
type Runbook = { key: string; title: string; description: string; mode: string };
type RunbookRequest = { _id: string; incident_id: string; title: string; runbook_key: string; requested_by: string };
const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function IncidentsPage() {
  const { getToken, isLoaded } = useAuth();
  const { user } = useUser();
  const role = String(user?.publicMetadata?.role || "user");
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [busy, setBusy] = useState<string>("");
  const [message, setMessage] = useState("");
  const [requests, setRequests] = useState<RunbookRequest[]>([]);
  const headers = useCallback(async () => ({ "Content-Type": "application/json", Authorization: `Bearer ${await getToken()}` }), [getToken]);
  const load = useCallback(async () => {
    const res = await fetch(`${api}/incidents`, { headers: await headers(), cache: "no-store" });
    if (res.ok) setIncidents(await res.json());
    if (role === "admin") {
      const pending = await fetch(`${api}/incidents/runbook-requests`, { headers: await headers(), cache: "no-store" });
      if (pending.ok) setRequests(await pending.json());
    }
  }, [headers, role]);
  useEffect(() => { if (isLoaded) void load(); }, [isLoaded, load]);
  useEffect(() => {
    const refresh = () => void load();
    window.addEventListener("frigga:incident:updated", refresh);
    return () => window.removeEventListener("frigga:incident:updated", refresh);
  }, [load]);

  async function act(id: string, suffix: string, body: object = {}) {
    setBusy(`${id}:${suffix}`); setMessage("");
    try {
      const res = await fetch(`${api}/incidents/${id}${suffix}`, { method: suffix === "" ? "GET" : suffix.includes("status") || suffix.includes("runbooks/") ? "PATCH" : "POST", headers: await headers(), ...(suffix ? { body: JSON.stringify(body) } : {}) });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Request failed");
      if (suffix.includes("investigation")) setIncidents((old) => old.map((x) => x.id === id ? { ...x, last_investigation: payload } : x));
      else await load();
      return payload;
    } catch (error) { setMessage(error instanceof Error ? error.message : "Request failed"); }
    finally { setBusy(""); }
  }

  async function requestRunbook(incident: Incident, requestedKey = "manual-triage") {
    setBusy(incident.id); setMessage("");
    try {
      const h = await headers();
      const list = await fetch(`${api}/incidents/${incident.id}/runbooks`, { headers: h }).then((r) => r.json()) as { runbooks: Runbook[] };
      const book = list.runbooks?.find((item) => item.key === requestedKey);
      if (!book) throw new Error("No runbooks are available for this department");
      const res = await fetch(`${api}/incidents/${incident.id}/runbooks/${book.key}/requests`, { method: "POST", headers: h, body: JSON.stringify({}) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not request runbook");
      setMessage(`Requested “${book.title}”. An administrator must approve it.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Request failed"); }
    finally { setBusy(""); }
  }

  async function approveRequest(request: RunbookRequest, approve: boolean) {
    setBusy(request._id); setMessage("");
    try {
      const res = await fetch(`${api}/incidents/runbook-requests/${request._id}/${approve ? "approve" : "reject"}`, { method: "POST", headers: await headers(), body: JSON.stringify({}) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || "Request failed");
      setMessage(`${approve ? "Approved" : "Rejected"}: ${request.title}`); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Request failed"); }
    finally { setBusy(""); }
  }

  return <main className="app-shell-bg min-h-screen text-white"><Navbar /><div className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6 lg:px-8">
    <header className="app-panel mb-7 rounded-3xl p-6 sm:p-9"><div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-cyan-200"><Activity size={15} /> Operations response</div><h1 className="text-3xl font-bold sm:text-4xl">Incidents</h1><p className="mt-2 max-w-2xl text-slate-400">Correlated monitoring alerts, affected tickets, and investigation tools for your department.</p></header>
    {message && <p role="status" className="mb-5 rounded-xl border border-cyan-300/20 bg-cyan-300/10 p-3 text-sm text-cyan-100">{message}</p>}
    {role === "admin" && requests.length > 0 && <section className="app-panel mb-6 rounded-2xl p-5"><h2 className="mb-3 text-lg font-semibold">Runbook approvals <span className="text-sm text-slate-400">({requests.length})</span></h2><div className="space-y-2">{requests.map((request) => <div key={request._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[.07] p-3"><div><div className="font-medium">{request.title}</div><div className="text-xs text-slate-500">Requested by {request.requested_by}</div></div><div className="flex gap-2"><button onClick={() => void approveRequest(request, true)} disabled={busy === request._id} className="rounded-lg bg-emerald-400 px-3 py-2 text-xs font-bold text-slate-950">Approve</button><button onClick={() => void approveRequest(request, false)} disabled={busy === request._id} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300">Reject</button></div></div>)}</div></section>}
    {!incidents.length ? <section className="app-panel rounded-2xl p-12 text-center"><Activity className="mx-auto mb-3 text-cyan-200" size={30} /><h2 className="text-xl font-semibold">No incidents yet</h2><p className="mt-2 text-slate-400">Correlated alerts will appear here as monitoring events arrive.</p></section> : <div className="space-y-5">{incidents.map((incident) => <article key={incident.id} className="app-panel overflow-hidden rounded-2xl"><div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[.07] p-5 sm:p-6"><div><div className="mb-2 flex flex-wrap items-center gap-2"><span className="rounded-full border border-cyan-200/10 bg-cyan-300/10 px-2.5 py-1 text-xs font-semibold text-cyan-100">{incident.severity}</span><span className="rounded-full border border-white/10 bg-white/[.04] px-2.5 py-1 text-xs text-slate-300">{incident.department}</span><span className="rounded-full border border-white/10 bg-white/[.04] px-2.5 py-1 text-xs text-slate-300">{incident.source}</span><span className="text-xs text-slate-500">{incident.alert_count || 1} correlated alerts</span></div><h2 className="text-xl font-bold">{incident.title}</h2><p className="mt-1 text-sm text-slate-400">{incident.service} · {incident.description}</p></div><label className="relative"><span className="sr-only">Incident status</span><select value={incident.status} onChange={(e) => void act(incident.id, "/status", { status: e.target.value })} disabled={busy === `${incident.id}:/status`} className="appearance-none rounded-xl border border-white/10 bg-[#111723] py-2 pl-3 pr-9 text-sm text-white"><option value="open">Open</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option></select><ChevronDown className="pointer-events-none absolute right-3 top-2.5 text-slate-400" size={15} /></label></div>
      <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[1.15fr_.85fr]"><section><h3 className="mb-3 text-sm font-semibold text-slate-200">Timeline</h3><div className="space-y-2">{(incident.timeline || []).slice(-5).reverse().map((entry, i) => <div key={`${entry.action}-${i}`} className="flex gap-3 rounded-xl border border-white/[.06] bg-black/10 p-3"><span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-cyan-300" /><div><div className="text-sm font-medium text-slate-200">{entry.action.replaceAll("_", " ")}</div><div className="mt-1 text-xs text-slate-400">{entry.details}</div></div></div>)}</div><div className="mt-4 flex flex-wrap gap-2"><button onClick={() => void act(incident.id, "/investigation")} disabled={busy === `${incident.id}:/investigation`} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-400 to-cyan-300 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-60"><Bot size={16} />{busy === `${incident.id}:/investigation` ? "Investigating…" : "AI investigation"}</button><button onClick={() => void requestRunbook(incident)} disabled={busy === incident.id} className="inline-flex items-center gap-2 rounded-xl border border-emerald-200/15 bg-emerald-300/[.07] px-4 py-2.5 text-sm font-semibold text-emerald-100 disabled:opacity-60"><ShieldCheck size={16} />Request runbook</button></div></section><section className="rounded-xl border border-white/[.07] bg-black/10 p-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">AI evidence review</h3><button aria-label="Refresh incident" title="Refresh" onClick={() => void load()} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10"><RefreshCw size={15} /></button></div>{incident.last_investigation ? <><p className="text-sm leading-6 text-slate-300">{incident.last_investigation.summary || "No summary returned."}</p><div className="mt-3 text-xs text-slate-500">{incident.last_investigation.evidence_count ?? 0} evidence records · {Math.round((incident.last_investigation.confidence || 0) * 100)}% confidence</div>{incident.last_investigation.likely_causes?.length ? <ul className="mt-3 space-y-1 text-sm text-slate-300">{incident.last_investigation.likely_causes.map((cause) => <li key={cause} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-cyan-300" />{cause}</li>)}</ul> : null}</> : <p className="text-sm text-slate-500">Run an investigation to compare this incident with related ticket and platform evidence.</p>}</section></div></article>)}</div>}
    {role === "admin" && <p className="mt-5 text-xs text-slate-500">Admin view includes all departments. Runbook requests require admin approval before execution.</p>}
  </div></main>;
}
