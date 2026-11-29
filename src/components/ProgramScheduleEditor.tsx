import React, { useState } from 'react';
import { Calendar, Clock, Plus, Trash2 } from 'lucide-react';
import { EventConfig, ScheduleSlot } from '../types/event';

interface ProgramScheduleEditorProps {
  event: EventConfig;
  readOnly?: boolean;
  onUpdateEvent: (updater: (prev: EventConfig) => EventConfig) => void;
}

export const ProgramScheduleEditor: React.FC<ProgramScheduleEditorProps> = ({
  event,
  readOnly = false,
  onUpdateEvent,
}) => {
  const [slotDate, setSlotDate] = useState('');
  const [slotTime, setSlotTime] = useState('');
  const [slotTitle, setSlotTitle] = useState('');
  const [slotStage, setSlotStage] = useState('');
  const [slotSpeaker, setSlotSpeaker] = useState('');
  const [slotError, setSlotError] = useState('');

  const handleAddSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setSlotError('');
    if (!slotTime.trim() || !slotTitle.trim()) {
      setSlotError('Please enter program time and title.');
      return;
    }

    const newSlot: ScheduleSlot = {
      id: `slot-${Date.now()}`,
      date: slotDate.trim() || undefined,
      time: slotTime.trim(),
      title: slotTitle.trim(),
      stage: slotStage.trim() || event.venue || 'Main Stage',
      speaker: slotSpeaker.trim() || 'Program Team',
    };

    onUpdateEvent((prev) => ({
      ...prev,
      schedule: [...prev.schedule, newSlot],
    }));

    setSlotDate('');
    setSlotTime('');
    setSlotTitle('');
    setSlotStage('');
    setSlotSpeaker('');
  };

  const handleUpdateSlot = (
    slotId: string,
    field: keyof ScheduleSlot,
    value: string
  ) => {
    if (readOnly) return;
    onUpdateEvent((prev) => ({
      ...prev,
      schedule: prev.schedule.map((slot) =>
        slot.id === slotId ? { ...slot, [field]: value } : slot
      ),
    }));
  };

  const handleDeleteSlot = (slotId: string) => {
    if (readOnly) return;
    onUpdateEvent((prev) => ({
      ...prev,
      schedule: prev.schedule.filter((slot) => slot.id !== slotId),
    }));
  };

  return (
    <div className="p-5 sm:p-6 space-y-6">
      {readOnly && (
        <div className="px-4 py-2.5 rounded-[16px] bg-[#FF9F0A]/12 border border-[#FF9F0A]/30 text-xs font-medium text-[#FFD60A]">
          View Only Mode — You can inspect event date, time, venue, and schedule slots.
        </div>
      )}

      {/* 01. Program Date, Time & Venue */}
      <div className="ios-glass-subcard rounded-[20px] p-5 space-y-4">
        <div>
          <h3 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#FFD60A]" />
            <span>Program Date, Time &amp; Venue</span>
          </h3>
          <p className="text-xs text-white/60 mt-1">
            Changes update immediately on the Home screen, Participant Registration page, and Digital Entry Passes.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-white/75">
              Event Date
            </span>
            <input
              type="text"
              readOnly={readOnly}
              value={event.dateLabel}
              onChange={(e) =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  dateLabel: e.target.value,
                }))
              }
              placeholder="e.g. November 28, 2026"
              className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm read-only:opacity-75"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-white/75">
              Program Time / Gates
            </span>
            <input
              type="text"
              readOnly={readOnly}
              value={event.timeLabel}
              onChange={(e) =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  timeLabel: e.target.value,
                }))
              }
              placeholder="e.g. Gates Open 09:30 AM"
              className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm read-only:opacity-75"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-white/75">Venue</span>
            <input
              type="text"
              readOnly={readOnly}
              value={event.venue}
              onChange={(e) =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  venue: e.target.value,
                }))
              }
              placeholder="e.g. Pragati Maidan, Hall 4"
              className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm read-only:opacity-75"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-white/75">City</span>
            <input
              type="text"
              readOnly={readOnly}
              value={event.city}
              onChange={(e) =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  city: e.target.value,
                }))
              }
              placeholder="e.g. New Delhi"
              className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm read-only:opacity-75"
            />
          </label>

          <label className="block sm:col-span-2 lg:col-span-4">
            <span className="text-xs font-medium text-white/75">
              Program Description
            </span>
            <input
              type="text"
              readOnly={readOnly}
              value={event.subtitle}
              onChange={(e) =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  subtitle: e.target.value,
                }))
              }
              placeholder="Short summary shown to participants"
              className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm read-only:opacity-75"
            />
          </label>
        </div>
      </div>

      {/* 02. Add Program Schedule Slot */}
      {!readOnly && (
        <form
          onSubmit={handleAddSlot}
          className="ios-glass-subcard rounded-[20px] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#30D158]" />
              <span>Add Event Schedule Item</span>
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <label className="block">
              <span className="text-xs text-white/75">Date (Optional)</span>
              <input
                type="text"
                value={slotDate}
                onChange={(e) => setSlotDate(e.target.value)}
                placeholder="e.g. Nov 28"
                className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-xs text-white/75">Time *</span>
              <input
                type="text"
                required
                value={slotTime}
                onChange={(e) => setSlotTime(e.target.value)}
                placeholder="e.g. 11:00 AM"
                className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs font-mono"
              />
            </label>

            <label className="block lg:col-span-1">
              <span className="text-xs text-white/75">Program Title *</span>
              <input
                type="text"
                required
                value={slotTitle}
                onChange={(e) => setSlotTitle(e.target.value)}
                placeholder="e.g. Opening Keynote"
                className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-xs text-white/75">Stage / Hall</span>
              <input
                type="text"
                value={slotStage}
                onChange={(e) => setSlotStage(e.target.value)}
                placeholder="e.g. Main Stage"
                className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-xs text-white/75">Speaker / Host</span>
              <input
                type="text"
                value={slotSpeaker}
                onChange={(e) => setSlotSpeaker(e.target.value)}
                placeholder="e.g. Aarav Mehta"
                className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs"
              />
            </label>
          </div>

          {slotError && (
            <p className="text-xs text-[#FF453A]" role="alert">
              {slotError}
            </p>
          )}

          <button
            type="submit"
            className="min-h-[42px] px-5 py-2 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>Add to Schedule</span>
          </button>
        </form>
      )}

      {/* 03. Existing Schedule List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <h3 className="text-sm font-semibold text-white">
            Participant Event Schedule ({event.schedule.length})
          </h3>
        </div>

        {event.schedule.length === 0 ? (
          <div className="ios-glass-subcard p-6 rounded-[20px] text-center text-xs text-white/55">
            No schedule items yet. Add a program slot above to display it for participants.
          </div>
        ) : (
          <div className="space-y-3">
            {event.schedule.map((slot, index) => (
              <div
                key={slot.id}
                className="ios-glass-subcard p-4 sm:p-5 rounded-[20px] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-[#FFD60A] font-semibold">
                    Slot #{index + 1}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSlot(slot.id)}
                      className="min-h-[34px] px-3 py-1 rounded-full bg-[#FF453A]/15 hover:bg-[#FF453A]/25 border border-[#FF453A]/30 text-xs font-semibold text-[#FF6961] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <label className="block">
                    <span className="text-[11px] text-white/60">
                      Date (Optional)
                    </span>
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={slot.date || ''}
                      onChange={(e) =>
                        handleUpdateSlot(slot.id, 'date', e.target.value)
                      }
                      placeholder={event.dateLabel}
                      className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs read-only:opacity-80"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11px] text-white/60">Time</span>
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={slot.time}
                      onChange={(e) =>
                        handleUpdateSlot(slot.id, 'time', e.target.value)
                      }
                      className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs font-mono read-only:opacity-80"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11px] text-white/60">
                      Program Title
                    </span>
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={slot.title}
                      onChange={(e) =>
                        handleUpdateSlot(slot.id, 'title', e.target.value)
                      }
                      className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs read-only:opacity-80"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11px] text-white/60">
                      Stage / Hall
                    </span>
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={slot.stage}
                      onChange={(e) =>
                        handleUpdateSlot(slot.id, 'stage', e.target.value)
                      }
                      className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs read-only:opacity-80"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11px] text-white/60">
                      Speaker / Host
                    </span>
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={slot.speaker}
                      onChange={(e) =>
                        handleUpdateSlot(slot.id, 'speaker', e.target.value)
                      }
                      className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs read-only:opacity-80"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
