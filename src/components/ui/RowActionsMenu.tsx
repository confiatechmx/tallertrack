"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

export interface RowActionItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: "default" | "warning" | "danger" | "success" | "info";
  dividerBefore?: boolean;
}

interface RowActionsMenuProps {
  items: RowActionItem[];
  ariaLabel?: string;
}

export function RowActionsMenu({ items, ariaLabel = "Acciones de la partida" }: RowActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number }>({
    top: 0,
    left: 0,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const computePos = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 224;
    const margin = 10;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    let left = rect.right - menuWidth;
    if (left < margin) left = margin;
    if (left + menuWidth > viewportW - margin) {
      left = Math.max(margin, viewportW - margin - menuWidth);
    }

    const spaceBelow = viewportH - rect.bottom - margin;
    const openUpward = spaceBelow < 210 && rect.top > spaceBelow;

    if (openUpward) {
      setPos({ bottom: viewportH - rect.top + 4, left });
    } else {
      setPos({ top: rect.bottom + 4, left });
    }
  }, []);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!open) {
      computePos();
    }
    setOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onScroll = () => setOpen(false);

    document.addEventListener("mousedown", onOutside, true);
    window.addEventListener("keydown", onEsc);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onOutside, true);
      window.removeEventListener("keydown", onEsc);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  if (!items || items.length === 0) {
    return <span className="text-[10px] text-slate-300">—</span>;
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Acciones"
        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer ${
          open
            ? "bg-slate-900 text-white border-slate-900"
            : "bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 border-slate-200"
        }`}
      >
        <MoreHorizontal size={15} />
      </button>

      {open &&
        mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: "fixed",
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              width: 224,
            }}
            className="z-[115] rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 text-xs"
          >
            {items.map((item) => {
              const colorClass =
                item.variant === "danger"
                  ? "text-rose-700 hover:bg-rose-50"
                  : item.variant === "warning"
                  ? "text-amber-800 hover:bg-amber-50"
                  : item.variant === "success"
                  ? "text-emerald-700 hover:bg-emerald-50"
                  : item.variant === "info"
                  ? "text-blue-700 hover:bg-blue-50"
                  : "text-slate-700 hover:bg-slate-50";

              return (
                <React.Fragment key={item.id}>
                  {item.dividerBefore && <div className="my-1 border-t border-slate-100" />}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpen(false);
                      item.onClick();
                    }}
                    className={`w-full px-3 py-2 text-left font-semibold flex items-center gap-2 transition-colors cursor-pointer ${colorClass}`}
                  >
                    {item.icon && <span className="shrink-0">{item.icon}</span>}
                    <span className="truncate">{item.label}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
