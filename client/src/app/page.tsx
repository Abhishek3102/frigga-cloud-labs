import Navbar from "@/components/Navbar";
import Reveal from "@/components/Reveal";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bot,
  BrainCircuit,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Cloud,
  Cpu,
  Database,
  GitBranch,
  Headphones,
  Layers3,
  LockKeyhole,
  MessageSquareText,
  Network,
  Search,
  ShieldCheck,
  Sparkles,
  TicketCheck,
  Workflow,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { currentUser } from "@clerk/nextjs/server";

const capabilities = [
  {
    icon: Bot,
    title: "AI agent",
    eyebrow: "Understand & resolve",
    color: "from-cyan-400/20 to-blue-500/5 text-cyan-200",
    points: ["Semantic knowledge search", "Suggested resolutions", "Conversational support"],
  },
  {
    icon: Workflow,
    title: "Connected workflows",
    eyebrow: "Move work forward",
    color: "from-violet-400/20 to-fuchsia-500/5 text-violet-200",
    points: ["Jira issue sync", "Department routing", "Approval-ready handoffs"],
  },
  {
    icon: Database,
    title: "Service foundation",
    eyebrow: "Built for operations",
    color: "from-emerald-400/20 to-teal-500/5 text-emerald-200",
    points: ["MongoDB ticket records", "Atlas Vector Search", "Redis response caching"],
  },
  {
    icon: BarChart3,
    title: "Operational insight",
    eyebrow: "See what is changing",
    color: "from-amber-400/20 to-orange-500/5 text-amber-200",
    points: ["Department workload", "Resolution tracking", "Ticket priority signals"],
  },
];

export default async function Home() {
  const user = await currentUser();
  const signedIn = Boolean(user);
  const appHref = signedIn ? "/dashboard" : "/sign-in";

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-[#090B10] text-white selection:bg-violet-400/30">
      <Navbar />

      {/* Video hero stays as the first-screen backdrop. */}
      <section className="relative isolate flex min-h-[100svh] w-full flex-col items-center justify-center overflow-hidden px-4 pb-8 pt-20 text-center sm:px-6 lg:px-8">
        <video
          src="/frigga_video.mp4"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-0 block h-[100svh] w-full object-cover object-center"
        />
        <div className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-b from-[#090B10]/25 via-[#090B10]/15 to-[#090B10]/70" />

        <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col items-center px-5 py-8 sm:px-10 sm:py-12">
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 shadow-lg shadow-black/20 backdrop-blur-md">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            <span className="text-xs font-medium text-gray-100">v2.0 is now live</span>
          </div>

          <h1 className="mb-8 text-5xl font-extrabold leading-tight tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)] md:text-7xl">
            <span className="block text-gray-100">Engineering Operations,</span>
            <span className="block bg-gradient-to-r from-[#8B7CF6] via-blue-400 to-cyan-400 bg-clip-text pb-2 text-transparent">
              Intelligently Orchestrated.
            </span>
          </h1>

          <p className="mb-8 max-w-2xl text-lg text-gray-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)] md:text-xl">
            One platform to diagnose, prioritize, route and resolve engineering support requests. Powered by AI agents, organizational knowledge and connected workflows.
          </p>

          <div className="mb-10 flex flex-wrap justify-center gap-2">
            {[
              { icon: Sparkles, label: "AI-powered triage" },
              { icon: Search, label: "Knowledge-grounded resolution" },
              { icon: GitBranch, label: "Jira synchronization" },
            ].map(({ icon: Icon, label }) => (
              <span key={label} className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-gray-100 backdrop-blur-md">
                <Icon size={13} className="text-cyan-200" /> {label}
              </span>
            ))}
          </div>

          <div className="mb-10 flex flex-col gap-4 sm:flex-row">
            <Link href={appHref} className="flex items-center justify-center gap-2 rounded-full border border-white/20 bg-[#8B7CF6]/90 px-8 py-3 font-semibold text-white shadow-lg shadow-[#8B7CF6]/30 backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-[#7C6CE8]">
              Explore Platform <ChevronRight size={18} />
            </Link>
            <Link href={signedIn ? "#product-preview" : "/sign-in"} className="rounded-full border border-white/20 bg-white/10 px-8 py-3 font-semibold text-white backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-white/20">
              View Live Demo
            </Link>
          </div>
          <a href="#platform-story" className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.22em] text-white/65 transition hover:text-white">
            See the workflow <ArrowDown size={14} className="animate-bounce" />
          </a>
        </div>
      </section>

      {/* Capability snapshot */}
      <section id="platform-story" className="relative isolate overflow-hidden px-4 pb-20 pt-16 sm:px-6 lg:px-8 lg:pb-24 lg:pt-24">
        <div className="glow-orb pointer-events-none absolute -left-40 top-12 -z-10 h-96 w-96 rounded-full bg-blue-600/10 blur-[110px]" />
        <div className="glow-orb pointer-events-none absolute -right-40 top-80 -z-10 h-96 w-96 rounded-full bg-violet-500/10 blur-[110px]" />
        <div className="mx-auto max-w-7xl">
          <Reveal className="mb-5 flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-[0.24em] text-cyan-200">
            <span className="h-px w-8 bg-cyan-300/60" /> One service desk, connected <span className="h-px w-8 bg-cyan-300/60" />
          </Reveal>
          <div className="mb-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { image: "/images/departments.jpg", alt: "Support specialist wearing a headset at a computer", value: "4", label: "Support departments", tint: "text-cyan-200", track: "from-cyan-400/15" },
              { image: "/images/search-pipelines.jpg", alt: "Abstract network of connected data and screens", value: "2", label: "Search pipelines", tint: "text-violet-200", track: "from-violet-400/15" },
              { image: "/images/ai-stages.jpg", alt: "Developer workspace with code displayed across screens", value: "3", label: "AI processing stages", tint: "text-emerald-200", track: "from-emerald-400/15" },
              { image: "/images/jira-sync.jpg", alt: "Colleagues collaborating around a laptop", value: "Jira", label: "Bidirectional sync", tint: "text-blue-200", track: "from-blue-400/15" },
            ].map(({ image, alt, value, label, tint, track }, index) => (
              <Reveal key={label} delay={index * 80}>
                <div className={`group relative h-full overflow-hidden rounded-2xl border border-white/[0.09] bg-gradient-to-br ${track} to-[#11151e] p-3 transition duration-300 hover:-translate-y-1 hover:border-white/20 hover:shadow-[0_20px_60px_rgba(10,20,50,0.25)] sm:p-3.5`}>
                  <div className="relative mb-4 h-36 overflow-hidden rounded-xl border border-white/[0.08] sm:h-40">
                    <img src={image} alt={alt} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#080b12]/75 via-[#080b12]/5 to-[#080b12]/10" />
                    <ArrowUpRight size={17} className="absolute right-3 top-3 text-white/70 drop-shadow transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </div>
                  <div className="flex min-h-14 items-center gap-3 px-2 pb-1">
                    <div className={`shrink-0 text-3xl font-bold tracking-tight ${tint}`}>{value}</div>
                    <div className="text-sm font-semibold uppercase leading-snug tracking-[0.11em] text-slate-300 sm:text-base">{label}</div>
                  </div>
                  <div className="absolute bottom-0 left-0 h-px w-0 bg-gradient-to-r from-cyan-300/70 to-violet-400/70 transition-all duration-500 group-hover:w-full" />
                </div>
              </Reveal>
            ))}
          </div>

          <div id="product-preview" className="grid items-center gap-8 xl:grid-cols-[0.76fr_1.24fr] xl:gap-14">
            <Reveal className="space-y-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-violet-300/15 bg-violet-300/[0.06] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-violet-200">
                <span className="flow-pulse h-2 w-2 rounded-full bg-emerald-300" /> From request to resolution
              </div>
              <div>
                <h2 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-5xl">Every issue gets a <span className="bg-gradient-to-r from-cyan-300 via-blue-400 to-violet-400 bg-clip-text text-transparent">clear next step.</span></h2>
                <p className="mt-5 max-w-xl text-base leading-7 text-slate-400 sm:text-lg">Frigga understands the request, finds useful context, and sends the work to the right team with the details already attached.</p>
              </div>
              <div className="space-y-3">
                {[
                  { icon: MessageSquareText, title: "Listen", detail: "Capture the issue in plain language.", tint: "text-blue-200 bg-blue-400/10" },
                  { icon: BrainCircuit, title: "Investigate", detail: "Classify, prioritize, and search knowledge.", tint: "text-violet-200 bg-violet-400/10" },
                  { icon: Network, title: "Route", detail: "Give the right support team the full context.", tint: "text-emerald-200 bg-emerald-400/10" },
                ].map(({ icon: Icon, title, detail }, index) => (
                  <div key={title} className="group flex items-center gap-4 rounded-2xl border border-transparent px-3 py-3 transition hover:border-white/[0.08] hover:bg-white/[0.025]">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.035] text-cyan-200"><Icon size={18} /></span>
                    <div className="min-w-0"><div className="flex items-center gap-2 text-sm font-semibold text-slate-100"><span className="text-xs font-mono text-slate-600">0{index + 1}</span>{title}</div><div className="mt-1 text-sm text-slate-500">{detail}</div></div>
                    <ArrowRight size={16} className="ml-auto shrink-0 text-slate-700 transition group-hover:translate-x-1 group-hover:text-cyan-200" />
                  </div>
                ))}
              </div>
            </Reveal>

            <Reveal delay={120}>
              <div className="feature-visual relative overflow-hidden rounded-[1.75rem] border border-white/[0.12] bg-[#0c1018]/90 p-4 shadow-[0_30px_100px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:p-6">
                <div className="pointer-events-none absolute -right-20 -top-32 h-72 w-72 rounded-full bg-blue-500/10 blur-[80px]" />
                <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                  <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-blue-500/10 text-cyan-200"><Sparkles size={18} /></span><div><div className="text-sm font-semibold">AI triage workspace</div><div className="mt-0.5 text-[11px] text-slate-500">A sample support request</div></div></div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/15 bg-emerald-300/[0.07] px-2.5 py-1 text-[11px] font-medium text-emerald-200"><span className="flow-pulse h-1.5 w-1.5 rounded-full bg-emerald-300" /> Analysis complete</span>
                </div>

                <div className="relative mt-5 grid gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-stretch">
                  <div className="min-h-40 rounded-2xl border border-white/[0.08] bg-[#111722] p-4">
                    <div className="mb-4 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500"><span>Incoming issue</span><MessageSquareText size={15} className="text-blue-300" /></div>
                    <p className="text-sm leading-6 text-slate-200">“My VPN keeps disconnecting during video calls.”</p>
                    <div className="mt-4 flex items-center gap-2 text-[11px] text-amber-200"><CircleDot size={13} /> Network access</div>
                  </div>

                  <div className="hidden items-center justify-center text-cyan-300/60 md:flex"><div className="relative h-px w-5 bg-gradient-to-r from-cyan-300/20 to-cyan-300/80"><span className="flow-pulse absolute -right-0.5 -top-1 h-2 w-2 rounded-full bg-cyan-200" /></div></div>

                  <div className="min-h-40 rounded-2xl border border-violet-300/15 bg-gradient-to-br from-violet-400/[0.08] to-[#111722] p-4">
                    <div className="mb-4 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500"><span>AI investigation</span><BrainCircuit size={15} className="text-violet-200" /></div>
                    <div className="space-y-2.5 text-xs"><div className="flex justify-between gap-2 text-slate-400"><span>Department</span><span className="font-medium text-cyan-200">Network</span></div><div className="flex justify-between gap-2 text-slate-400"><span>Priority</span><span className="rounded bg-amber-300/10 px-1.5 text-amber-200">P2</span></div><div className="flex justify-between gap-2 text-slate-400"><span>Knowledge</span><span className="text-emerald-200">2 sources</span></div></div>
                    <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full w-[82%] rounded-full bg-gradient-to-r from-violet-400 to-cyan-300" /></div>
                  </div>

                  <div className="hidden items-center justify-center text-emerald-300/60 md:flex"><div className="relative h-px w-5 bg-gradient-to-r from-violet-300/30 to-emerald-300/80"><span className="flow-pulse absolute -right-0.5 -top-1 h-2 w-2 rounded-full bg-emerald-200" /></div></div>

                  <div className="min-h-40 rounded-2xl border border-emerald-300/15 bg-gradient-to-br from-emerald-400/[0.07] to-[#111722] p-4">
                    <div className="mb-4 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500"><span>Team handoff</span><TicketCheck size={15} className="text-emerald-200" /></div>
                    <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-400/10 text-blue-200"><Network size={15} /></span><div><div className="text-xs font-semibold">Network support</div><div className="mt-0.5 text-[10px] text-slate-500">Context attached</div></div></div>
                    <div className="mt-4 flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/20 px-2.5 py-2 text-[10px] text-slate-400"><span className="font-semibold text-blue-200">Jira</span><span className="h-3 w-px bg-white/10" /> Issue synchronized <Check size={12} className="ml-auto text-emerald-300" /></div>
                  </div>
                </div>

                <div className="relative mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/[0.06] bg-black/20 p-3 text-center">
                  {["Intent detected", "Priority assigned", "Team notified"].map((item, index) => <div key={item} className="flex items-center justify-center gap-1.5 text-[10px] text-slate-500 sm:text-[11px]"><span className={`h-1.5 w-1.5 rounded-full ${index === 2 ? "bg-emerald-300" : "bg-cyan-300"}`} />{item}</div>)}
                </div>
              </div>
            </Reveal>
          </div>

          <Reveal className="mt-16 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-5 sm:mt-20 sm:px-8">
            <div className="mb-4 text-center text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-600">Connected to the tools behind your service desk</div>
            <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4 text-sm font-semibold text-slate-400 sm:gap-x-14">
              <span className="inline-flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/15 text-blue-200"><GitBranch size={15} /></span>Jira</span>
              <span className="inline-flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-200"><Sparkles size={15} /></span>Gemini AI</span>
              <span className="inline-flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-200"><Database size={15} /></span>MongoDB</span>
              <span className="inline-flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-200"><Layers3 size={15} /></span>Atlas Vector Search</span>
              <span className="inline-flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/10 text-violet-200"><Zap size={15} /></span>Upstash Redis</span>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Platform story */}
      <section className="relative isolate overflow-hidden border-y border-white/[0.045] bg-[#0b0e15] py-20 sm:py-28">
        <div className="pointer-events-none absolute inset-0 -z-10 opacity-[0.12] [background-image:linear-gradient(rgba(148,163,184,0.16)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.16)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:linear-gradient(to_bottom,transparent,black_20%,black_80%,transparent)]" />
        <div className="glow-orb pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[34rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-600/[0.08] blur-[120px]" />
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[0.82fr_1.18fr] lg:px-8">
          <Reveal>
            <div className="mb-5 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-violet-200"><span className="h-px w-8 bg-violet-300/70" /> Less swivel-chair work</div>
            <h2 className="text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl">Support should feel like a <span className="bg-gradient-to-r from-cyan-300 via-blue-400 to-violet-400 bg-clip-text text-transparent">system,</span> not a maze.</h2>
            <p className="mt-6 max-w-xl text-base leading-7 text-slate-400 sm:text-lg">Bring conversations, engineering knowledge, department queues and Jira updates into one visible flow. People know what happens next, and teams keep the context they need.</p>
            <Link href={appHref} className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-cyan-200 transition hover:text-white">See the workspace <ArrowRight size={16} /></Link>
          </Reveal>

          <Reveal delay={120}>
            <div className="relative rounded-[1.75rem] border border-white/[0.1] bg-gradient-to-br from-[#151b27] via-[#10141c] to-[#0b0d13] p-5 shadow-[0_30px_100px_rgba(0,0,0,0.3)] sm:p-7">
              <div className="mb-7 flex items-center justify-between"><div><div className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Service signal</div><div className="mt-1 text-lg font-semibold">Requests, moving forward</div></div><span className="flex items-center gap-2 rounded-full border border-emerald-300/15 bg-emerald-300/[0.06] px-3 py-1.5 text-xs text-emerald-200"><Activity size={14} /> Live flow</span></div>
              <div className="grid grid-cols-3 gap-2 sm:gap-4">
                {[
                  { icon: MessageSquareText, label: "Intake", count: "01", tone: "text-blue-200" },
                  { icon: BrainCircuit, label: "Triage", count: "02", tone: "text-violet-200" },
                  { icon: Headphones, label: "Resolution", count: "03", tone: "text-emerald-200" },
                ].map(({ icon: Icon, label, count, tone }, index) => (
                  <div key={label} className="relative rounded-2xl border border-white/[0.08] bg-black/20 p-3 sm:p-5">
                    <div className="mb-5 flex items-center justify-between"><span className={`flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] ${tone}`}><Icon size={18} /></span><span className="font-mono text-[10px] text-slate-600">{count}</span></div>
                    <div className="text-xs font-semibold text-slate-200 sm:text-sm">{label}</div>
                    <div className="mt-2 flex items-end gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /><span className="text-[9px] text-slate-500">Connected</span></div>
                    {index < 2 && <div className="flow-pulse absolute -right-1.5 top-1/2 z-10 hidden h-3 w-3 rounded-full border-2 border-[#121720] bg-cyan-200 sm:block" />}
                  </div>
                ))}
              </div>
              <div className="mt-5 flex h-28 items-end gap-1.5 overflow-hidden rounded-2xl border border-white/[0.06] bg-black/20 px-4 pb-3 pt-5 sm:h-36 sm:gap-2">
                {[32, 52, 41, 68, 47, 82, 58, 74, 39, 62, 90, 54, 71, 44, 78, 61, 86, 50, 66, 37, 73, 56, 93, 48, 69, 42, 81, 59, 75, 46, 88, 62, 72, 51, 96, 64].map((height, index) => (
                  <span key={`${height}-${index}`} className="signal-bar min-w-1 flex-1 rounded-t-sm bg-gradient-to-t from-blue-500/25 via-violet-400/65 to-cyan-200/90" style={{ height: `${height}%`, animationDelay: `${index * -0.09}s` }} />
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between text-[10px] text-slate-600"><span>Request flow</span><span>Illustrative activity</span></div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Product features */}
      <section className="relative z-10 py-20 sm:py-28">
        <div className="mx-auto max-w-7xl space-y-16 px-4 sm:px-6 lg:space-y-24 lg:px-8">
          <Reveal className="mx-auto max-w-3xl text-center">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-300/15 bg-cyan-300/[0.05] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200"><Sparkles size={14} /> A calmer way to get help</div>
            <h2 className="text-3xl font-bold tracking-tight sm:text-5xl">Fast for employees. <span className="text-slate-500">Clear for engineers.</span></h2>
          </Reveal>

          <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
            <Reveal className="order-2 lg:order-1">
              <div className="feature-visual relative overflow-hidden rounded-[1.7rem] border border-white/[0.1] bg-[#0c1017] p-4 shadow-2xl sm:p-6">
                <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-blue-500/10 blur-[80px]" />
                <div className="relative mb-5 flex items-center justify-between border-b border-white/[0.07] pb-4"><div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-400/10 text-blue-200"><MessageSquareText size={16} /></span><span className="text-sm font-semibold">Frigga assistant</span></div><span className="text-[10px] text-slate-500">SAMPLE CONVERSATION</span></div>
                <div className="relative space-y-3 font-mono text-[11px] leading-5 sm:text-xs">
                  <div className="max-w-[84%] rounded-2xl rounded-tl-sm border border-white/[0.06] bg-white/[0.04] p-3 text-slate-300">I cannot access the staging database.</div>
                  <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-sm border border-blue-300/10 bg-blue-500/[0.08] p-3 text-blue-100">I found your access is missing from the developer group. I can route this for approval.</div>
                  <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-sm border border-emerald-300/10 bg-emerald-500/[0.06] p-3 text-emerald-100"><span className="mb-1 inline-flex items-center gap-1.5 text-[10px] text-emerald-300"><CheckCircle2 size={12} /> Context captured</span><br />Your request is ready for the access team.</div>
                </div>
                <div className="relative mt-5 flex items-center gap-2 rounded-xl border border-white/[0.07] bg-black/20 px-3 py-2.5 text-xs text-slate-600"><span>Describe an issue…</span><span className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg bg-violet-400/20 text-violet-100"><ArrowUpRight size={15} /></span></div>
              </div>
            </Reveal>
            <Reveal className="order-1 lg:order-2" delay={100}>
              <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-blue-200"><MessageSquareText size={16} /> Conversational support</div>
              <h3 className="text-3xl font-bold leading-tight sm:text-4xl">Start with the problem. Skip the form maze.</h3>
              <p className="mt-5 text-base leading-7 text-slate-400">Employees can explain what is wrong in everyday language. The assistant gathers context, searches relevant knowledge, and gives the request a useful route.</p>
              <div className="mt-7 grid gap-3 sm:grid-cols-2">
                {["Understands technical language", "Keeps context across messages", "Surfaces relevant knowledge", "Escalates with details attached"].map((item) => <div key={item} className="flex items-start gap-2.5 text-sm text-slate-300"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-300" />{item}</div>)}
              </div>
            </Reveal>
          </div>

          <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
            <Reveal>
              <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-violet-200"><Network size={16} /> Intelligent routing</div>
              <h3 className="text-3xl font-bold leading-tight sm:text-4xl">Give every ticket the right owner and priority.</h3>
              <p className="mt-5 text-base leading-7 text-slate-400">AI classification turns incoming requests into organized work. Engineers see department, urgency and Jira sync status without losing the original report.</p>
              <div className="mt-7 flex flex-wrap gap-2">
                {["Identity", "Network", "Endpoint", "Business apps"].map((team, index) => <span key={team} className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-medium ${index === 1 ? "border-cyan-300/20 bg-cyan-300/[0.08] text-cyan-100" : "border-white/[0.08] bg-white/[0.03] text-slate-400"}`}><span className={`h-1.5 w-1.5 rounded-full ${index === 1 ? "bg-cyan-200" : "bg-slate-600"}`} />{team}</span>)}
              </div>
            </Reveal>
            <Reveal delay={100}>
              <div className="feature-visual relative overflow-hidden rounded-[1.7rem] border border-white/[0.1] bg-[#0d1119] p-4 shadow-2xl sm:p-6">
                <div className="mb-5 flex items-center justify-between"><div><div className="text-sm font-semibold">Incoming queue</div><div className="mt-1 text-[11px] text-slate-500">Sample tickets · auto-triage active</div></div><span className="inline-flex items-center gap-1.5 rounded-full border border-violet-300/15 bg-violet-300/[0.06] px-2.5 py-1 text-[10px] font-medium text-violet-200"><Zap size={12} /> AI routing</span></div>
                <div className="space-y-2.5">
                  {[
                    { id: "IT-4092", title: "VPN connection dropping", team: "Network", priority: "High", color: "text-cyan-200 bg-cyan-300/10", width: "w-[82%]" },
                    { id: "IT-4093", title: "CRM workspace access", team: "Business apps", priority: "Medium", color: "text-violet-200 bg-violet-300/10", width: "w-[58%]" },
                    { id: "IT-4094", title: "Laptop update stalled", team: "Endpoint", priority: "Low", color: "text-emerald-200 bg-emerald-300/10", width: "w-[36%]" },
                  ].map((ticket, index) => (
                    <div key={ticket.id} className="group rounded-xl border border-white/[0.06] bg-white/[0.025] p-3 transition hover:border-white/[0.14] hover:bg-white/[0.04]">
                      <div className="flex items-center gap-3"><span className="font-mono text-[10px] text-slate-600">{ticket.id}</span><span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-200">{ticket.title}</span><span className={`rounded-md px-2 py-1 text-[9px] ${ticket.color}`}>{ticket.team}</span><span className={`hidden rounded-md px-2 py-1 text-[9px] sm:inline ${ticket.priority === "High" ? "bg-rose-400/10 text-rose-200" : "bg-white/[0.05] text-slate-400"}`}>{ticket.priority}</span></div>
                      <div className="ml-[3.7rem] mt-2.5 h-0.5 rounded-full bg-white/[0.04]"><div className={`h-full rounded-full bg-gradient-to-r from-blue-400/70 to-violet-300/70 ${ticket.width}`} style={{ animationDelay: `${index * 160}ms` }} /></div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-300/10 bg-emerald-300/[0.04] px-3 py-2.5 text-[11px] text-slate-400"><ShieldCheck size={15} className="text-emerald-200" /> Every handoff carries the request context forward.</div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Core capabilities */}
      <section className="relative isolate overflow-hidden border-t border-white/[0.05] bg-[#0b0e14] py-20 sm:py-28">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_50%_0%,rgba(59,130,246,0.11),transparent_48%)]" />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal className="mb-12 flex flex-col justify-between gap-5 sm:mb-16 sm:flex-row sm:items-end">
            <div className="max-w-2xl"><div className="mb-4 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-cyan-200"><span className="h-px w-8 bg-cyan-300/70" /> Core capabilities</div><h2 className="text-3xl font-bold tracking-tight sm:text-5xl">One connected layer for <span className="text-slate-500">service operations.</span></h2></div>
            <p className="max-w-md text-sm leading-6 text-slate-400 sm:text-base">From an employee’s first message to the final ticket update, keep the work visible, connected and moving.</p>
          </Reveal>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {capabilities.map(({ icon: Icon, title, eyebrow, color, points }, index) => (
              <Reveal key={title} delay={index * 80}>
                <article className="group relative h-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#10141c] p-5 transition duration-300 hover:-translate-y-1 hover:border-white/[0.18] hover:bg-[#131925] sm:p-6">
                  <div className={`pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-gradient-to-br ${color.split(" ")[0]} to-transparent opacity-40 blur-3xl transition group-hover:opacity-80`} />
                  <div className="relative mb-8 flex items-start justify-between"><span className={`flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-gradient-to-br ${color}`}><Icon size={22} /></span><span className="font-mono text-[10px] text-slate-700">0{index + 1}</span></div>
                  <div className="relative mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">{eyebrow}</div>
                  <h3 className="relative mb-5 text-xl font-semibold">{title}</h3>
                  <ul className="relative space-y-3 border-t border-white/[0.07] pt-4">
                    {points.map((point) => <li key={point} className="flex items-center gap-2 text-xs text-slate-400"><span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/[0.04] text-emerald-200"><Check size={10} /></span>{point}</li>)}
                  </ul>
                  <div className="relative mt-6 flex h-1 gap-1 overflow-hidden rounded-full bg-white/[0.04]"><span className="w-1/3 rounded-full bg-gradient-to-r from-blue-400/60 to-cyan-200/80 transition-all duration-500 group-hover:w-2/3" /><span className="w-1/5 rounded-full bg-violet-300/30" /></div>
                </article>
              </Reveal>
            ))}
          </div>

          <Reveal className="mt-8 grid gap-4 rounded-2xl border border-white/[0.07] bg-gradient-to-r from-blue-500/[0.06] via-white/[0.02] to-violet-500/[0.06] p-5 sm:grid-cols-[auto_1fr_auto] sm:items-center sm:p-6">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-200/10 bg-cyan-300/[0.07] text-cyan-200"><LockKeyhole size={20} /></span>
            <div><div className="text-sm font-semibold">A clear path through support</div><div className="mt-1 text-xs leading-5 text-slate-400">Requests, assignments and status changes stay connected across the service desk and Jira.</div></div>
            <Link href={appHref} className="inline-flex items-center gap-2 text-sm font-semibold text-cyan-200 transition hover:text-white">Explore the workspace <ArrowRight size={16} /></Link>
          </Reveal>
        </div>
      </section>

      {/* Giant CTA Section */}
      <section className="relative z-10 px-4 py-24">
        <div className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl border border-white/20 bg-gradient-to-br from-blue-900 via-purple-900 to-[#0a0a0a] p-8 text-center shadow-2xl sm:p-12">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-cyan-400/15 blur-[90px]" />
          <div className="pointer-events-none absolute -bottom-32 -left-20 h-80 w-80 rounded-full bg-violet-500/20 blur-[90px]" />
          <Reveal className="relative z-10">
            <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-cyan-100"><Cloud size={22} /></div>
            <h2 className="mb-5 text-3xl font-bold text-white sm:text-5xl">Ready to transform your IT desk?</h2>
            <p className="mx-auto mb-8 max-w-2xl text-base leading-7 text-blue-100/80 sm:text-lg">Give every request a smarter route, a clearer owner and a faster path to resolution.</p>
            <Link href={appHref} className="inline-flex items-center gap-2 rounded-full bg-white px-8 py-3.5 text-sm font-bold text-slate-950 transition hover:-translate-y-0.5 hover:bg-cyan-100">Start with Frigga <ArrowRight size={16} /></Link>
          </Reveal>
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/10 bg-black pt-14 pb-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-8 border-b border-white/[0.07] pb-10 md:grid-cols-4">
            <div className="col-span-2 md:col-span-1">
              <div className="mb-4 flex items-center gap-2"><img src="/logo.png" alt="" className="h-10 w-14 shrink-0 object-contain" /><span className="bg-gradient-to-r from-blue-400 to-emerald-400 bg-clip-text text-lg font-bold text-transparent">Frigga Cloud Labs</span></div>
              <p className="max-w-xs text-sm leading-6 text-slate-500">Next-generation IT service automation, powered by generative AI.</p>
            </div>
            {[{ title: "Product", links: ["Features", "Integrations", "Platform"] }, { title: "Resources", links: ["Documentation", "API reference", "Community"] }, { title: "Company", links: ["About", "Careers", "Contact"] }].map((group) => (
              <div key={group.title}><h3 className="mb-4 text-sm font-semibold text-slate-200">{group.title}</h3><ul className="space-y-3">{group.links.map((item) => <li key={item}><Link href={appHref} className="text-sm text-slate-500 transition hover:text-white">{item}</Link></li>)}</ul></div>
            ))}
          </div>
          <div className="flex flex-col gap-3 pt-6 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between"><span>© 2026 Frigga Cloud Labs. All rights reserved.</span><div className="flex gap-5"><Link href={appHref} className="transition hover:text-slate-300">Privacy</Link><Link href={appHref} className="transition hover:text-slate-300">Terms</Link></div></div>
        </div>
      </footer>
    </main>
  );
}
