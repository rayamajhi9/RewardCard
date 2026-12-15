"use client";

import { useEffect } from "react";
import { markInboxRead } from "../actions";

// Opening the inbox marks everything read; the dots stay for this visit.
export default function MarkRead({ slug, unread }: { slug: string; unread: number }) {
  useEffect(() => {
    if (unread > 0) markInboxRead(slug).catch(() => {});
  }, [slug, unread]);
  return null;
}
