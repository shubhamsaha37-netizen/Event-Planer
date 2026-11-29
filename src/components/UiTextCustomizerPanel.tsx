import React, { useMemo, useState } from 'react';
import { RotateCcw, Search, Sparkles, Type } from 'lucide-react';
import {
  DEFAULT_UI_TEXTS,
  UI_TEXT_CATALOG,
  UI_TEXT_GROUPS,
  UiTextGroupId,
} from '../data/uiTextCatalog';
import { EventConfig } from '../types/event';

interface UiTextCustomizerPanelProps {
  event: EventConfig;
  onUpdateEvent: (updater: (prev: EventConfig) => EventConfig) => void;
}

export const UiTextCustomizerPanel: React.FC<UiTextCustomizerPanelProps> = ({
  event,
  onUpdateEvent,
}) => {
  const [activeGroup, setActiveGroup] = useState<'all' | UiTextGroupId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyModified, setOnlyModified] = useState(false);

  const customMap = event.uiTexts || {};

  const modifiedCount = useMemo(() => {
    let count = 0;
    for (const def of UI_TEXT_CATALOG) {
      const val = customMap[def.key];
      if (typeof val === 'string' && val.trim() !== '' && val !== def.defaultValue) {
        count += 1;
      }
    }
    return count;
  }, [customMap]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return UI_TEXT_CATALOG.filter((item) => {
      if (activeGroup !== 'all' && item.group !== activeGroup) return false;
      const current = customMap[item.key] ?? '';
      const isModified =
        typeof current === 'string' &&
        current.trim() !== '' &&
        current !== item.defaultValue;
      if (onlyModified && !isModified) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q) ||
        item.defaultValue.toLowerCase().includes(q) ||
        current.toLowerCase().includes(q)
      );
    });
  }, [activeGroup, searchQuery, onlyModified, customMap]);

  const handleUpdateText = (key: string, nextValue: string) => {
    onUpdateEvent((prev) => {
      const nextTexts = { ...(prev.uiTexts || {}) };
      if (!nextValue) {
        delete nextTexts[key];
      } else {
        nextTexts[key] = nextValue;
      }
      return {
        ...prev,
        uiTexts: nextTexts,
      };
    });
  };

  const handleResetSingle = (key: string) => {
    onUpdateEvent((prev) => {
      const nextTexts = { ...(prev.uiTexts || {}) };
      delete nextTexts[key];
      return {
        ...prev,
        uiTexts: nextTexts,
      };
    });
  };

  const handleResetGroup = (groupId: UiTextGroupId) => {
    onUpdateEvent((prev) => {
      const nextTexts = { ...(prev.uiTexts || {}) };
      for (const def of UI_TEXT_CATALOG) {
        if (def.group === groupId) {
          delete nextTexts[def.key];
        }
      }
      return {
        ...prev,
        uiTexts: nextTexts,
      };
    });
  };

  const handleResetAll = () => {
    onUpdateEvent((prev) => ({
      ...prev,
      uiTexts: {},
    }));
  };

  const getGroupCount = (groupId: UiTextGroupId) =>
    UI_TEXT_CATALOG.filter((i) => i.group === groupId).length;

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* Header Banner */}
      <div className="ios-glass-subcard rounded-[20px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Type className="h-4 w-4 text-[#389BFF]" />
              <span>Complete UI Text &amp; Labels Customizer</span>
            </h3>
            <span className="px-2.5 py-0.5 rounded-full bg-[#389BFF]/18 border border-[#389BFF]/35 text-[10px] font-semibold text-[#64B5F6]">
              {UI_TEXT_CATALOG.length} Fields Editable
            </span>
            {modifiedCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#30D158]/20 border border-[#30D158]/40 text-[10px] font-semibold text-[#30D158]">
                {modifiedCount} Customized
              </span>
            )}
          </div>
          <p className="text-xs text-white/65">
            Change any heading, button, form question (#1–#10), placeholder, payment notice, pass portal text, login label, or PDF caption across the entire website. Changes apply live for everyone.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {modifiedCount > 0 && (
            <button
              type="button"
              onClick={handleResetAll}
              className="min-h-[38px] px-3.5 py-1.5 rounded-full border border-[#FF453A]/35 bg-[#FF453A]/15 hover:bg-[#FF453A]/25 text-xs font-semibold text-[#FF6961] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset All ({modifiedCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Modified Filter */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search any UI text, label, button, or key..."
            className="ios-input w-full min-h-[42px] pl-10 pr-4 text-xs sm:text-sm"
          />
        </div>

        <button
          type="button"
          onClick={() => setOnlyModified((v) => !v)}
          className={`min-h-[42px] px-4 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
            onlyModified
              ? 'bg-[#30D158]/20 border-[#30D158] text-[#30D158]'
              : 'bg-white/[0.05] border-white/15 text-white/75 hover:bg-white/[0.1]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Customized Only ({modifiedCount})</span>
        </button>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveGroup('all')}
          className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
            activeGroup === 'all'
              ? 'bg-[#389BFF] border-[#389BFF] text-neutral-950'
              : 'bg-white/[0.05] border-white/15 text-white/75 hover:bg-white/[0.1]'
          }`}
        >
          All ({UI_TEXT_CATALOG.length})
        </button>
        {UI_TEXT_GROUPS.map((grp) => (
          <button
            key={grp.id}
            type="button"
            onClick={() => setActiveGroup(grp.id)}
            className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
              activeGroup === grp.id
                ? 'bg-[#389BFF] border-[#389BFF] text-neutral-950'
                : 'bg-white/[0.05] border-white/15 text-white/75 hover:bg-white/[0.1]'
            }`}
          >
            {grp.label} ({getGroupCount(grp.id)})
          </button>
        ))}
      </div>

      {/* Quick Group Reset Bar when viewing a specific category */}
      {activeGroup !== 'all' && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-[16px] bg-white/[0.04] border border-white/10">
          <p className="text-[11px] text-white/65">
            {UI_TEXT_GROUPS.find((g) => g.id === activeGroup)?.description}
          </p>
          <button
            type="button"
            onClick={() => handleResetGroup(activeGroup)}
            className="text-[11px] font-semibold text-[#FFD60A] hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset Section</span>
          </button>
        </div>
      )}

      {/* Editable Items List */}
      {filteredItems.length === 0 ? (
        <div className="ios-glass-subcard rounded-[20px] p-8 text-center">
          <p className="text-sm text-white/65">
            No UI text items match your current filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filteredItems.map((item) => {
            const rawVal = customMap[item.key];
            const isCustomized =
              typeof rawVal === 'string' &&
              rawVal.trim() !== '' &&
              rawVal !== item.defaultValue;
            const displayValue = rawVal ?? item.defaultValue;

            return (
              <div
                key={item.key}
                className={`p-3.5 rounded-[18px] border space-y-2 transition-colors ${
                  isCustomized
                    ? 'bg-[#30D158]/[0.07] border-[#30D158]/35'
                    : 'bg-white/[0.03] border-white/12'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {item.label}
                    </p>
                    <p className="text-[10px] font-mono text-white/40 truncate">
                      {item.key}
                    </p>
                  </div>

                  {isCustomized && (
                    <button
                      type="button"
                      onClick={() => handleResetSingle(item.key)}
                      title={`Reset to default: ${DEFAULT_UI_TEXTS[item.key]}`}
                      className="px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[10px] font-semibold text-[#FFD60A] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={displayValue}
                  onChange={(e) => handleUpdateText(item.key, e.target.value)}
                  placeholder={item.defaultValue}
                  className="ios-input w-full min-h-[40px] px-3 text-xs sm:text-sm"
                />

                {isCustomized && (
                  <p className="text-[10px] text-white/50 truncate">
                    Default: {item.defaultValue}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
