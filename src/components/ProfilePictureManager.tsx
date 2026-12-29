import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { apiRequest } from "@/api/kairos-client";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

export default function ProfilePictureManager({ compact = false }: { compact?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const upload = async (file?: File) => {
    if (!file) return;
    if (!TYPES.includes(file.type) || file.size === 0 || file.size > MAX_BYTES) {
      setError("Choose a JPG, PNG, or WebP image under 5 MiB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      await apiRequest("/profile-picture", { method: "PUT", body });
      window.dispatchEvent(new Event("kairos-profile-picture-updated"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save profile picture.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await apiRequest("/profile-picture", { method: "DELETE" });
      window.dispatchEvent(new Event("kairos-profile-picture-updated"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove profile picture.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={compact ? "flex flex-wrap items-center gap-2" : "flex flex-col gap-2"}>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Choose profile picture" onChange={(event) => void upload(event.target.files?.[0])} />
      <div className="flex items-center gap-2">
        <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-white/50 bg-white/30 px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:bg-white/50 disabled:opacity-50">
          <Camera className="size-3.5" />{busy ? "Saving…" : "Change DP"}
        </button>
        <button type="button" disabled={busy} onClick={() => void remove()} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] text-slate-600 hover:bg-white/40 hover:text-rose-700 disabled:opacity-50" title="Remove profile picture">
          <Trash2 className="size-3.5" />Remove
        </button>
      </div>
      {error && <p role="alert" className="text-[10px] text-rose-700">{error}</p>}
    </div>
  );
}
