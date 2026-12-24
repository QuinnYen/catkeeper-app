// 開機畫面的畫面本體（不依賴語言字典，I18nProvider 在字典還沒到時也能用）。結構與樣式（public/boot.css 的 .boot）和 index.html 的開機畫面完全一致，
// React 接手時畫面不會跳動；logo 是不透明版（原圖右半邊半透明，放在深色底會變褐色）。
import { CAT_LOGO_SOLID } from '../utils/brand'

export const BootView = ({ name, tagline }: { name: string; tagline: string }) => (
  <div className="boot">
    <img src={CAT_LOGO_SOLID} alt={name} width="60" height="60" />
    <div className="boot-name">{name}</div>
    <div className="boot-tag">{tagline}</div>
    <div className="boot-bar"><i /></div>
  </div>
)
