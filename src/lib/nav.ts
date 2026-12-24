import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Sparkles,
  Fingerprint,
  FolderOpen,
  Palette,
  CalendarDays,
  Megaphone,
  Image as ImageIcon,
  BarChart3,
  History,
  Settings,
  Package,
} from "lucide-react";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  description: string;
};

// Módulos principales — docs/PRODUCT_SPEC.md § 9. El orden sigue el flujo
// natural de uso: primero lo que el usuario mira todos los días (Dashboard,
// Director), después donde trabaja (Brand DNA, Content, Creative, Calendar,
// Campaigns, Media), por último lo analítico/administrativo.
export const mainNav: NavItem[] = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard, description: "Estado general y actividad reciente" },
  { title: "Director de Marketing", href: "/director", icon: Sparkles, description: "Conversación con el AI Marketing Director" },
  { title: "Brand DNA", href: "/brand-dna", icon: Fingerprint, description: "Identidad y conocimiento de la marca" },
  { title: "Catálogo", href: "/catalog", icon: Package, description: "Productos o propiedades reales de la marca" },
  { title: "Content Studio", href: "/content", icon: FolderOpen, description: "Biblioteca de publicaciones" },
  { title: "Creative Studio", href: "/creative", icon: Palette, description: "Editor de diseño y producción audiovisual" },
  { title: "Calendar", href: "/calendar", icon: CalendarDays, description: "Calendario de publicaciones" },
  { title: "Campaigns", href: "/campaigns", icon: Megaphone, description: "Campañas activas" },
  { title: "Media Library", href: "/media", icon: ImageIcon, description: "Fotos, videos, logotipos y recursos" },
  { title: "Analytics", href: "/analytics", icon: BarChart3, description: "Resultados reales de las publicaciones" },
  { title: "Activity Center", href: "/activity", icon: History, description: "Qué hizo cada agente y por qué" },
  { title: "Settings", href: "/settings", icon: Settings, description: "Usuarios, marcas, integraciones y facturación" },
];
