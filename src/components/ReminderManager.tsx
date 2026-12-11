"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

interface ReminderConfig {
  enabled: boolean;
  morning_time: string;
  midday_time: string;
  evening_time: string;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return -1;
  return h * 60 + m;
}

export function ReminderManager() {
  const pathname = usePathname();
  const configRef = useRef<ReminderConfig | null>(null);

  useEffect(() => {
    if (pathname.startsWith("/login") || pathname.startsWith("/register")) {
      return;
    }

    let cancelled = false;

    const loadConfig = async () => {
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data.user?.preferences?.reminders) {
          configRef.current = data.user.preferences.reminders;
        }
      } catch {
        // Ignore network errors for background reminder polling
      }
    };

    const fireNotification = async (title: string, body: string, tag: string) => {
      if (
        typeof window === "undefined" ||
        !("Notification" in window) ||
        Notification.permission !== "granted"
      ) {
        return;
      }

      const options: NotificationOptions = {
        body,
        tag,
        icon: "/icons/icon-192.svg",
        dir: "rtl",
        lang: "fa",
      };

      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg) {
          await reg.showNotification(title, options);
          return;
        }
      } catch {
        // Fallback below
      }
      new Notification(title, options);
    };

    const checkReminders = () => {
      const cfg = configRef.current;
      if (!cfg?.enabled) return;

      const now = new Date();
      const todayKey = now.toISOString().slice(0, 10);
      const nowMinutes = now.getHours() * 60 + now.getMinutes();

      const slots = [
        {
          key: "morning",
          time: cfg.morning_time,
          title: "☀️ وقت چک‌این صبحگاهی!",
          body: "با ۳ سوال کوتاه، برنامه واقع‌بینانه امروزت را بر اساس انرژیت بچینیم.",
        },
        {
          key: "midday",
          time: cfg.midday_time,
          title: "⚡ پیگیری نیمروز",
          body: "امروز تا الان چطور پیش رفته؟ اگر برنامه‌ات به هم خورده از همین لحظه دوباره می‌چینیم.",
        },
        {
          key: "evening",
          time: cfg.evening_time,
          title: "🌙 وقت جمع‌بندی شبانه",
          body: "۲ دقیقه مرور امروز تا الگوهای مهمت در حافظه ذخیره شوند و فردا سبک‌تر شروع شود.",
        },
      ];

      for (const slot of slots) {
        const target = parseMinutes(slot.time);
        if (target < 0) continue;
        const diff = nowMinutes - target;
        if (diff >= 0 && diff <= 20) {
          const storageKey = `planner_reminded_${todayKey}_${slot.key}`;
          if (!localStorage.getItem(storageKey)) {
            localStorage.setItem(storageKey, "1");
            void fireNotification(slot.title, slot.body, storageKey);
          }
        }
      }
    };

    void loadConfig().then(checkReminders);
    const interval = setInterval(checkReminders, 60_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void loadConfig().then(checkReminders);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pathname]);

  return null;
}
