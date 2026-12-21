"use client";

import { useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

type SocketLike = { on: (event: string, listener: (detail: unknown) => void) => void; disconnect: () => void };

export default function RealtimeBridge() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let cancelled = false;
    let socket: SocketLike | undefined;
    void getToken().then(async (token) => {
      if (cancelled || !token) return;
      const url = process.env.NEXT_PUBLIC_REALTIME_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
      const clientModuleName = "socket.io-client";
      const { io } = await import(clientModuleName);
      if (cancelled) return;
      const connectedSocket: SocketLike = io(url, { transports: ["websocket", "polling"], auth: { token }, reconnection: true, reconnectionDelayMax: 10000 });
      socket = connectedSocket;
      for (const event of ["ticket:updated", "incident:updated"]) connectedSocket.on(event, (detail: unknown) => {
        window.dispatchEvent(new CustomEvent(`frigga:${event}`, { detail }));
        router.refresh();
      });
    }).catch((error) => console.warn("Real-time connection unavailable:", error));
    return () => { cancelled = true; socket?.disconnect(); };
  }, [getToken, isLoaded, isSignedIn, router]);
  return null;
}
