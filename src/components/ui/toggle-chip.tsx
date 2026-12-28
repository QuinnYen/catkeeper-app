import * as React from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

// 選取式的小按鈕（月份、篩選、期間、群組選擇…）。
// 預設＝框線款：選中時主色框＋淡底；solid＝選中時整顆主色底（種類切換）。
function ToggleChip({
  active,
  solid = false,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "variant"> & { active: boolean; solid?: boolean }) {
  return (
    <Button
      type="button"
      size="sm"
      variant={solid ? (active ? "default" : "secondary") : "outline"}
      aria-pressed={active}
      className={cn(
        solid
          ? !active && "font-normal text-[var(--cs-text-sub)]"
          : active
            ? "border-primary bg-secondary font-semibold text-primary hover:bg-secondary hover:text-primary dark:border-primary dark:bg-secondary"
            : "font-normal text-[var(--cs-text-sub)]",
        className
      )}
      {...props}
    />
  )
}

// 灰底容器裡的分段按鈕（支出／收入／轉帳）：選中的是白底浮起來，沒選的透明
function SegmentButton({
  active,
  className,
  ...props
}: React.ComponentProps<"button"> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "cursor-pointer rounded-md border-0 px-2 py-[7px] text-[13.5px] outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-40",
        active
          ? "bg-card font-semibold text-[var(--cs-text)] shadow-xs"
          : "bg-transparent font-normal text-[var(--cs-text-sub)]",
        className
      )}
      {...props}
    />
  )
}

export { ToggleChip, SegmentButton }
