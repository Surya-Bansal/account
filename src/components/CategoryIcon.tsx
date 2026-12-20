import {
  Armchair, Baby, BedDouble, Bike, BookOpen, Briefcase, Bus, Car, Cat, Church, CircleParking, Clapperboard, Drama, Dices, Dog, Dumbbell,
  FileText, Flame, Fuel, Gift, GraduationCap, Hammer, HandCoins, HeartHandshake, HeartPulse, Home, Landmark, Leaf, Milestone, Music,
  Pill, Pizza, Plane, Scissors, ShieldCheck, ShoppingCart, Shirt, Ship, Smartphone, Sparkles, Stethoscope, Tag, Tent, Trophy,
  Tv, Utensils, WashingMachine, Wifi, Wrench, Zap, type LucideIcon,
} from 'lucide-react'
import { categoryDef, type CategoryIconName } from '../lib/categories'

const ICONS: Record<CategoryIconName, LucideIcon> = {
  Tag, Utensils, ShoppingCart, Home, Zap, Armchair, Car, Landmark, Flame, WashingMachine, Hammer, Wrench, Baby, Dog, Cat, Leaf, Pizza,
  Clapperboard, Music, Trophy, Drama, Tent, Dices, Plane, Ship, Fuel, ShieldCheck, CircleParking, Milestone, FileText, Bus, Bike, Tv,
  Smartphone, Wifi, Shirt, Gift, GraduationCap, BookOpen, HeartPulse, Stethoscope, Pill, Dumbbell, Scissors, HeartHandshake, Church,
  Briefcase, Sparkles, HandCoins, BedDouble,
}

const SIZES = { sm: ['h-8 w-8 rounded-lg', 15], md: ['h-10 w-10 rounded-xl', 18], lg: ['h-12 w-12 rounded-2xl', 22] } as const

/**
 * Coloured tile with the category's icon, used in expense lists and charts. A category of the
 * household's own, or one being created, can pass its icon and colour directly.
 */
export function CategoryIcon({
  category,
  size = 'md',
  className = '',
  icon,
  color,
}: {
  category?: string | null
  size?: keyof typeof SIZES
  className?: string
  /** Shown instead of the category's own icon. */
  icon?: CategoryIconName
  /** Shown instead of the category's own colour. */
  color?: string
}) {
  const def = categoryDef(category)
  const Icon = ICONS[icon ?? def.icon] ?? Tag
  const [box, glyph] = SIZES[size]
  return (
    <span className={`inline-flex shrink-0 items-center justify-center text-white ${box} ${className}`} style={{ backgroundColor: color ?? def.color }} aria-hidden="true">
      <Icon size={glyph} strokeWidth={2.2} />
    </span>
  )
}
