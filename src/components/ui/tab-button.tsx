import * as React from "react"

import { cn } from "@/lib/utils"
import { KIND_TONE } from "@/components/ui/kind-tone"

// 底線式頁籤（設定、統計、編輯群組…）：外層自己排版，這裡只管單顆的外觀
function TabButton({
  active,
  tone,
  className,
  style,
  ...props
}: React.ComponentProps<"button"> & { active: boolean; tone?: string }) {
  const bg = active && tone ? KIND_TONE[tone] : undefined
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={cn(
        "flex-1 cursor-pointer border-0 border-b-2 bg-transparent py-2.5 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
        active
          ? "border-b-primary font-semibold text-[var(--cs-text)]"
          : "border-b-transparent font-normal text-[var(--cs-text-sub)]",
        className
      )}
      style={bg ? { ...style, background: bg } : style}
      {...props}
    />
  )
}

export { TabButton }
