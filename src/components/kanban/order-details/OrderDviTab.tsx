"use client";

import React from "react";
import {
  Camera,
  Check,
  History,
  Lock,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { CustomSelect } from "@/components/ui/Select";
import { VisualInspectionPanel } from "../VisualInspectionPanel";

export interface ChecklistItemDef {
  key: string;
  label: string;
}

export interface OrderDviTabProps {
  isVisible: boolean;
  order: any;
  orderId: string;
  empresaId: string;
  sucursalId: string | null;
  isExpressOrder: boolean;
  dviItems: any[];
  isAddingDvi: boolean;
  setIsAddingDvi: (val: boolean) => void;
  savingDviLoading: boolean;
  newDviCategoria: string;
  setNewDviCategoria: (val: string) => void;
  newDviPunto: string;
  setNewDviPunto: (val: string) => void;
  newDviSeveridad: "verde" | "amarillo" | "rojo";
  setNewDviSeveridad: (val: "verde" | "amarillo" | "rojo") => void;
  newDviCosto: string;
  setNewDviCosto: (val: string) => void;
  newDviFoto: string;
  setNewDviFoto: (val: string) => void;
  newDviObs: string;
  setNewDviObs: (val: string) => void;
  onVisualPhotoCountChange: (count: number) => void;
  onLoadDviTemplate: () => void;
  onAddDviPoint: () => void;
  onUpdateDviItem: (id: string, updates: Record<string, any>) => void;
  onRemoveDviItem: (id: string) => void;
  onSendDviToDeferred: (item: any) => void;
  // Reception state
  receptionSavedToast: boolean;
  recKilometraje: string;
  setRecKilometraje: (val: string) => void;
  recGasolina: string;
  setRecGasolina: (val: string) => void;
  recBahia: string;
  setRecBahia: (val: string) => void;
  estacionesList: string[];
  checklistItems: ChecklistItemDef[];
  recChecklist: Record<string, boolean>;
  setRecChecklist: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  recProblema: string;
  setRecProblema: (val: string) => void;
  recNotasInternas: string;
  setRecNotasInternas: (val: string) => void;
  savingReception: boolean;
  onSaveReception: () => void;
}

export function OrderDviTab({
  isVisible,
  order,
  orderId,
  empresaId,
  sucursalId,
  isExpressOrder,
  dviItems,
  isAddingDvi,
  setIsAddingDvi,
  savingDviLoading,
  newDviCategoria,
  setNewDviCategoria,
  newDviPunto,
  setNewDviPunto,
  newDviSeveridad,
  setNewDviSeveridad,
  newDviCosto,
  setNewDviCosto,
  newDviFoto,
  setNewDviFoto,
  newDviObs,
  setNewDviObs,
  onVisualPhotoCountChange,
  onLoadDviTemplate,
  onAddDviPoint,
  onUpdateDviItem,
  onRemoveDviItem,
  onSendDviToDeferred,
  receptionSavedToast,
  recKilometraje,
  setRecKilometraje,
  recGasolina,
  setRecGasolina,
  recBahia,
  setRecBahia,
  estacionesList,
  checklistItems,
  recChecklist,
  setRecChecklist,
  recProblema,
  setRecProblema,
  recNotasInternas,
  setRecNotasInternas,
  savingReception,
  onSaveReception,
}: OrderDviTabProps) {
  return (
    <div className={isVisible ? "space-y-4" : "hidden"}>
      <VisualInspectionPanel
        ordenId={order.id}
        empresaId={order.empresa_id || empresaId}
        sucursalId={order.sucursal_id || sucursalId}
        ordenEstado={order.estado}
        isExpressOrder={isExpressOrder}
        isVisible={isVisible}
        onCountChange={onVisualPhotoCountChange}
      />

      {isExpressOrder && dviItems.length === 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                Express
              </span>
              <span className="text-xs font-bold text-slate-800">
                Atención Directa en Rampa
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Esta orden ingresó para servicio rápido sin inspección de patio inicial. Si detectas un hallazgo al desmontar la unidad, puedes registrarlo a continuación.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAddingDvi(true)}
            className="min-h-[44px] lg:min-h-[34px] px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shrink-0 transition-colors active:scale-95"
          >
            + Registrar Hallazgo en Rampa
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 7 Cols: Persistent DVI CRUD */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Inspección Digital Multipunto (DVI Persistente)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Los cambios se reflejan en tiempo real en el Portal del Cliente (`/orden/{orderId.slice(0, 8)}`).
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {dviItems.length === 0 && (
                  <button
                    type="button"
                    disabled={savingDviLoading}
                    onClick={onLoadDviTemplate}
                    className="min-h-[44px] lg:min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer active:scale-95"
                  >
                    <Sparkles size={13} /> Cargar Plantilla Multipunto 6 Puntos
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsAddingDvi(!isAddingDvi)}
                  className="min-h-[44px] lg:min-h-[34px] inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer active:scale-95"
                >
                  <Plus size={13} /> Agregar Punto
                </button>
              </div>
            </div>

            {isAddingDvi && (
              <div className="p-4 bg-blue-50/40 border-b border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Categoría
                    </label>
                    <CustomSelect
                      value={newDviCategoria}
                      onChange={(val) => setNewDviCategoria(val)}
                      options={[
                        { value: "Frenos", label: "Sistema de Frenos" },
                        { value: "Suspensión y Dirección", label: "Suspensión y Dirección" },
                        { value: "Neumáticos", label: "Neumáticos y Alineación" },
                        { value: "Motor y Fluidos", label: "Motor y Fluidos" },
                        { value: "Sistema Eléctrico", label: "Sistema Eléctrico" },
                        { value: "Seguridad y Chasis", label: "Seguridad y Chasis" },
                      ]}
                      variant="compact"
                      className="w-full"
                      triggerClassName="h-10 lg:h-8 text-xs bg-white border-slate-300"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Punto de Inspección
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Balatas Delanteras y Discos Ventilados"
                      value={newDviPunto}
                      onChange={(e) => setNewDviPunto(e.target.value)}
                      className="w-full h-10 lg:h-8 text-xs bg-white border border-slate-300 rounded px-2.5"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Severidad Semáforo
                    </label>
                    <CustomSelect<"verde" | "amarillo" | "rojo">
                      value={newDviSeveridad}
                      onChange={(val) => setNewDviSeveridad(val)}
                      options={[
                        { value: "verde", label: "Verde — En Buen Estado", dotColor: "bg-emerald-500" },
                        { value: "amarillo", label: "Amarillo — Precaución / Pronto", dotColor: "bg-amber-500" },
                        { value: "rojo", label: "Rojo — Reparación Urgente", dotColor: "bg-rose-500" },
                      ]}
                      variant="compact"
                      className="w-full"
                      triggerClassName="h-10 lg:h-8 text-xs bg-white border-slate-300 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Costo Estimado Reparación ($)
                    </label>
                    <input
                      type="number"
                      placeholder="0.00"
                      value={newDviCosto}
                      onChange={(e) => setNewDviCosto(e.target.value)}
                      className="w-full h-10 lg:h-8 text-xs bg-white border border-slate-300 rounded px-2.5 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      URL Evidencia Fotográfica
                    </label>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={newDviFoto}
                      onChange={(e) => setNewDviFoto(e.target.value)}
                      className="w-full h-10 lg:h-8 text-xs bg-white border border-slate-300 rounded px-2.5"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Hallazgo / Diagnóstico Técnico y Acción Recomendada
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Balatas delanteras al 15% de vida, requiere reemplazo urgente y rectificado..."
                    value={newDviObs}
                    onChange={(e) => setNewDviObs(e.target.value)}
                    className="w-full h-10 lg:h-8 text-xs bg-white border border-slate-300 rounded px-2.5 focus:border-blue-500 outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddingDvi(false)}
                    className="min-h-[44px] lg:min-h-[32px] px-3 text-xs text-slate-600 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={!newDviPunto.trim() || savingDviLoading}
                    onClick={onAddDviPoint}
                    className="min-h-[44px] lg:min-h-[32px] px-4 rounded bg-blue-600 text-white text-xs font-bold cursor-pointer active:scale-95"
                  >
                    Guardar Punto DVI
                  </button>
                </div>
              </div>
            )}

            {dviItems.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-xs text-slate-500">
                  Esta orden aún no tiene puntos de inspección registrados.
                </p>
                <button
                  type="button"
                  onClick={onLoadDviTemplate}
                  className="min-h-[48px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer active:scale-95"
                >
                  <Sparkles size={14} /> Inicializar Check-list Multipunto Estándar (6 Puntos)
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {dviItems.map((item) => (
                  <div key={item.id} className="p-4 space-y-2.5 hover:bg-slate-50/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          {item.categoria}
                        </span>
                        <h4 className="text-xs font-bold text-slate-900">
                          {item.punto_inspeccion}
                        </h4>
                      </div>

                      {/* Traffic-Light Buttons (Tablet-friendly >= 40px) */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onUpdateDviItem(item.id, { severidad: "verde" })}
                          className={`min-h-[40px] lg:min-h-[28px] px-3 lg:px-2.5 py-1 rounded text-[11px] lg:text-[10px] font-bold uppercase transition-colors cursor-pointer active:scale-95 ${
                            item.severidad === "verde"
                              ? "bg-emerald-600 text-white shadow-2xs"
                              : "bg-slate-100 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700"
                          }`}
                        >
                          Bien
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateDviItem(item.id, { severidad: "amarillo" })}
                          className={`min-h-[40px] lg:min-h-[28px] px-3 lg:px-2.5 py-1 rounded text-[11px] lg:text-[10px] font-bold uppercase transition-colors cursor-pointer active:scale-95 ${
                            item.severidad === "amarillo"
                              ? "bg-amber-500 text-white shadow-2xs"
                              : "bg-slate-100 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                          }`}
                        >
                          Precaución
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateDviItem(item.id, { severidad: "rojo" })}
                          className={`min-h-[40px] lg:min-h-[28px] px-3 lg:px-2.5 py-1 rounded text-[11px] lg:text-[10px] font-bold uppercase transition-colors cursor-pointer active:scale-95 ${
                            item.severidad === "rojo"
                              ? "bg-red-600 text-white shadow-2xs"
                              : "bg-slate-100 text-slate-500 hover:bg-red-50 hover:text-red-700"
                          }`}
                        >
                          Urgente
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveDviItem(item.id)}
                          className="min-h-[40px] min-w-[40px] lg:min-h-[28px] lg:min-w-[28px] inline-flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Eliminar punto"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        defaultValue={item.observaciones || item.recomendacion || ""}
                        onBlur={(e) =>
                          onUpdateDviItem(item.id, {
                            observaciones: e.target.value,
                            recomendacion: e.target.value,
                          })
                        }
                        placeholder="Hallazgo técnico y recomendación..."
                        className="sm:col-span-9 lg:col-span-10 h-10 lg:h-8 text-xs lg:text-[11px] bg-white border border-slate-200 rounded px-2.5 text-slate-700 focus:border-blue-400 outline-none"
                      />
                      <input
                        type="number"
                        defaultValue={item.costo_estimado || ""}
                        onBlur={(e) =>
                          onUpdateDviItem(item.id, {
                            costo_estimado: parseFloat(e.target.value) || 0,
                          })
                        }
                        placeholder="$ Est."
                        className="sm:col-span-3 lg:col-span-2 h-10 lg:h-8 text-xs lg:text-[11px] bg-white border border-slate-200 rounded px-2.5 text-right font-mono tabular-nums focus:border-blue-400 outline-none"
                      />
                    </div>

                    {(item.severidad === "amarillo" || item.severidad === "rojo") && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          {item.foto_url ? (
                            <a
                              href={item.foto_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                            >
                              <Camera size={12} /> Ver Foto Evidencia Adjunta
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateDviItem(item.id, {
                                  foto_url:
                                    "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=800&q=80",
                                })
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-blue-600 cursor-pointer"
                            >
                              <Camera size={12} /> + Adjuntar Foto Evidencia
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onSendDviToDeferred(item)}
                          disabled={item.estatus_cliente === "Diferido"}
                          className="min-h-[38px] lg:min-h-[28px] inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] lg:text-[10px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 disabled:opacity-50 cursor-pointer"
                        >
                          <History size={11} />
                          {item.estatus_cliente === "Diferido"
                            ? "Enviado a Trabajos Diferidos ✓"
                            : "Enviar a Trabajos Diferidos"}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 5 Cols: Reception Checklist & Technical Diagnosis */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Datos de Recepción y Diagnóstico
              </h3>
              {receptionSavedToast && (
                <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                  <Check size={13} /> Guardado
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Kilometraje (km)
                </label>
                <input
                  type="number"
                  value={recKilometraje}
                  onChange={(e) => setRecKilometraje(e.target.value)}
                  className="w-full h-10 lg:h-8 text-xs bg-white border border-slate-300 rounded px-2 font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Nivel Gasolina
                </label>
                <CustomSelect
                  value={recGasolina}
                  onChange={(val) => setRecGasolina(val)}
                  options={[
                    { value: "Vacío", label: "Vacío", dotColor: "bg-rose-500" },
                    { value: "1/4", label: "1/4", dotColor: "bg-amber-500" },
                    { value: "1/2", label: "1/2", dotColor: "bg-blue-500" },
                    { value: "3/4", label: "3/4", dotColor: "bg-emerald-500" },
                    { value: "Lleno", label: "Lleno", dotColor: "bg-emerald-600" },
                  ]}
                  variant="compact"
                  className="w-full"
                  triggerClassName="h-10 lg:h-8 text-xs bg-white border-slate-300 font-semibold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Bahía / Rampa
                </label>
                <CustomSelect
                  value={recBahia}
                  onChange={(val) => setRecBahia(val)}
                  options={[
                    { value: "", label: "Sin asignar" },
                    ...estacionesList.map((b) => ({ value: b, label: b })),
                  ]}
                  variant="compact"
                  className="w-full"
                  triggerClassName="h-10 lg:h-8 text-xs bg-white border-slate-300"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1.5">
                Inventario de Recepción (Check-in)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-md border border-slate-200">
                {checklistItems.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2.5 min-h-[32px] text-xs font-medium text-slate-800 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={!!recChecklist[item.key]}
                      onChange={(e) =>
                        setRecChecklist((prev) => ({
                          ...prev,
                          [item.key]: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  Motivo de Ingreso / Solicitud del Cliente
                </label>
                <span className="text-[9.5px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/60">
                  Público · Aparece en Ticket, PDF y WhatsApp
                </span>
              </div>
              <textarea
                rows={3}
                value={recProblema}
                onChange={(e) => setRecProblema(e.target.value)}
                placeholder="Describe el síntoma o motivo reportado por el cliente al ingresar el vehículo..."
                className="w-full text-xs bg-white border border-slate-300 rounded-md p-2.5 text-slate-900 focus:border-blue-500 outline-none"
              />
            </div>

            <div className="bg-amber-50/70 border border-amber-200/80 rounded-lg p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-[10px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                  <Lock size={12} className="text-amber-700" />
                  <span>Nota Interna del Taller (Privada)</span>
                </label>
                <span className="text-[9.5px] font-semibold text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded border border-amber-300/70">
                  🔒 Sólo personal del taller · Oculto al cliente
                </span>
              </div>
              <textarea
                rows={3}
                value={recNotasInternas}
                onChange={(e) => setRecNotasInternas(e.target.value)}
                placeholder="Observaciones internas del taller, condiciones especiales de entrega, acuerdos de crédito/pago..."
                className="w-full text-xs bg-white border border-amber-300 rounded-md p-2.5 text-slate-900 focus:border-amber-500 outline-none placeholder:text-amber-700/50"
              />
            </div>

            <button
              type="button"
              disabled={savingReception}
              onClick={onSaveReception}
              className="w-full min-h-[48px] py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-95"
            >
              <Save size={15} />
              {savingReception ? "Guardando..." : "Guardar Recepción y Notas"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
