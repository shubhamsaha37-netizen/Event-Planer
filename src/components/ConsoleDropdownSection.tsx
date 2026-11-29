import React from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';

export interface SettingsCategoryItem {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  iconToneClassName?: string;
  badge?: string;
  badgeToneClassName?: string;
  content: React.ReactNode;
}

export interface SettingsCategoryGroup {
  id: string;
  heading: string;
  hint?: string;
  items: SettingsCategoryItem[];
}

interface SettingsCategoryNavigatorProps {
  categories?: SettingsCategoryItem[];
  groups?: SettingsCategoryGroup[];
  activeCategoryId: string | null;
  onSelectCategory: (id: string | null) => void;
  listHeading?: string;
  backLabel?: string;
  nested?: boolean;
  hideActiveHeader?: boolean;
}

export const SettingsCategoryNavigator: React.FC<
  SettingsCategoryNavigatorProps
> = ({
  categories = [],
  groups,
  activeCategoryId,
  onSelectCategory,
  listHeading = 'Settings & Controls',
  backLabel = 'Back',
  nested = false,
  hideActiveHeader = false,
}) => {
  const effectiveGroups: SettingsCategoryGroup[] =
    groups && groups.length > 0
      ? groups
      : [
          {
            id: 'default',
            heading: listHeading,
            hint: 'Tap to open',
            items: categories,
          },
        ];

  const allItems = effectiveGroups.flatMap((g) => g.items);
  const activeCategory = activeCategoryId
    ? allItems.find((cat) => cat.id === activeCategoryId) || null
    : null;

  const renderRows = (items: SettingsCategoryItem[]) => (
    <div className="ios-glass-card rounded-[24px] divide-y divide-white/[0.08] overflow-hidden">
      {items.map((cat) => (
        <button
          key={cat.id}
          type="button"
          onClick={() => onSelectCategory(cat.id)}
          className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3.5 text-left hover:bg-white/[0.06] active:bg-white/[0.1] transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`h-10 w-10 rounded-[11px] border flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] ${
                cat.iconToneClassName ||
                'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]'
              }`}
            >
              {cat.icon}
            </div>

            <div className="min-w-0">
              <h2 className="font-display text-[15px] sm:text-base font-semibold text-white truncate">
                {cat.title}
              </h2>
              <p className="text-xs sm:text-[13px] text-white/60 mt-0.5 truncate">
                {cat.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cat.badge && (
              <span
                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap tabular-nums ${
                  cat.badgeToneClassName ||
                  'bg-white/[0.09] border-white/15 text-white/85'
                }`}
              >
                {cat.badge}
              </span>
            )}
            <ChevronRight className="h-4 w-4 text-white/40 group-hover:text-white/80 group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>
        </button>
      ))}
    </div>
  );

  if (activeCategory) {
    const inner = (
      <div className={nested ? 'settings-slide-in' : undefined}>
        {!hideActiveHeader && (
          <div className="px-4 sm:px-6 py-3.5 rounded-t-[26px] border-b border-white/12 bg-white/[0.04] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => onSelectCategory(null)}
                aria-label={`Back to ${backLabel}`}
                className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-white/[0.1] hover:bg-white/[0.18] active:scale-[0.96] border border-white/15 text-[13px] font-semibold text-[#389BFF] inline-flex items-center gap-1 shrink-0 transition-all cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{backLabel}</span>
              </button>

              <div
                className={`h-10 w-10 rounded-[12px] border flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] ${
                  activeCategory.iconToneClassName ||
                  'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]'
                }`}
              >
                {activeCategory.icon}
              </div>

              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
                  {activeCategory.title}
                </h2>
                <p className="text-xs text-white/60 truncate">
                  {activeCategory.subtitle}
                </p>
              </div>
            </div>
          </div>
        )}

        <div>{activeCategory.content}</div>
      </div>
    );

    if (nested) {
      return inner;
    }

    return (
      <section
        key={activeCategory.id}
        className="settings-slide-in ios-glass-card rounded-[26px]"
      >
        {inner}
      </section>
    );
  }

  return (
    <div
      key="category-list"
      className={`settings-slide-back space-y-5 ${
        nested ? 'p-4 sm:p-6' : ''
      }`}
    >
      {effectiveGroups.map((group, groupIdx) => (
        <div key={group.id} className="space-y-2">
          <div className="px-2 flex items-center justify-between gap-2">
            <p className="text-[12px] font-semibold uppercase tracking-[0.07em] text-white/55">
              {group.heading}
            </p>
            {(group.hint || groupIdx === 0) && (
              <span className="text-[11px] text-white/40">
                {group.hint || 'Tap to open'}
              </span>
            )}
          </div>
          {renderRows(group.items)}
        </div>
      ))}
    </div>
  );
};
