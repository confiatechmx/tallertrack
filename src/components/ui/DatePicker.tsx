"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";

export interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minDate?: string;
  maxDate?: string;
  clearable?: boolean;
  variant?: "compact" | "default" | "touch";
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  ariaLabel?: string;
  align?: "left" | "right";
}

const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

const SHORT_MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

const WEEKDAYS = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sá"];

const variantStyles: Record<NonNullable<DatePickerProps["variant"]>, string> = {
  compact:
    "h-8 text-xs font-semibold px-2.5 py-1 rounded-lg gap-1.5 bg-white hover:bg-zinc-50 text-zinc-900 border border-zinc-200 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600",
  default:
    "h-10 text-sm px-3 py-2 rounded-xl gap-2 bg-white text-zinc-900 border border-zinc-200 shadow-2xs hover:border-zinc-300 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600",
  touch:
    "h-12 min-h-[48px] text-sm font-semibold px-4 py-2.5 rounded-xl gap-2.5 bg-white text-zinc-900 border border-zinc-200 shadow-xs hover:border-zinc-300 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600",
};

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseLocalYmd(ymd: string): { year: number; month: number; day: number } | null {
  if (!ymd) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function formatDisplayDate(ymd: string): string {
  const parsed = parseLocalYmd(ymd);
  if (!parsed) return ymd;
  const dd = String(parsed.day).padStart(2, "0");
  return `${dd} ${SHORT_MONTHS[parsed.month]} ${parsed.year}`;
}

export function DatePicker({
  value,
  onChange,
  placeholder = "Seleccionar fecha",
  minDate,
  maxDate,
  clearable = true,
  variant = "default",
  disabled = false,
  className = "",
  triggerClassName = "",
  ariaLabel,
  align = "left",
}: DatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  const todayYmd = useMemo(() => toLocalYmd(new Date()), []);
  const initialParsed = parseLocalYmd(value) || parseLocalYmd(todayYmd)!;

  const [viewYear, setViewYear] = useState(initialParsed.year);
  const [viewMonth, setViewMonth] = useState(initialParsed.month);
  const [menuPosition, setMenuPosition] = useState<{
    top?: number;
    bottom?: number;
    left: number;
  }>({ top: 0, left: 0 });

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const parsed = parseLocalYmd(value);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [value]);

  const updatePopoverPosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const popoverWidth = 296;
    const margin = 12;

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < 340 && spaceAbove > spaceBelow;

    let left = align === "right" ? rect.right - popoverWidth : rect.left;
    if (left + popoverWidth > viewportW - margin) {
      left = Math.max(margin, viewportW - margin - popoverWidth);
    }
    if (left < margin) {
      left = margin;
    }

    if (openUpward) {
      setMenuPosition({
        bottom: viewportH - rect.top + 6,
        left,
      });
    } else {
      setMenuPosition({
        top: rect.bottom + 6,
        left,
      });
    }
  }, [align]);

  const toggleOpen = useCallback(() => {
    if (disabled) return;
    if (!isOpen) {
      updatePopoverPosition();
      const parsed = parseLocalYmd(value) || parseLocalYmd(todayYmd)!;
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
    setIsOpen((prev) => !prev);
  }, [disabled, isOpen, updatePopoverPosition, value, todayYmd]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };

    const handleReposition = () => updatePopoverPosition();
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("scroll", handleReposition, true);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("scroll", handleReposition, true);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isOpen, updatePopoverPosition, value, todayYmd]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ ymd: string; day: number } | null> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ ymd, day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const isDateDisabled = (ymd: string) => {
    if (minDate && ymd < minDate) return true;
    if (maxDate && ymd > maxDate) return true;
    return false;
  };

  const handleSelectDate = (ymd: string) => {
    if (isDateDisabled(ymd)) return;
    onChange(ymd);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const yesterdayYmd = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toLocalYmd(d);
  }, []);

  return (
    <div ref={containerRef} className={`relative inline-block text-left ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={toggleOpen}
        aria-label={ariaLabel || placeholder}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={`w-full inline-flex items-center justify-between select-none cursor-pointer transition-all duration-150 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${variantStyles[variant]} ${triggerClassName}`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          <CalendarIcon size={14} className="text-blue-600 shrink-0" />
          {value ? (
            <span className="font-mono font-semibold text-zinc-900 truncate">
              {formatDisplayDate(value)}
            </span>
          ) : (
            <span className="text-zinc-400 font-normal truncate">{placeholder}</span>
          )}
        </span>

        {clearable && value && !disabled && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Limpiar fecha"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                onChange("");
              }
            }}
            className="ml-1 p-0.5 rounded text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 shrink-0"
          >
            <X size={13} />
          </span>
        )}
      </button>

      {isOpen &&
        mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel || "Selector de fecha"}
            style={{
              position: "fixed",
              top: menuPosition.top,
              bottom: menuPosition.bottom,
              left: menuPosition.left,
              width: 296,
            }}
            className="z-[95] bg-white border border-zinc-200 rounded-xl shadow-2xl p-3 text-zinc-900"
          >
            {/* Header Mes / Año */}
            <div className="flex items-center justify-between gap-1 pb-2.5 border-b border-zinc-100">
              <button
                type="button"
                onClick={goPrevMonth}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer transition-colors"
                aria-label="Mes anterior"
              >
                <ChevronLeft size={16} />
              </button>

              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold text-zinc-900">
                  {MONTH_NAMES[viewMonth]}
                </span>
                <div className="flex items-center gap-0.5 bg-zinc-100 rounded-md px-1.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => setViewYear((y) => y - 1)}
                    className="text-zinc-500 hover:text-zinc-900 text-xs px-0.5 cursor-pointer"
                    aria-label="Año anterior"
                  >
                    ‹
                  </button>
                  <span className="text-xs font-mono font-bold text-zinc-900 px-1">
                    {viewYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewYear((y) => y + 1)}
                    className="text-zinc-500 hover:text-zinc-900 text-xs px-0.5 cursor-pointer"
                    aria-label="Año siguiente"
                  >
                    ›
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={goNextMonth}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer transition-colors"
                aria-label="Mes siguiente"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {/* Días de la semana */}
            <div className="grid grid-cols-7 gap-1 pt-2.5 pb-1 text-center">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 py-1"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Días del mes */}
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="h-9" />;
                }

                const isSelected = cell.ymd === value;
                const isToday = cell.ymd === todayYmd;
                const isDisabled = isDateDisabled(cell.ymd);

                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleSelectDate(cell.ymd)}
                    aria-label={cell.ymd}
                    aria-pressed={isSelected}
                    className={`h-9 rounded-lg text-xs font-mono transition-colors flex items-center justify-center ${
                      isSelected
                        ? "bg-blue-600 text-white font-bold shadow-xs"
                        : isToday
                        ? "ring-1 ring-blue-500 text-blue-700 font-bold hover:bg-blue-50"
                        : "text-zinc-800 hover:bg-zinc-100 font-medium"
                    } ${
                      isDisabled
                        ? "opacity-35 cursor-not-allowed hover:bg-transparent"
                        : "cursor-pointer"
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer rápido */}
            <div className="flex items-center justify-between gap-1.5 pt-2.5 mt-2 border-t border-zinc-100">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isDateDisabled(todayYmd)}
                  onClick={() => handleSelectDate(todayYmd)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  Hoy
                </button>
                <button
                  type="button"
                  disabled={isDateDisabled(yesterdayYmd)}
                  onClick={() => handleSelectDate(yesterdayYmd)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-100 text-zinc-700 hover:bg-zinc-200 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  Ayer
                </button>
              </div>

              {clearable && value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange("");
                    setIsOpen(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer transition-colors"
                >
                  Limpiar
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
