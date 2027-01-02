"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cog,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  GarantiasMaquilaService,
  type GarantiaRelacionada,
  type OrdenMaquila,
} from "@/services/garantiasMaquilaService";
import {
  evaluateGarantiaPolicy,
  evaluateMaquilaMargin,
  getNextMaquilaStatus,
  isMaquilaOverdue,
  type CausaGarantia,
  type MaquilaEstatus,
} from "@/lib/garantiasMaquilaEngine";

interface OrderGarantiaMaquilaSectionProps {
  empresaId: string;
  sucursalId?: string | null;
  usuarioId?: string | null;
  order: any;
  mechanics: Array<{ id: string; nombre: string }>;
  orderCompras: any[];
  canOpenWarranty?: boolean;
  canCreateMaquila?: boolean;
  onRefreshOrder: () => Promise<void> | void;
}

const MAQUILA_STATUS_META: Record<
  MaquilaEstatus,
  { label: string; badgeClass: string }
> = {
  ENVIADO: { label: "Enviado", badgeClass: "bg-amber-100 text-amber-800 border-amber-200" },
  EN_PROCESO: { label: "En Proceso", badgeClass: "bg-blue-100 text-blue-800 border-blue-200" },
  LISTO_RECOGER: { label: "Listo p/ Recoger", badgeClass: "bg-purple-100 text-purple-800 border-purple-200" },
  RECIBIDO: { label: "Recibido ✓", badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  CANCELADO: { label: "Cancelado", badgeClass: "bg-slate-100 text-slate-500 border-slate-200" },
};

export function OrderGarantiaMaquilaSection({
  empresaId,
  sucursalId,
  usuarioId,
  order,
  mechanics,
  orderCompras,
  canOpenWarranty = true,
  canCreateMaquila = true,
  onRefreshOrder,
}: OrderGarantiaMaquilaSectionProps) {
  const [garantiasHijas, setGarantiasHijas] = useState<GarantiaRelacionada[]>([]);
  const [maquilas, setMaquilas] = useState<OrdenMaquila[]>([]);

  // Drawer Garantía
  const [garantiaOpen, setGarantiaOpen] = useState(false);
  const [causa, setCausa] = useState<CausaGarantia>("FALLA_PIEZA");
  const [mecanicoRespId, setMecanicoRespId] = useState<string>(order?.mecanico_id || "");
  const [descuentoComision, setDescuentoComision] = useState<string>("0");
  const [compraReclamoId, setCompraReclamoId] = useState<string>("");
  const [motivoGarantia, setMotivoGarantia] = useState<string>("");
  const [savingGarantia, setSavingGarantia] = useState(false);

  // Drawer Maquila
  const [maquilaOpen, setMaquilaOpen] = useState(false);
  const [tallerExterno, setTallerExterno] = useState("");
  const [piezaDesc, setPiezaDesc] = useState("");
  const [trabajoSol, setTrabajoSol] = useState("");
  const [costoMaq, setCostoMaq] = useState("");
  const [precioCli, setPrecioCli] = useState("");
  const [fechaPromesa, setFechaPromesa] = useState("");
  const [notasMaq, setNotasMaq] = useState("");
  const [savingMaquila, setSavingMaquila] = useState(false);
  const [chargingMaquilaId, setChargingMaquilaId] = useState<string | null>(null);

  const loadSectionData = async () => {
    if (!empresaId || !order?.id) return;
    const [garRes, maqRes] = await Promise.all([
      GarantiasMaquilaService.listarGarantiasRelacionadas(empresaId, order.id),
      GarantiasMaquilaService.listarMaquilasOrden(empresaId, order.id),
    ]);
    setGarantiasHijas(garRes.hijas);
    setMaquilas(maqRes.data);
  };

  useEffect(() => {
    void loadSectionData();
  }, [empresaId, order?.id]);

  const policy = evaluateGarantiaPolicy(causa, Number(descuentoComision) || 0);
  const maquilaMargin = evaluateMaquilaMargin(Number(costoMaq) || 0, Number(precioCli) || 0);

  const handleOpenGarantia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!motivoGarantia.trim()) {
      toast.error("Describe el motivo o falla reportada para abrir la garantía.");
      return;
    }
    if (!order?.vehiculo_id) {
      toast.error("Esta orden no tiene un vehículo asociado.");
      return;
    }

    setSavingGarantia(true);
    try {
      const res = await GarantiasMaquilaService.abrirOrdenGarantia({
        empresaId,
        sucursalId,
        ordenOrigenId: order.id,
        ordenOrigenFolio: order.folio,
        vehiculoId: order.vehiculo_id,
        clienteId: order.cliente_id || order.vehiculos?.cliente_id || null,
        kilometrajeIngreso: Number(order.kilometraje_ingreso || order.vehiculos?.kilometraje_actual || 0),
        nivelGasolina: order.nivel_gasolina || "No Aplica",
        causa,
        mecanicoResponsableId: mecanicoRespId || null,
        descuentoComisionMxn: Number(descuentoComision) || 0,
        motivo: motivoGarantia.trim(),
        compraProveedorIdAReclamar: compraReclamoId || null,
      });

      if (!res.success) {
        toast.error(res.error || "No se pudo crear la orden de garantía.");
        return;
      }

      toast.success(
        `Orden de Garantía #${1000 + Number(res.nuevaOrdenFolio || 0)} creada en el Tablero Kanban.`
      );
      setGarantiaOpen(false);
      setMotivoGarantia("");
      setDescuentoComision("0");
      setCompraReclamoId("");
      await loadSectionData();
      await onRefreshOrder();
    } finally {
      setSavingGarantia(false);
    }
  };

  const handleCreateMaquila = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tallerExterno.trim() || !piezaDesc.trim() || !trabajoSol.trim()) {
      toast.error("Completa taller externo, pieza y trabajo solicitado.");
      return;
    }
    setSavingMaquila(true);
    try {
      const res = await GarantiasMaquilaService.crearMaquila({
        empresaId,
        sucursalId,
        ordenServicioId: order.id,
        tallerExternoNombre: tallerExterno.trim(),
        piezaDescripcion: piezaDesc.trim(),
        trabajoSolicitado: trabajoSol.trim(),
        costoMaquila: Number(costoMaq) || 0,
        precioCliente: Number(precioCli) || 0,
        fechaPromesa: fechaPromesa ? new Date(fechaPromesa).toISOString() : null,
        notas: notasMaq.trim() || null,
        usuarioId,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Pieza enviada a maquila externa (${tallerExterno.trim()}).`);
      setMaquilaOpen(false);
      setTallerExterno("");
      setPiezaDesc("");
      setTrabajoSol("");
      setCostoMaq("");
      setPrecioCli("");
      setFechaPromesa("");
      setNotasMaq("");
      await loadSectionData();
    } finally {
      setSavingMaquila(false);
    }
  };

  const handleAdvanceMaquila = async (m: OrdenMaquila) => {
    const next = getNextMaquilaStatus(m.estatus as MaquilaEstatus);
    if (!next) return;
    const res = await GarantiasMaquilaService.actualizarEstatusMaquila(empresaId, m.id, next);
    if (!res.success) {
      toast.error(res.error || "No se pudo actualizar el estatus.");
      return;
    }
    toast.success(`Maquila actualizada a: ${MAQUILA_STATUS_META[next].label}`);
    await loadSectionData();
  };

  const handleChargeMaquilaToOrder = async (m: OrdenMaquila) => {
    if (chargingMaquilaId) return;
    setChargingMaquilaId(m.id);
    try {
      const res = await GarantiasMaquilaService.cargarMaquilaAOrden({
        empresaId,
        maquila: m,
      });
      if (!res.success) {
        toast.error(res.error || "No se pudo cargar a la orden.");
        return;
      }
      toast.success(`Maquila "${m.pieza_descripcion}" cargada a la cotización.`);
      await loadSectionData();
      await onRefreshOrder();
    } finally {
      setChargingMaquilaId(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Banner si esta orden ES una garantía / comeback */}
      {order?.es_garantia && (
        <div className="rounded-xl border border-purple-200 bg-purple-50/90 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="h-5 w-5 text-purple-700 shrink-0 mt-0.5" />
            <div className="text-xs text-purple-950 space-y-0.5">
              <p className="font-bold">
                Orden de Garantía / Retrabajo ({order.causa_garantia || "GARANTÍA"})
              </p>
              {order.notas_garantia && <p className="opacity-90">{order.notas_garantia}</p>}
              {Number(order.descuento_comision_garantia_mxn || 0) > 0 && (
                <p className="text-[11px] font-semibold text-purple-800">
                  Ajuste de comisión registrado: −${Number(order.descuento_comision_garantia_mxn).toLocaleString("es-MX")} MXN
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Barra compacta de acciones: Garantía + Maquila Externa */}
      {(canOpenWarranty || canCreateMaquila) && (
        <div className="flex flex-wrap items-center gap-2">
          {!order?.es_garantia && canOpenWarranty && (
            <button
              type="button"
              onClick={() => setGarantiaOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 px-3 text-xs font-bold text-purple-900 cursor-pointer active:scale-95"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-purple-700" />
              Abrir Garantía / Retrabajo
            </button>
          )}
          {canCreateMaquila && (
            <button
              type="button"
              onClick={() => setMaquilaOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 text-xs font-bold text-slate-800 cursor-pointer active:scale-95"
            >
              <Cog className="h-3.5 w-3.5 text-slate-600" />
              + Maquila Externa (Torno / Rectificadora)
            </button>
          )}
        </div>
      )}

      {/* Garantías hijas asociadas a esta orden */}
      {garantiasHijas.length > 0 && (
        <div className="rounded-xl border border-purple-200/80 bg-white p-3 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-purple-800">
            Garantías / Retrabajos Abiertos desde esta Orden ({garantiasHijas.length})
          </p>
          <div className="divide-y divide-slate-100 text-xs">
            {garantiasHijas.map((g) => (
              <div key={g.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-purple-800">
                    OS #{1000 + Number(g.folio || 0)}
                  </span>
                  <span className="ml-2 font-semibold text-slate-700">
                    {g.causa_garantia || "GARANTÍA"}
                  </span>
                  {g.notas_garantia && (
                    <span className="ml-2 text-slate-500">· {g.notas_garantia}</span>
                  )}
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                  {g.estado}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Control de piezas en Maquila Externa */}
      {maquilas.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <Cog className="h-3.5 w-3.5 text-slate-500" />
            Piezas en Maquila Externa ({maquilas.length})
          </p>
          <div className="divide-y divide-slate-100">
            {maquilas.map((m) => {
              const st = (m.estatus as MaquilaEstatus) || "ENVIADO";
              const meta = MAQUILA_STATUS_META[st] || MAQUILA_STATUS_META.ENVIADO;
              const nextStatus = getNextMaquilaStatus(st);
              const overdue = isMaquilaOverdue(m.fecha_promesa, m.estatus);

              return (
                <div
                  key={m.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900">{m.pieza_descripcion}</span>
                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                      {overdue && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          <AlertTriangle className="h-3 w-3" /> Atrasada
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {m.trabajo_solicitado} · <strong>{m.taller_externo_nombre}</strong> · Costo{" "}
                      <span className="font-mono">${Number(m.costo_maquila).toLocaleString("es-MX")}</span> → Cliente{" "}
                      <span className="font-mono font-bold text-emerald-700">
                        ${Number(m.precio_cliente).toLocaleString("es-MX")}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {nextStatus && (
                      <button
                        type="button"
                        onClick={() => void handleAdvanceMaquila(m)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 text-[11px] font-bold text-white cursor-pointer"
                      >
                        <ArrowRight className="h-3 w-3" />
                        {MAQUILA_STATUS_META[nextStatus].label}
                      </button>
                    )}
                    {!m.cargado_a_orden && Number(m.precio_cliente) > 0 ? (
                      <button
                        type="button"
                        disabled={chargingMaquilaId === m.id}
                        onClick={() => void handleChargeMaquilaToOrder(m)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-2.5 text-[11px] font-bold text-emerald-800 disabled:opacity-50 cursor-pointer"
                      >
                        {chargingMaquilaId === m.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Plus className="h-3 w-3" />
                        )}{" "}
                        Cargar a Orden
                      </button>
                    ) : m.cargado_a_orden ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> En cotización
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Slide-over Drawer 1: Abrir Orden de Garantía / Comeback */}
      {garantiaOpen && (
        <div
          className="fixed inset-0 z-[80] flex justify-end bg-slate-950/50"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingGarantia) setGarantiaOpen(false);
          }}
        >
          <form
            onSubmit={handleOpenGarantia}
            className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl border-l border-slate-200"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Abrir Orden de Garantía
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ligada a OS #{1000 + Number(order?.folio || 0)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGarantiaOpen(false)}
                className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase text-slate-600">
                  Causa Raíz de la Garantía *
                </label>
                {(["FALLA_PIEZA", "ERROR_INSTALACION", "NO_PROCEDE"] as CausaGarantia[]).map(
                  (c) => {
                    const p = evaluateGarantiaPolicy(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCausa(c)}
                        className={`w-full rounded-xl border p-3 text-left transition-all cursor-pointer ${
                          causa === c
                            ? "border-purple-600 bg-purple-50/70 ring-1 ring-purple-600"
                            : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <p className="text-xs font-bold text-slate-900">{p.label}</p>
                        <p className="text-[11px] text-slate-600 mt-0.5">{p.guidance}</p>
                      </button>
                    );
                  }
                )}
              </div>

              {policy.reclamarAProveedor && orderCompras.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                    Marcar Ticket de Proveedor EN RECLAMACIÓN (Opcional)
                  </label>
                  <select
                    value={compraReclamoId}
                    onChange={(e) => setCompraReclamoId(e.target.value)}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="">No vincular ticket por ahora</option>
                    {orderCompras.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        Nota #{c.folio_ticket_nota} · {c.proveedores?.nombre_comercial || "Proveedor"} ($
                        {Number(c.monto_costo || 0).toLocaleString("es-MX")})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {policy.afectaComisionMecanico && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Mecánico Responsable
                    </label>
                    <select
                      value={mecanicoRespId}
                      onChange={(e) => setMecanicoRespId(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                    >
                      <option value="">Sin asignar</option>
                      {mechanics.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Ajuste Comisión ($ MXN)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={descuentoComision}
                      onChange={(e) => setDescuentoComision(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs font-mono font-bold"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  Descripción de la Falla / Motivo *
                </label>
                <textarea
                  rows={3}
                  required
                  value={motivoGarantia}
                  onChange={(e) => setMotivoGarantia(e.target.value)}
                  placeholder="Ej. Cliente regresa por rechinido en balata delantera izquierda instalada hace 12 días..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 flex gap-3">
              <button
                type="button"
                onClick={() => setGarantiaOpen(false)}
                className="h-12 flex-1 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingGarantia}
                className="h-12 flex-[1.6] inline-flex items-center justify-center gap-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-sm font-bold text-white disabled:opacity-50"
              >
                {savingGarantia ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                Crear Orden Garantía
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Slide-over Drawer 2: Enviar Pieza a Maquila Externa */}
      {maquilaOpen && (
        <div
          className="fixed inset-0 z-[80] flex justify-end bg-slate-950/50"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingMaquila) setMaquilaOpen(false);
          }}
        >
          <form
            onSubmit={handleCreateMaquila}
            className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl border-l border-slate-200"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                  <Cog className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Registrar Maquila Externa
                  </h3>
                  <p className="text-xs text-slate-500">
                    Torno, rectificadora, laboratorio de inyectores, etc.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMaquilaOpen(false)}
                className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Taller Externo / Proveedor *
                </label>
                <input
                  type="text"
                  required
                  value={tallerExterno}
                  onChange={(e) => setTallerExterno(e.target.value)}
                  placeholder="Ej. Rectificadora Industrial del Norte"
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Pieza Enviada *
                </label>
                <input
                  type="text"
                  required
                  value={piezaDesc}
                  onChange={(e) => setPiezaDesc(e.target.value)}
                  placeholder="Ej. Par de discos delanteros / Cabeza motor 4 cil."
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Trabajo Solicitado *
                </label>
                <input
                  type="text"
                  required
                  value={trabajoSol}
                  onChange={(e) => setTrabajoSol(e.target.value)}
                  placeholder="Ej. Rectificado y cepillado de superficie"
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Costo Maquila ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={costoMaq}
                    onChange={(e) => setCostoMaq(e.target.value)}
                    placeholder="400"
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-emerald-700 mb-1">
                    Precio Cliente ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={precioCli}
                    onChange={(e) => setPrecioCli(e.target.value)}
                    placeholder="650"
                    className="h-11 w-full rounded-xl border border-emerald-300 px-3 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              {(Number(costoMaq) > 0 || Number(precioCli) > 0) && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                    maquilaMargin.hasLoss
                      ? "bg-rose-50 text-rose-800 border border-rose-200"
                      : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  }`}
                >
                  Utilidad maquila: ${maquilaMargin.utilidad.toLocaleString("es-MX")} MXN (
                  {maquilaMargin.margenPorcentaje.toFixed(0)}%)
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Fecha Promesa de Entrega (Opcional)
                </label>
                <input
                  type="datetime-local"
                  value={fechaPromesa}
                  onChange={(e) => setFechaPromesa(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Notas (Opcional)
                </label>
                <input
                  type="text"
                  value={notasMaq}
                  onChange={(e) => setNotasMaq(e.target.value)}
                  placeholder="Ej. Entregó chofer Juan con nota #412"
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 flex gap-3">
              <button
                type="button"
                onClick={() => setMaquilaOpen(false)}
                className="h-12 flex-1 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingMaquila}
                className="h-12 flex-[1.6] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-sm font-bold text-white disabled:opacity-50"
              >
                {savingMaquila ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cog className="h-4 w-4" />}
                Registrar Envío
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
