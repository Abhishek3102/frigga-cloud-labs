"use client";

import { useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, BookOpenCheck, Compass, X } from "lucide-react";

type GuideCopy = { title: string; intro: string; steps: string[]; action?: { label: string; href: string } };

function guideFor(path: string, role: string): GuideCopy {
  if (path === "/") return {
    title: role === "guest" ? "Welcome to Frigga" : "Your Frigga quick guide",
    intro: "This page introduces the service desk and how requests move from a message to a team response.",
    steps: ["Explore the product overview and capabilities below.", "Sign in to submit and follow your support tickets.", "Use the support chat for a question; your account has four questions per day."],
    action: { label: role === "guest" ? "Sign in" : "Open dashboard", href: role === "guest" ? "/sign-in" : "/dashboard" },
  };
  if (path.startsWith("/sign-in")) return {
    title: "Sign in to your workspace",
    intro: "Use the account provided by your organization to access tickets and support tools.",
    steps: ["Enter your work email and password in the Clerk form.", "New accounts complete the required profile step before using protected pages.", "If sign-in fails, ask your administrator to verify your account."],
  };
  if (path.startsWith("/sign-up")) return {
    title: "Create your account",
    intro: "After registration, complete your profile to enter the support workspace.",
    steps: ["Use your organization email address.", "Complete the required name, age, gender, and department fields.", "Workers must choose the department assigned by the administrator."],
  };
  if (path.startsWith("/onboarding")) return {
    title: "Complete your profile",
    intro: "The profile is required before the workspace unlocks and helps route support work correctly.",
    steps: ["Enter your name and age.", "Choose a gender option.", "Select your department; a worker's choice must match the admin assignment."],
  };
  if (path === "/dashboard/tickets/new") return role === "worker" ? {
    title: "Submit a support request",
    intro: "This form creates a ticket just like it does for other signed-in users.",
    steps: ["Write a short title and describe what is happening.", "The service classifies and analyzes the request after submission.", "Follow the ticket in your dashboard; your worker queue remains scoped to your department."],
    action: { label: "Back to dashboard", href: "/dashboard" },
  } : {
    title: "Create a support ticket",
    intro: "Tell the service desk what you need. AI triage routes the request to a department.",
    steps: ["Enter a clear title and describe the symptoms or request.", "Submit once; analysis assigns a department and priority.", "Open the ticket preview later to see progress and suggested troubleshooting."],
    action: { label: "My tickets", href: "/dashboard" },
  };
  if (path.startsWith("/dashboard/tickets/")) return role === "worker" ? {
    title: "Work this ticket",
    intro: "This preview shows the request, AI analysis, assignment, and current status.",
    steps: ["Review the full request and troubleshooting context.", "Use the status menu to claim a received ticket, move it in progress, or mark your assigned work done.", "Status changes are recorded in ticket history."],
  } : {
    title: "Track your ticket",
    intro: "Use this view to understand the request and check what the support team has done.",
    steps: ["Read the current status and assigned worker.", "Review AI suggestions and the resolution note when available.", "Use the Jira link to view the linked issue if one exists."],
    action: { label: "Back to tickets", href: "/dashboard" },
  };
  if (path === "/dashboard") return role === "worker" ? {
    title: "Your worker dashboard",
    intro: "This is your department's active queue and your personal resolution activity.",
    steps: ["Review the resolved-ticket chart and current issue count.", "Open a received ticket to review it and claim it.", "Update your assigned ticket to in progress or done from its preview."],
    action: { label: "View current issues", href: "/dashboard#current-issues" },
  } : {
    title: "Your support dashboard",
    intro: "Use this page to submit requests and follow their progress.",
    steps: ["See your current and completed ticket totals.", "Select a ticket card to preview its details and AI suggestions.", "Create a ticket when you need help from an engineering support team."],
    action: { label: "Create a ticket", href: "/dashboard/tickets/new" },
  };
  if (path === "/admin") return {
    title: "Admin overview",
    intro: "This view summarizes workload across all support departments.",
    steps: ["Compare each department's worker count and ticket totals.", "Open a department to see its workers and ticket queues.", "Ticket previews are read-only for admins."],
    action: { label: "Browse departments", href: "/department" },
  };
  if (path.startsWith("/incidents")) return role === "admin" ? {
    title: "Incident response",
    intro: "Incidents group correlated monitoring alerts and linked tickets. Refresh the page to load changes; live updates can be enabled after the Socket.IO dependencies are installed.",
    steps: ["Review the alert timeline, affected service, severity, and linked support tickets.", "Run an AI investigation to summarize related ticket evidence and likely causes.", "Approve a runbook request. Safe evidence review runs automatically; manual checklists require findings before completion.", "Change incident status as investigation progresses and recovery is confirmed."],
    action: { label: "Open admin overview", href: "/admin" },
  } : {
    title: "Department incidents",
    intro: "This view shows incidents routed to your department and their linked support tickets.",
    steps: ["Review correlated alerts and the linked ticket context.", "Run an evidence based AI investigation when you need a summary.", "Request an approved runbook and record manual findings after approval.", "Update incident status as your team investigates or confirms recovery."],
    action: { label: "Open dashboard", href: "/dashboard" },
  };
  if (path.startsWith("/admin/")) return {
    title: "Department ticket queue",
    intro: "Review the worker leaderboard and all tickets routed to this department.",
    steps: ["Workers are ranked by resolved ticket count.", "Open any issue card for a read-only ticket preview.", "Use the admin overview link to switch departments."],
    action: { label: "Admin overview", href: "/admin" },
  };
  if (path === "/department") return {
    title: "Department directory",
    intro: "Choose a support team to inspect worker performance and its ticket queue.",
    steps: ["Open a department card to view its worker leaderboard.", "Workers are ranked by resolved tickets.", "Use the department issue link to inspect its ticket queue."],
    action: { label: "Admin overview", href: "/admin" },
  };
  if (path.startsWith("/department/")) return {
    title: "Worker leaderboard",
    intro: "Review the selected department's workload and resolution counts.",
    steps: ["Compare current and resolved tickets by worker.", "The list is sorted by resolved ticket count.", "Open department issues to see the read-only ticket queue."],
    action: { label: "All departments", href: "/department" },
  };
  return {
    title: "Page guide",
    intro: "Here are the main things you can do in this part of the workspace.",
    steps: role === "admin"
      ? ["Use the admin and department pages to review workload.", "Open ticket cards to preview details.", "Use the dashboard for your own requests."]
      : role === "worker"
        ? ["Open tickets in your assigned department.", "Review the AI context before taking action.", "Update ticket status from its preview."]
        : ["Use the dashboard to manage your requests.", "Open a ticket card to preview details.", "Ask the support assistant for help."],
  };
}

export default function PageGuide() {
  const pathname = usePathname();
  const { user, isLoaded } = useUser();
  const role = typeof user?.publicMetadata?.role === "string" ? user.publicMetadata.role : "user";
  const displayRole = user ? role : "guest";
  const guide = useMemo(() => guideFor(pathname, displayRole), [pathname, displayRole]);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isLoaded) return;
    setIsOpen(false);
    const key = `frigga-guide-seen:${displayRole}:${pathname}`;
    try {
      if (!window.sessionStorage.getItem(key)) {
        window.sessionStorage.setItem(key, "1");
        const timer = window.setTimeout(() => setIsOpen(true), 450);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // The launcher remains available if browser storage is disabled.
    }
  }, [displayRole, isLoaded, pathname]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setIsOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  if (!isLoaded) return null;

  return <>
    <button
      type="button"
      aria-label="Open page guide"
      onClick={() => setIsOpen(true)}
      className="guide-launcher fixed bottom-5 left-5 z-[80] flex items-center gap-2.5 rounded-full border border-cyan-200/30 bg-[#101826]/95 px-3.5 py-2.5 text-sm font-semibold text-white shadow-[0_0_28px_rgba(45,212,191,0.25)] backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-cyan-100/60 hover:shadow-[0_0_36px_rgba(45,212,191,0.4)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-200"
    >
      <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-cyan-300 to-blue-500 text-slate-950"><Compass size={18} /><span className="guide-launcher-ping absolute inset-0 rounded-full border border-cyan-100/70" /></span>
      <span>Guide</span>
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,0.9)]" />
    </button>

    {isOpen && <div className="fixed inset-0 z-[120] flex items-end justify-start bg-black/60 p-4 pb-20 backdrop-blur-sm sm:items-center sm:justify-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="page-guide-title" className="app-panel relative w-full max-w-lg overflow-hidden rounded-3xl border border-cyan-200/15 p-5 shadow-[0_28px_100px_rgba(0,0,0,0.6)] sm:p-7">
        <div className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-cyan-400/10 blur-[70px]" />
        <div className="relative">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-100/15 bg-cyan-300/10 text-cyan-100"><BookOpenCheck size={21} /></span><div><div className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-200">Quick guide · {displayRole}</div><h2 id="page-guide-title" className="mt-1 text-xl font-bold text-white sm:text-2xl">{guide.title}</h2></div></div>
            <button type="button" onClick={() => setIsOpen(false)} aria-label="Close guide" className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/10"><X size={18} /></button>
          </div>
          <p className="mb-5 text-sm leading-6 text-slate-300">{guide.intro}</p>
          <ol className="space-y-3">
            {guide.steps.map((step, index) => <li key={step} className="flex gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025] p-3.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cyan-300/10 text-[11px] font-bold text-cyan-100">{index + 1}</span><span className="pt-0.5 text-sm leading-5 text-slate-300">{step}</span></li>)}
          </ol>
          <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/[0.07] pt-5"><span className="text-xs text-slate-500">You can reopen this guide from the glowing icon.</span>{guide.action && <Link href={guide.action.href} onClick={() => setIsOpen(false)} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-300 to-blue-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:brightness-110">{guide.action.label}<ArrowRight size={15} /></Link>}</div>
        </div>
      </section>
    </div>}
  </>;
}
