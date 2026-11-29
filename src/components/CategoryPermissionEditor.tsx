import React from 'react';
import { Edit3, Eye, Lock } from 'lucide-react';
import {
  ADMIN_CATEGORY_PERMISSION_TREE,
  getCategoryHeaderAccess,
  getEffectiveAccess,
} from '../data/eventDefaults';
import {
  AccessLevel,
  CategoryAccessKey,
  CategoryAccessMap,
} from '../types/event';

interface CategoryPermissionEditorProps {
  value: CategoryAccessMap;
  onChange: (next: CategoryAccessMap) => void;
  disabled?: boolean;
}

const ACCESS_OPTIONS: {
  id: AccessLevel;
  label: string;
  activeClass: string;
}[] = [
  {
    id: 'none',
    label: 'Off',
    activeClass: 'bg-neutral-700 text-white border-neutral-500',
  },
  {
    id: 'view',
    label: 'View Only',
    activeClass: 'bg-amber-500 text-neutral-950 border-amber-400 font-bold',
  },
  {
    id: 'edit',
    label: 'Edit',
    activeClass: 'bg-emerald-500 text-neutral-950 border-emerald-400 font-bold',
  },
];

export const CategoryPermissionEditor: React.FC<
  CategoryPermissionEditorProps
> = ({ value, onChange, disabled = false }) => {
  const handleSetCategoryLevel = (
    catId: CategoryAccessKey,
    subIds: CategoryAccessKey[] | undefined,
    level: AccessLevel
  ) => {
    if (disabled) return;
    const next: CategoryAccessMap = {
      ...value,
      [catId]: level,
    };
    if (subIds) {
      for (const subId of subIds) {
        next[subId] = level;
      }
    }
    onChange(next);
  };

  const handleSetSubcategoryLevel = (
    catId: CategoryAccessKey,
    subIds: CategoryAccessKey[],
    subId: CategoryAccessKey,
    level: AccessLevel
  ) => {
    if (disabled) return;
    const next: CategoryAccessMap = {
      ...value,
      [subId]: level,
    };
    const subLevels = subIds.map((id) =>
      id === subId ? level : getEffectiveAccess(next, id, catId)
    );
    if (subLevels.some((l) => l === 'edit')) {
      next[catId] = 'edit';
    } else if (subLevels.some((l) => l === 'view')) {
      next[catId] = 'view';
    } else {
      next[catId] = 'none';
    }
    onChange(next);
  };

  const renderToggle = (
    currentLevel: AccessLevel,
    onSelect: (lvl: AccessLevel) => void,
    isMixed = false
  ) => (
    <div className="ios-segmented inline-flex items-center p-0.5 rounded-full shrink-0">
      {ACCESS_OPTIONS.map((opt) => {
        const isActive = !isMixed && currentLevel === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(opt.id)}
            className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-all ${
              disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer active:scale-[0.97]'
            } ${
              isActive
                ? opt.activeClass
                : 'text-white/60 hover:text-white'
            }`}
          >
            {opt.id === 'view' && <Eye className="h-3 w-3" />}
            {opt.id === 'edit' && <Edit3 className="h-3 w-3" />}
            {opt.id === 'none' && <Lock className="h-3 w-3 opacity-70" />}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-3">
      {ADMIN_CATEGORY_PERMISSION_TREE.map((cat) => {
        const subIds = cat.subcategories?.map((s) => s.id);
        const headerLevel = getCategoryHeaderAccess(value, cat);
        const subLevels = cat.subcategories?.map((s) =>
          getEffectiveAccess(value, s.id, cat.id)
        );
        const isMixed =
          Boolean(subLevels && subLevels.length > 0) &&
          new Set(subLevels).size > 1;

        return (
          <div
            key={cat.id}
            className={`rounded-[16px] border transition-colors overflow-hidden ${
              headerLevel === 'edit'
                ? 'bg-[#30D158]/[0.07] border-[#30D158]/30'
                : headerLevel === 'view'
                ? 'bg-[#FF9F0A]/[0.07] border-[#FF9F0A]/30'
                : 'bg-white/[0.03] border-white/10'
            }`}
          >
            <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs sm:text-sm font-semibold text-white">
                    {cat.label}
                  </span>
                  {isMixed && (
                    <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-semibold text-[#FFD60A]">
                      Custom Subcategories
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-white/55 mt-0.5">
                  {cat.description}
                </p>
              </div>

              {renderToggle(
                headerLevel,
                (lvl) => handleSetCategoryLevel(cat.id, subIds, lvl),
                isMixed
              )}
            </div>

            {cat.subcategories && cat.subcategories.length > 0 && (
              <div className="border-t border-white/10 bg-black/20 divide-y divide-white/[0.07]">
                {cat.subcategories.map((sub) => {
                  const subLevel = getEffectiveAccess(value, sub.id, cat.id);
                  return (
                    <div
                      key={sub.id}
                      className="pl-5 pr-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-medium text-white/85 block">
                          ↳ {sub.label}
                        </span>
                        <span className="text-[11px] text-white/55 block">
                          {sub.description}
                        </span>
                      </div>

                      {renderToggle(subLevel, (lvl) =>
                        handleSetSubcategoryLevel(cat.id, subIds!, sub.id, lvl)
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
