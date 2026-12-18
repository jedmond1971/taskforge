"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { markAllNotificationsRead } from "./actions";

export function MarkAllReadButton({ unread }: { unread: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending || unread === 0}
      onClick={() =>
        startTransition(async () => {
          try {
            await markAllNotificationsRead();
            // The bell's unread badge listens for this (see NotificationBell).
            window.dispatchEvent(new Event("jedforge:notifications-read"));
            router.refresh();
          } catch {
            toast.error("Could not mark notifications as read");
          }
        })
      }
    >
      <CheckCheck className="w-4 h-4" />
      Mark all read
    </Button>
  );
}
