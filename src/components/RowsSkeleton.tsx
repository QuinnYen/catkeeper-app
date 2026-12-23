// 列表載入中的骨架：幾列灰色閃爍方塊，高度與間距要和實際列一致，資料到了才不會跳動。
// 各頁傳入自己那一列的高度（px）；樣式沿用 index.css 的 .cs-sk（含 reduced-motion）。
interface Props { rows: number; height: number; gap?: number }

const RowsSkeleton = ({ rows, height, gap = 8 }: Props) => (
  <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap }}>
    {Array.from({ length: rows }, (_, i) => (
      <span key={i} className="cs-sk" style={{ width: '100%', height, margin: 0, borderRadius: 6 }} />
    ))}
  </div>
)

export default RowsSkeleton
