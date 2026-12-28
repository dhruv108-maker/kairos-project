import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-[14px] border border-white/75 bg-white/55 px-3 py-2 text-[15px] text-slate-900 shadow-xs transition-all outline-none placeholder:text-slate-500 focus:bg-white/85 focus:border-[#007AFF] focus:ring-4 focus:ring-[#007AFF]/15 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-rose-500 aria-invalid:ring-4 aria-invalid:ring-rose-500/15",
        className
      )}
      {...props}
    />
  )
}

export { Input }
