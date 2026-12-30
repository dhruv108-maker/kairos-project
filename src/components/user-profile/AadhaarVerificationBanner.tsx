import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/api/kairos-client";

type VerificationStatusResponse = {
  status: "not_started" | "pending" | "verified" | "failed" | "expired" | "cancelled" | "review_required";
  identity_verified: boolean;
  message?: string | null;
};
type BannerCopy = { title:string; description:string; action:string };
const copy: Record<Exclude<VerificationStatusResponse["status"],"verified">,BannerCopy> = {
  not_started:{
    title:"Complete your identity verification",
    description:"Keep your Kairos profile up to date by completing optional Aadhaar identity verification. You can continue using Kairos without completing this step.",
    action:"Verify Aadhaar",
  },
  pending:{
    title:"Your identity verification is pending",
    description:"Your identity verification is pending. Check your verification status.",
    action:"Check status",
  },
  failed:{
    title:"Your verification is not complete",
    description:"Your verification is not complete. Review the status and retry if available.",
    action:"Review verification",
  },
  expired:{
    title:"Your verification is not complete",
    description:"Your verification is not complete. Review the status and retry if available.",
    action:"Review verification",
  },
  cancelled:{
    title:"Your verification is not complete",
    description:"Your verification is not complete. Review the status and retry if available.",
    action:"Review verification",
  },
  review_required:{
    title:"Your identity verification needs review",
    description:"Your identity verification requires further review. View the current status.",
    action:"View status",
  },
};

export default function AadhaarVerificationBanner() {
  const [status,setStatus]=useState<VerificationStatusResponse|null>(null);
  useEffect(()=>{
    let active=true;
    void apiRequest<VerificationStatusResponse | null>("/identity-verification/status")
      .then(result=>{if(active)setStatus(result);})
      .catch(() => {if(active)setStatus(null);});
    return()=>{active=false;};
  },[]);
  if(!status||(status.status==="verified"&&status.identity_verified))return null;
  const content=copy[status.status==="verified"?"not_started":status.status];
  return <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/70 bg-amber-50/65 px-4 py-3 text-slate-800 shadow-sm backdrop-blur-xl" aria-label="Optional Aadhaar identity verification">
    <div className="flex min-w-0 items-start gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-white/70 text-amber-700"><ShieldCheck className="size-4"/></span>
      <div><p className="text-sm font-semibold">{content.title}</p><p className="mt-0.5 max-w-3xl text-xs leading-5 text-slate-600">{status.message||content.description}</p></div>
    </div>
    <Link to="/student/profile" className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-amber-200 bg-white/75 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-white">{content.action}<ArrowRight className="size-3.5"/></Link>
  </section>;
}
