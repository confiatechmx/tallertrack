"use client";

import React, { memo, useMemo } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CalendarClock, Car, Loader2, Play, User } from "lucide-react";
import { KanbanCard, Order } from "./KanbanCard";
import type { CitaConRelaciones } from "@/services/agendaService";

interface KanbanColumnProps {
  id: string;
  title: string;
  accentColor?: string;
  orders: Order[];
  pendingAppointments?: CitaConRelaciones[];
  checkingInCitaId?: string | null;
  onCardClick?: (orderId: string) => void;
  onDeliverOrder?: (orderId: string) => void;
  onCheckInAppointment?: (cita: CitaConRelaciones) => void;
}

export const KanbanColumn = memo(function KanbanColumn({
  id,
  title,
  accentColor = "#2563EB",
  orders,
  pendingAppointments = [],
  checkingInCitaId = null,
  onCardClick,
  onDeliverOrder,
  onCheckInAppointment,
}: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: id,
    data: {
      type: "Column",
    },
  });

  const orderIds = useMemo(() => orders.map((o) => o.id), [orders]);
  const columnTotal = useMemo(
    () => orders.reduce((acc, o) => acc + (o.totalAmount || 0), 0),
    [orders]
  );
  const totalCount = orders.length + pendingAppointments.length;

  return (
    <div className="flex flex-col bg-slate-100/70 border border-slate-200/80 rounded-2xl h-full max-h-[calc(100vh-215px)] overflow-hidden shadow-2xs">
      {/* Top Accent Strip */}
      <div className="h-1.5 w-full shrink-0" style={{ backgroundColor: accentColor }} />

      {/* Column Header */}
      <div className="px-3.5 py-2.5 bg-white border-b border-slate-200/80 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider truncate">
            {title}
          </h3>
          <span className="bg-slate-100 text-slate-700 text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums">
            {totalCount}
          </span>
        </div>
        <span className="text-xs font-mono font-bold text-slate-600 tabular-nums">
          ${columnTotal.toLocaleString("es-MX", { maximumFractionDigits: 0 })}
        </span>
      </div>

      {/* Scrollable Cards Container */}
      <div
        ref={setNodeRef}
        className={`flex-1 p-2.5 flex flex-col gap-2 overflow-y-auto dense-scrollbar transition-colors ${
          isOver ? "bg-blue-50/50" : ""
        }`}
      >
        {/* Citas de hoy pendientes de llegar */}
        {pendingAppointments.length > 0 && (
          <div className="flex flex-col gap-2">
            {pendingAppointments.map((cita) => {
              const dt = new Date(cita.fecha_cita);
              const horaStr = Number.isNaN(dt.getTime())
                ? "Hoy"
                : dt.toLocaleTimeString("es-MX", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "America/Mexico_City",
                  });
              const isChecking = checkingInCitaId === cita.id;
              const isConfirmed = String(cita.estado || "").toLowerCase() === "confirmada";

              return (
                <div
                  key={cita.id}
                  className="rounded-xl border border-dashed border-blue-300 bg-white p-3 shadow-2xs flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-mono font-bold text-blue-700">
                      <CalendarClock size={12} />
                      {horaStr}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isConfirmed
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {cita.estado}
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 truncate">
                      <User size={12} className="text-slate-400 shrink-0" />
                      <span className="truncate">{cita.cliente?.nombre || "Cliente"}</span>
                    </div>
                    <div className="text-[11px] text-slate-600 flex items-center gap-1.5 truncate">
                      <Car size={12} className="text-slate-400 shrink-0" />
                      <span className="truncate">
                        {cita.vehiculo
                          ? `${cita.vehiculo.marca} ${cita.vehiculo.modelo}${
                              cita.vehiculo.placas ? ` · ${cita.vehiculo.placas}` : ""
                            }`
                          : "Vehículo por confirmar"}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-700 line-clamp-2 bg-slate-50 rounded-lg px-2 py-1 border border-slate-100">
                    {cita.motivo}
                    {cita.bahia_rampa ? (
                      <span className="ml-1.5 text-[10px] font-semibold text-blue-700">
                        · {cita.bahia_rampa}
                      </span>
                    ) : null}
                  </div>

                  {onCheckInAppointment && (
                    <button
                      type="button"
                      disabled={isChecking}
                      onClick={() => onCheckInAppointment(cita)}
                      className="min-h-[40px] w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                    >
                      {isChecking ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Play size={13} />
                      )}
                      Recibir vehículo
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <SortableContext items={orderIds} strategy={verticalListSortingStrategy}>
          {orders.map((order) => (
            <KanbanCard
              key={order.id}
              order={order}
              onClick={onCardClick}
              onDeliverOrder={onDeliverOrder}
            />
          ))}
        </SortableContext>

        {totalCount === 0 && (
          <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-200/90 rounded-xl bg-white/40">
            {id === "Citas del Día"
              ? "Sin citas pendientes para hoy"
              : "Sin órdenes en esta etapa"}
          </div>
        )}

        <div className="min-h-[12px] shrink-0" />
      </div>
    </div>
  );
});
