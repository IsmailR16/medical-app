"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { useTranslations } from "next-intl";
import { Trash2, Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

interface DeleteSessionButtonProps {
  sessionId: string;
  caseTitle: string;
  /** Called after a successful delete so a paginated client list can drop the
   *  row from its local state immediately (router.refresh() only re-renders
   *  server components, not this client list's useState-held array). */
  onDeleted?: (sessionId: string) => void;
}

export function DeleteSessionButton({
  sessionId,
  caseTitle,
  onDeleted,
}: DeleteSessionButtonProps) {
  const t = useTranslations("dashboard.deleteSession");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const inflightRef = useRef(false);

  async function handleDelete() {
    if (inflightRef.current) return;
    inflightRef.current = true;
    setDeleting(true);
    const toastId = toast.loading(t("deletingToast"));
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? t("deleteFailedError"));
      }
      toast.success(t("deletedToast"), { id: toastId });
      // Drop the row from the client list immediately; refresh() only updates
      // the server-rendered stats cards, not this list's local state.
      onDeleted?.(sessionId);
      setOpen(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("genericError"), {
        id: toastId,
      });
    } finally {
      inflightRef.current = false;
      setDeleting(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(o) => !deleting && setOpen(o)}>
      <AlertDialogTrigger asChild>
        <button
          aria-label={t("triggerLabel")}
          disabled={deleting}
          className="p-2 rounded-xl text-[#94A3B8] hover:text-rose-600 hover:bg-rose-50 transition-colors duration-200 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
        >
          {deleting ? (
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
          ) : (
            <Trash2 className="w-4 h-4" strokeWidth={1.5} />
          )}
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("dialogTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t.rich("dialogDescription", {
              caseTitle,
              strong: (chunks) => <strong>{chunks}</strong>,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              handleDelete();
            }}
            disabled={deleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {deleting ? (
              <>
                <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                {t("deleting")}
              </>
            ) : (
              t("confirm")
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
