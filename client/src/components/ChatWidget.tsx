"use client";

import { useState, useRef, useEffect } from "react";
import { useAuth } from "@clerk/nextjs";
import { MessageSquare, X, Send, Loader2 } from "lucide-react";

interface Message {
  role: "user" | "assistant";
  content: string;
  showTicketButton?: boolean;
}

export default function ChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: "Hi! How can I help you with your IT issues today?" }
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [remaining, setRemaining] = useState(4);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let alive = true;
    (async () => {
      try {
        const token = await getToken();
        const response = await fetch(`${backendUrl}/chat/quota`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        if (!response.ok) return;
        const quota = await response.json();
        if (alive) {
          setRemaining(quota.remaining);
          setCooldownSeconds(quota.cooldown_seconds);
        }
      } catch (error) {
        console.error("Could not load chat quota:", error);
      }
    })();
    return () => { alive = false; };
  }, [backendUrl, getToken, isLoaded, isSignedIn]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => setCooldownSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleCreateTicket = async (description: string) => {
    try {
      setIsLoading(true);
      const token = await getToken();
      const res = await fetch(`${backendUrl}/tickets/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ title: "Issue from Chat", description })
      });
      
      const data = await res.json();
      if (res.ok) {
        setMessages(prev => [...prev, { role: "assistant", content: `Your issue has been submitted to the ${data.department || 'appropriate'} department. They will look into it shortly!` }]);
      } else {
        setMessages(prev => [...prev, { role: "assistant", content: "Failed to submit the ticket." }]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMsg = input.trim();
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: userMsg }]);
    setIsLoading(true);

    try {
      const token = await getToken();
      setCooldownSeconds(20);
      setRemaining((count) => Math.max(0, count - 1));
      const res = await fetch(`${backendUrl}/chat/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ message: userMsg })
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        if (payload.code === "CHAT_DAILY_LIMIT") setRemaining(0);
        if (payload.retry_after_seconds) setCooldownSeconds(payload.retry_after_seconds);
        throw new Error(payload.error || "Failed to send message");
      }
      if (!res.body) throw new Error("No response body");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let assistantMsg = "";
      
      setMessages(prev => [...prev, { role: "assistant", content: "" }]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        const chunk = decoder.decode(value);
        assistantMsg += chunk;
        
        if (assistantMsg.includes("[ACTION:RAISE_TICKET]")) {
           const cleanMsg = assistantMsg.replace("[ACTION:RAISE_TICKET]", "");
           setMessages(prev => [
             ...prev.slice(0, -1),
             { role: "assistant", content: cleanMsg, showTicketButton: true }
           ]);
        } else {
           setMessages(prev => [
             ...prev.slice(0, -1),
             { role: "assistant", content: assistantMsg }
           ]);
        }
      }
    } catch (error) {
      console.error("Chat error:", error);
      try {
        const token = await getToken();
        const quotaResponse = await fetch(`${backendUrl}/chat/quota`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        if (quotaResponse.ok) {
          const quota = await quotaResponse.json();
          setRemaining(quota.remaining);
          setCooldownSeconds(quota.cooldown_seconds);
        }
      } catch (quotaError) {
        console.error("Could not refresh chat quota:", quotaError);
      }
      setMessages(prev => [
        ...prev,
        { role: "assistant", content: error instanceof Error ? error.message : "Sorry, I encountered an error connecting to the server." }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isLoaded || !isSignedIn) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {/* Floating Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`${
          isOpen ? 'scale-0 opacity-0' : 'scale-100 opacity-100'
        } transition-all duration-300 bg-blue-600 hover:bg-blue-700 text-white p-4 rounded-full shadow-2xl flex items-center justify-center`}
      >
        <MessageSquare size={24} />
      </button>

      {/* Chat Panel */}
      <div
        className={`${
          isOpen ? 'scale-100 opacity-100 translate-y-0' : 'scale-95 opacity-0 translate-y-10 pointer-events-none'
        } transition-all duration-300 absolute bottom-0 right-0 w-80 sm:w-96 h-[500px] max-h-[80vh] bg-black/90 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-white/10 bg-white/5">
          <h3 className="font-semibold flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            IT Support AI
          </h3>
          <button 
            onClick={() => setIsOpen(false)}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg, i) => {
            const hasTicketAction = msg.content.includes("[ACTION:RAISE_TICKET]") || msg.showTicketButton;
            const displayContent = msg.content.replace("[ACTION:RAISE_TICKET]", "").trim();
            
            return (
              <div key={i} className="flex flex-col gap-2">
                <div 
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div 
                    className={`max-w-[80%] rounded-2xl px-4 py-2 ${
                      msg.role === 'user' 
                        ? 'bg-blue-600 text-white rounded-tr-sm' 
                        : 'bg-white/10 text-gray-200 rounded-tl-sm'
                    }`}
                  >
                    {displayContent}
                  </div>
                </div>
                {hasTicketAction && msg.role === 'assistant' && (
                  <div className="flex justify-start">
                    <button
                      onClick={() => handleCreateTicket(messages.slice(0, i+1).map(m => m.content.replace("[ACTION:RAISE_TICKET]", "")).join("\n"))}
                      className="bg-blue-600 hover:bg-blue-500 text-white text-xs px-4 py-2 rounded-full shadow-lg transition-all"
                    >
                      Raise an issue to department
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-white/10 rounded-2xl rounded-tl-sm px-4 py-2 flex items-center gap-2">
                <Loader2 size={16} className="animate-spin text-gray-400" />
                <span className="text-gray-400 text-sm">Thinking...</span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input area */}
        <div className="p-4 border-t border-white/10 bg-black/50">
          <form onSubmit={sendMessage} className="relative">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={remaining === 0 ? "Daily chat limit reached" : cooldownSeconds > 0 ? `Wait ${cooldownSeconds}s before asking again` : "Ask for help or 'find my tickets'..."}
              className="w-full bg-white/5 border border-white/10 rounded-full pl-4 pr-12 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-all"
              disabled={isLoading || cooldownSeconds > 0 || remaining === 0}
            />
            <button 
              type="submit"
              disabled={!input.trim() || isLoading || cooldownSeconds > 0 || remaining === 0}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-blue-600 text-white rounded-full disabled:opacity-50 hover:bg-blue-500 transition-colors"
            >
              <Send size={14} />
            </button>
          </form>
          <div className="mt-2 text-center text-[10px] text-slate-500">{remaining} of 4 queries left today{cooldownSeconds > 0 ? ` · ${cooldownSeconds}s cooldown` : " · 20s between queries"}</div>
        </div>
      </div>
    </div>
  );
}
