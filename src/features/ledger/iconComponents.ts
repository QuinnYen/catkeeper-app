// 圖示 key → lucide 元件。只靜態 import 精選的那幾個（不要整包 lucide，會讓 bundle 變大）；key 清單在 iconKeys.ts。
import {
  Utensils, Coffee, Bus, Car, Bed, House, ShoppingBag, ShoppingBasket, Gamepad2, Ticket,
  HeartPulse, PawPrint, Wallet, Gift, TrendingUp, Banknote, Landmark, CreditCard, Smartphone, Tag,
} from 'lucide-react'

export const ICON_COMPONENTS = {
  utensils: Utensils, coffee: Coffee, bus: Bus, car: Car, bed: Bed, house: House, 'shopping-bag': ShoppingBag, 'shopping-basket': ShoppingBasket, 'gamepad-2': Gamepad2, ticket: Ticket,
  'heart-pulse': HeartPulse, 'paw-print': PawPrint, wallet: Wallet, gift: Gift, 'trending-up': TrendingUp, banknote: Banknote, landmark: Landmark, 'credit-card': CreditCard, smartphone: Smartphone, tag: Tag,
}
