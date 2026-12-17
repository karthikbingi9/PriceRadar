import type { ReactNode } from 'react';
import {
  Armchair,
  BookOpen,
  Car,
  ChefHat,
  Dumbbell,
  Footprints,
  Gamepad2,
  Gem,
  HardDrive,
  Headphones,
  Laptop,
  PackageOpen,
  Printer,
  Puzzle,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Speaker,
  Tv,
  Watch,
} from 'lucide-react';
import type { DealRecommendation, VisualKind } from '../shared/types';

export function GlassPanel({
  children,
  className = '',
  elevated = false,
}: {
  children: ReactNode;
  className?: string;
  elevated?: boolean;
}) {
  return (
    <div
      className={`${elevated ? 'liquid-glass-elevated' : 'liquid-glass'} rounded-3xl transition-colors duration-200 ${className}`}
    >
      {children}
    </div>
  );
}

export function ProductVisual({
  imageUrl,
  svgKind,
  alt,
  className = 'h-48',
}: {
  imageUrl?: string;
  svgKind: VisualKind;
  alt: string;
  className?: string;
}) {
  const renderIcon = () => {
    const cls = 'w-12 h-12 text-slate-500 dark:text-slate-400 stroke-[1.4]';
    switch (svgKind) {
      case 'smartphone':
        return <Smartphone className={cls} />;
      case 'laptop':
        return <Laptop className={cls} />;
      case 'audio':
        return <Headphones className={cls} />;
      case 'tv':
        return <Tv className={cls} />;
      case 'watch':
        return <Watch className={cls} />;
      case 'appliance':
        return <Speaker className={cls} />;
      case 'ssd':
        return <HardDrive className={cls} />;
      case 'fashion':
        return <Footprints className={cls} />;
      case 'furniture':
        return <Armchair className={cls} />;
      case 'kitchen':
        return <ChefHat className={cls} />;
      case 'beauty':
        return <Sparkles className={cls} />;
      case 'grocery':
        return <ShoppingBasket className={cls} />;
      case 'book':
        return <BookOpen className={cls} />;
      case 'gaming':
        return <Gamepad2 className={cls} />;
      case 'sports':
        return <Dumbbell className={cls} />;
      case 'automotive':
        return <Car className={cls} />;
      case 'toy':
        return <Puzzle className={cls} />;
      case 'jewellery':
        return <Gem className={cls} />;
      case 'office':
        return <Printer className={cls} />;
      default:
        return <PackageOpen className={cls} />;
    }
  };

  if (imageUrl) {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200/70 dark:border-white/10 ${className}`}
      >
        <img
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-100 via-white to-emerald-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/30 border border-slate-200/80 dark:border-white/10 flex flex-col items-center justify-center gap-2 ${className}`}
      role="img"
      aria-label={alt}
    >
      <div className="p-4 rounded-2xl bg-white/80 dark:bg-white/5 border border-slate-200/60 dark:border-white/10 shadow-sm">
        {renderIcon()}
      </div>
      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 px-3 text-center truncate max-w-full">
        {alt}
      </span>
    </div>
  );
}

export function DealScoreIndicator({
  score,
  recommendation,
}: {
  score: number;
  recommendation: DealRecommendation;
}) {
  const toneClass =
    score >= 80
      ? 'text-emerald-700 dark:text-emerald-400'
      : score >= 60
        ? 'text-slate-900 dark:text-slate-100'
        : 'text-amber-700 dark:text-amber-400';

  return (
    <div className="flex items-baseline gap-2.5">
      <span className={`font-mono-num text-lg font-semibold ${toneClass}`}>{score}/100</span>
      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
        {recommendation}
      </span>
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div className="liquid-glass rounded-3xl p-5 space-y-4 animate-pulse" aria-hidden="true">
      <div className="h-44 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
      <div className="space-y-2">
        <div className="h-3 w-24 rounded bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="h-5 w-3/4 rounded bg-slate-200/70 dark:bg-slate-800/70" />
      </div>
      <div className="h-7 w-1/2 rounded bg-slate-200/70 dark:bg-slate-800/70" />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <GlassPanel className="p-10 text-center max-w-xl mx-auto space-y-3">
      <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="text-sm text-slate-600 dark:text-slate-400">{description}</p>
      {actionLabel && onAction && (
        <div className="pt-2">
          <button
            type="button"
            onClick={onAction}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </GlassPanel>
  );
}
