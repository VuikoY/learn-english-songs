"use client";

import { useEffect, useRef } from "react";
import posthog from "posthog-js";
import { useAuthState } from "@/context/AuthContext";

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://eu.i.posthog.com";

export default function PostHogProvider() {
  const { userId, loading } = useAuthState();
  const initialized = useRef(false);
  const identifiedUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!posthogKey || initialized.current) return;

    posthog.init(posthogKey, {
      api_host: posthogHost,
      capture_pageview: true,
      autocapture: true,
      session_recording: {
        maskAllInputs: false,
        maskInputOptions: {
          password: true,
          email: true,
        },
      },
    });
    initialized.current = true;
  }, []);

  useEffect(() => {
    if (!posthogKey || !initialized.current || loading) return;

    if (userId) {
      if (identifiedUserId.current !== userId) posthog.identify(userId);
    } else if (identifiedUserId.current) {
      posthog.reset();
    }

    identifiedUserId.current = userId;
  }, [loading, userId]);

  return null;
}
