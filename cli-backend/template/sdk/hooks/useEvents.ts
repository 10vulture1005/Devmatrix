import { useEffect, useState } from "react";
import config from "@/castkit.config";

export function useEvents(eventType: string) {
  const [events, setEvents] = useState<any[]>([]);

  useEffect(() => {
    // Basic polling mechanism stub for events
    // Front-end developers can replace this with Websockets or SSE
    const interval = setInterval(async () => {
      try {
        console.debug(`[Events] Polling for ${eventType}...`);
        /*
        const res = await fetch(`${config.backendUrl}/api/events?type=${eventType}`);
        if(res.ok) {
           const newEvents = await res.json();
           setEvents(prev => [...prev, ...newEvents]);
        }
        */
      } catch (err) {
        console.error("Polling error", err);
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [eventType]);

  return { events };
}
