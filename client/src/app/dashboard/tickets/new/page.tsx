"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Sparkles } from "lucide-react";
import Link from "next/link";

export default function NewTicketPage() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [department, setDepartment] = useState("network");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  
  const { getToken } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      setError("Please fill out both fields.");
      return;
    }
    
    setIsSubmitting(true);
    setError("");
    
    try {
      const token = await getToken();
      const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
      
      const res = await fetch(`${backendUrl}/tickets/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ title, description })
      });
      
      if (!res.ok) {
        throw new Error("Failed to create ticket");
      }
      
      const data = await res.json();
      router.push(`/dashboard/tickets/${data.ticket_id}`);
      router.refresh();
    } catch (err: any) {
      setError(err.message || "An error occurred");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-8">
        <Link href="/dashboard" className="mb-5 inline-flex items-center gap-2 text-sm text-gray-400 transition hover:text-white">
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-200"><Sparkles size={14} /> AI assisted support</div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Submit a request</h1>
        <p className="mt-2 text-gray-400">Describe your issue in natural language. Our AI will analyze it.</p>
      </div>
      
      <form onSubmit={handleSubmit} className="app-panel space-y-6 rounded-3xl p-6 sm:p-8">
        {error && (
          <div className="p-4 bg-red-500/20 border border-red-500/50 rounded-lg text-red-200 text-sm">
            {error}
          </div>
        )}
        
        <div>
          <label htmlFor="title" className="block text-sm font-medium text-gray-300 mb-2">
            Summary / Title
          </label>
          <input
            id="title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="app-input w-full rounded-xl px-4 py-3 text-white placeholder-gray-500 transition-all"
            placeholder="e.g. Can't connect to the VPN"
            disabled={isSubmitting}
          />
        </div>
        
        <div>
          <label htmlFor="department" className="block text-sm font-medium text-gray-300 mb-2">
            Department
          </label>
          <select
            id="department"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="app-input w-full rounded-xl px-4 py-3 text-white transition-all"
            disabled={isSubmitting}
          >
            <option value="network">Network (12)</option>
            <option value="identity">Identity (4)</option>
            <option value="endpoint">Endpoint (45)</option>
            <option value="business-apps">Business Apps (8)</option>
          </select>
          <p className="text-gray-400 text-xs mt-2">
            The number represents the number of issues in that department.
          </p>
        </div>
        
        <div>
          <label htmlFor="description" className="block text-sm font-medium text-gray-300 mb-2">
            Detailed Description
          </label>
          <textarea
            id="description"
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="app-input w-full resize-none rounded-xl px-4 py-3 text-white placeholder-gray-500 transition-all"
            placeholder="Please describe what you were trying to do, what happened, and any error messages."
            disabled={isSubmitting}
          />
        </div>
        
        <div className="flex justify-end pt-4">
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 px-6 py-3 font-semibold text-white shadow-lg shadow-indigo-950/40 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="animate-spin" size={20} />
                Submitting & Analyzing...
              </>
            ) : (
              'Submit Request'
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
