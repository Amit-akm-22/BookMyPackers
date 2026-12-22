import React from "react";
import {
  Briefcase,
  Building2,
  Cpu,
  Globe,
  Layers,
  ShieldCheck,
  Sparkles,
  Wrench,
  Zap,
} from "lucide-react";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Briefcase,
  Building2,
  Cpu,
  Globe,
  Layers,
  ShieldCheck,
  Sparkles,
  Wrench,
  Zap,
};

export function ServiceIcon({
  name,
  className = "h-5 w-5",
}: {
  name?: string | null;
  className?: string;
}) {
  const Icon = (name && ICON_MAP[name]) || Briefcase;
  return <Icon className={className} />;
}
