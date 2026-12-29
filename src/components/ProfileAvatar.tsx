import { useEffect, useState } from "react";
import { apiRequest } from "@/api/kairos-client";

export default function ProfileAvatar({ name, className = "size-9", textClassName = "text-xs" }: { name?: string | null; className?: string; textClassName?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await apiRequest<{ data_url: string | null }>("/profile-picture");
        if (active) setSrc(result.data_url);
      } catch {
        if (active) setSrc(null);
      }
    };
    void load();
    const refresh = () => void load();
    window.addEventListener("kairos-profile-picture-updated", refresh);
    return () => {
      active = false;
      window.removeEventListener("kairos-profile-picture-updated", refresh);
    };
  }, []);
  const initials = (name || "Student").trim().split(/\\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "ST";
  return src
    ? <img src={src} alt={name ? `${name} profile picture` : "Profile picture"} className={`${className} rounded-full object-cover`} />
    : <span aria-label={name || "Account"} className={`${className} flex shrink-0 items-center justify-center rounded-lg bg-slate-900 font-semibold text-white ${textClassName}`}>{initials}</span>;
}
