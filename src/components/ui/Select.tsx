"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check, Search, X } from "lucide-react";

export interface SelectOption<T extends string | number = string> {
  value: T;
  label: string;
  description?: string;
  keywords?: string;
  group?: string;
  icon?: React.ReactNode;
  dotColor?: string;
  disabled?: boolean;
}

export type SelectVariant = "compact" | "default" | "touch" | "pill";

export interface CustomSelectProps<T extends string | number = string> {
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  variant?: SelectVariant;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  dropdownClassName?: string;
  title?: string;
  ariaLabel?: string;
  align?: "left" | "right";
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  theme?: "light" | "dark";
  actionFooter?: React.ReactNode;
}

const lightTriggerStyles: Record<SelectVariant, string> = {
  compact:
    "h-8 text-xs font-semibold px-2.5 py-1 rounded-lg gap-1.5 bg-white hover:bg-zinc-50 text-zinc-900 border border-zinc-200 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600",
  pill:
    "h-7 text-xs font-semibold px-2.5 py-0.5 rounded-lg gap-1.5 bg-zinc-100/80 hover:bg-zinc-200/70 text-zinc-900 border border-zinc-200/80 focus:ring-2 focus:ring-blue-600/20",
  default:
    "h-10 text-sm px-3 py-2 rounded-xl gap-2 bg-white text-zinc-900 border border-zinc-200 shadow-2xs hover:border-zinc-300 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600",
  touch:
    "h-12 min-h-[48px] text-sm font-semibold px-4 py-2.5 rounded-xl gap-2.5 bg-white text-zinc-900 border border-zinc-200 shadow-xs hover:border-zinc-300 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600",
};

const darkTriggerStyles: Record<SelectVariant, string> = {
  compact:
    "h-8 text-xs font-semibold px-2.5 py-1 rounded-lg gap-1.5 bg-slate-950 hover:bg-slate-900 text-slate-100 border border-slate-800 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500",
  pill:
    "h-7 text-xs font-semibold px-2.5 py-0.5 rounded-lg gap-1.5 bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-700 focus:ring-2 focus:ring-blue-500/30",
  default:
    "h-10 text-sm px-3 py-2 rounded-xl gap-2 bg-slate-950 text-slate-100 border border-slate-800 shadow-2xs hover:border-slate-700 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500",
  touch:
    "h-12 min-h-[48px] text-sm font-semibold px-4 py-2.5 rounded-xl gap-2.5 bg-slate-950 text-slate-100 border border-slate-800 shadow-xs hover:border-slate-700 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500",
};

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function CustomSelect<T extends string | number = string>({
  value,
  onChange,
  options,
  placeholder = "Seleccionar...",
  variant = "default",
  disabled = false,
  className = "",
  triggerClassName = "",
  dropdownClassName = "",
  title,
  ariaLabel,
  align = "left",
  searchable = false,
  searchPlaceholder = "Buscar...",
  emptyMessage = "Sin coincidencias",
  theme = "light",
  actionFooter,
}: CustomSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [mounted, setMounted] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
    maxWidth: number;
    openUpward: boolean;
  }>({
    top: 0,
    left: 0,
    minWidth: 190,
    maxWidth: 360,
    openUpward: false,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setMounted(true);
  }, []);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!searchable || !searchQuery.trim()) return options;
    const q = normalizeText(searchQuery);
    const terms = q.split(/\s+/).filter(Boolean);
    return options.filter((opt) => {
      const haystack = normalizeText(
        `${opt.label} ${opt.description || ""} ${opt.keywords || ""} ${opt.group || ""}`
      );
      return terms.every((t) => haystack.includes(t));
    });
  }, [options, searchable, searchQuery]);

  const updateMenuPosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const minWidth = Math.max(rect.width, 190);
    const maxWidth = Math.min(420, Math.max(rect.width, viewportW - margin * 2));
    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow;

    let left = align === "right" ? rect.right - minWidth : rect.left;
    if (left + minWidth > viewportW - margin) {
      left = Math.max(margin, viewportW - margin - minWidth);
    }
    if (left < margin) {
      left = margin;
    }

    if (openUpward) {
      setMenuPosition({
        bottom: viewportH - rect.top + 6,
        left,
        minWidth,
        maxWidth,
        openUpward: true,
      });
    } else {
      setMenuPosition({
        top: rect.bottom + 6,
        left,
        minWidth,
        maxWidth,
        openUpward: false,
      });
    }
  }, [align]);

  const toggleOpen = useCallback(() => {
    if (disabled) return;
    if (!isOpen) {
      updateMenuPosition();
    }
    setIsOpen((prev) => !prev);
  }, [disabled, isOpen, updateMenuPosition]);

  useEffect(() => {
    if (!isOpen) return;

    const selectedFilteredIdx = filteredOptions.findIndex(
      (opt) => opt.value === value && !opt.disabled
    );
    setActiveIndex(
      selectedFilteredIdx >= 0
        ? selectedFilteredIdx
        : filteredOptions.findIndex((opt) => !opt.disabled)
    );

    if (searchable) {
      const id = requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [isOpen]);

  useEffect(() => {
    if (disabled && isOpen) {
      setIsOpen(false);
    }
  }, [disabled, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery("");
      setActiveIndex(-1);
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };

    const handleScrollOrResize = () => {
      updateMenuPosition();
    };

    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside, true);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("keydown", handleGlobalKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside, true);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("keydown", handleGlobalKey);
    };
  }, [isOpen, updateMenuPosition]);

  useEffect(() => {
    if (!isOpen) return;
    const nextIdx = filteredOptions.findIndex(
      (opt) => opt.value === value && !opt.disabled
    );
    setActiveIndex(
      nextIdx >= 0 ? nextIdx : filteredOptions.findIndex((opt) => !opt.disabled)
    );
  }, [searchQuery, filteredOptions, isOpen, value]);

  useEffect(() => {
    if (activeIndex >= 0 && optionRefs.current[activeIndex]) {
      optionRefs.current[activeIndex]?.scrollIntoView?.({ block: "nearest" });
    }
  }, [activeIndex]);

  const moveActiveIndex = useCallback(
    (direction: 1 | -1) => {
      if (filteredOptions.length === 0) return;
      let next = activeIndex;
      for (let i = 0; i < filteredOptions.length; i++) {
        next = (next + direction + filteredOptions.length) % filteredOptions.length;
        if (!filteredOptions[next]?.disabled) {
          setActiveIndex(next);
          return;
        }
      }
    },
    [filteredOptions, activeIndex]
  );

  const selectOption = useCallback(
    (opt: SelectOption<T>) => {
      if (opt.disabled) return;
      onChange(opt.value);
      setIsOpen(false);
      triggerRef.current?.focus();
    },
    [onChange]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (disabled) return;

      if (e.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (!isOpen) {
          setIsOpen(true);
        } else {
          moveActiveIndex(1);
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (!isOpen) {
          setIsOpen(true);
        } else {
          moveActiveIndex(-1);
        }
      } else if (e.key === "Enter") {
        if (!isOpen) {
          e.preventDefault();
          setIsOpen(true);
        } else if (activeIndex >= 0 && filteredOptions[activeIndex]) {
          e.preventDefault();
          selectOption(filteredOptions[activeIndex]);
        }
      } else if (e.key === " " && !searchable) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    },
    [disabled, isOpen, moveActiveIndex, activeIndex, filteredOptions, selectOption, searchable]
  );

  const isDark = theme === "dark";
  const triggerStyles = isDark ? darkTriggerStyles[variant] : lightTriggerStyles[variant];

  const renderMenu = () => {
    if (!isOpen || !mounted || typeof document === "undefined") return null;

    let lastGroup: string | undefined;

    return createPortal(
      <div
        ref={dropdownRef}
        role="listbox"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        style={{
          position: "fixed",
          top: menuPosition.top,
          bottom: menuPosition.bottom,
          left: menuPosition.left,
          minWidth: menuPosition.minWidth,
          maxWidth: menuPosition.maxWidth,
        }}
        className={`z-[95] rounded-xl border shadow-2xl overflow-hidden flex flex-col text-xs focus:outline-none ${
          isDark
            ? "bg-slate-900 border-slate-700 text-slate-100"
            : "bg-white border-zinc-200/95 text-zinc-900"
        } ${dropdownClassName}`}
      >
        {searchable && (
          <div
            className={`p-2 border-b shrink-0 ${
              isDark ? "border-slate-800 bg-slate-950/60" : "border-zinc-100 bg-zinc-50/80"
            }`}
          >
            <div className="relative flex items-center">
              <Search
                size={14}
                className={`absolute left-2.5 pointer-events-none ${
                  isDark ? "text-slate-400" : "text-zinc-400"
                }`}
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className={`w-full h-8 pl-8 pr-7 rounded-lg text-xs border focus:outline-none ${
                  isDark
                    ? "bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-blue-500"
                    : "bg-white border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  }}
                  className={`absolute right-2 p-0.5 rounded cursor-pointer ${
                    isDark
                      ? "text-slate-400 hover:text-slate-200"
                      : "text-zinc-400 hover:text-zinc-700"
                  }`}
                  aria-label="Limpiar búsqueda"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="max-h-64 overflow-y-auto dense-scrollbar py-1">
          {filteredOptions.length === 0 ? (
            <div
              className={`px-3 py-6 text-center text-xs font-medium ${
                isDark ? "text-slate-400" : "text-zinc-500"
              }`}
            >
              {emptyMessage}
            </div>
          ) : (
            (searchable && !searchQuery.trim() && filteredOptions.length > 80
              ? filteredOptions.slice(0, 80)
              : filteredOptions
            ).map((option, idx) => {
              const isSelected = option.value === value;
              const isActive = idx === activeIndex;
              const showGroupHeader = Boolean(option.group && option.group !== lastGroup);
              if (option.group) lastGroup = option.group;

              return (
                <React.Fragment key={`${String(option.value)}-${idx}`}>
                  {showGroupHeader && (
                    <div
                      className={`px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider ${
                        isDark ? "text-slate-400" : "text-zinc-500"
                      }`}
                    >
                      {option.group}
                    </div>
                  )}
                  <button
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={option.disabled}
                    onMouseEnter={() => !option.disabled && setActiveIndex(idx)}
                    onClick={() => selectOption(option)}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2.5 transition-colors cursor-pointer select-none ${
                      isDark
                        ? isSelected
                          ? "bg-blue-600/20 text-blue-300 font-bold"
                          : isActive
                          ? "bg-slate-800 text-white font-medium"
                          : "text-slate-200 hover:bg-slate-800/80 font-medium"
                        : isSelected
                        ? "bg-blue-50 text-blue-900 font-bold"
                        : isActive
                        ? "bg-zinc-100 text-zinc-900 font-medium"
                        : "text-zinc-700 hover:bg-zinc-100/80 hover:text-zinc-900 font-medium"
                    } ${option.disabled ? "opacity-40 cursor-not-allowed" : ""}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {option.dotColor && (
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${option.dotColor}`}
                        />
                      )}
                      {option.icon && (
                        <span
                          className={`shrink-0 ${
                            isDark ? "text-slate-400" : "text-zinc-500"
                          }`}
                        >
                          {option.icon}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="truncate">{option.label}</div>
                        {option.description && (
                          <div
                            className={`text-[10px] font-normal truncate ${
                              isDark ? "text-slate-400" : "text-zinc-500"
                            }`}
                          >
                            {option.description}
                          </div>
                        )}
                      </div>
                    </div>

                    {isSelected && (
                      <Check
                        size={14}
                        className={`shrink-0 stroke-[2.5] ${
                          isDark ? "text-blue-400" : "text-blue-600"
                        }`}
                      />
                    )}
                  </button>
                </React.Fragment>
              );
            })
          )}
          {searchable && !searchQuery.trim() && filteredOptions.length > 80 && (
            <div
              className={`px-3 py-1.5 text-center text-[10px] font-medium border-t ${
                isDark
                  ? "text-slate-400 border-slate-800"
                  : "text-zinc-400 border-zinc-100"
              }`}
            >
              Mostrando 80 de {filteredOptions.length} — escribe para filtrar
            </div>
          )}
        </div>

        {actionFooter && (
          <div
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("button, a, [role='button']")) {
                setIsOpen(false);
              }
            }}
            className={`p-2 border-t shrink-0 ${
              isDark ? "border-slate-800 bg-slate-950/70" : "border-zinc-100 bg-zinc-50/80"
            }`}
          >
            {actionFooter}
          </div>
        )}
      </div>,
      document.body
    );
  };

  return (
    <div
      ref={containerRef}
      className={`relative inline-block text-left ${className}`}
      onKeyDown={handleKeyDown}
    >
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={toggleOpen}
        title={title}
        aria-label={ariaLabel || title}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`w-full inline-flex items-center justify-between select-none cursor-pointer transition-all duration-150 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${triggerStyles} ${triggerClassName}`}
      >
        <span className="flex items-center gap-2 truncate">
          {selectedOption ? (
            <>
              {selectedOption.dotColor && (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${selectedOption.dotColor}`}
                />
              )}
              {selectedOption.icon && (
                <span className="shrink-0">{selectedOption.icon}</span>
              )}
              <span className="truncate">{selectedOption.label}</span>
            </>
          ) : (
            <span
              className={`font-normal truncate ${
                isDark ? "text-slate-500" : "text-zinc-400"
              }`}
            >
              {placeholder}
            </span>
          )}
        </span>

        <ChevronDown
          size={14}
          className={`shrink-0 transition-transform duration-150 ml-1 ${
            isDark ? "text-slate-400" : "text-zinc-400"
          } ${isOpen ? (isDark ? "rotate-180 text-slate-200" : "rotate-180 text-zinc-700") : ""}`}
        />
      </button>

      {renderMenu()}
    </div>
  );
}
