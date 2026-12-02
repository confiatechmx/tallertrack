"use client";

import React, { useMemo, useState } from "react";
import {
  Search,
  X,
  DollarSign,
  Eye,
  Building2,
  Copy,
  FileSpreadsheet,
  Printer,
  MessageSquare,
  Plus,
  Pencil,
  Trash2,
  ExternalLink,
  ArrowUpRight,
  ArrowDownLeft,
  Clock,
  CheckCircle2,
  Receipt,
  CreditCard,
  ListChecks,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { CustomSelect, SelectOption } from "@/components/ui/Select";
import { SkeletonCard, SkeletonTableRow } from "@/components/ui/Skeleton";
import type {
  Proveedor,
  CompraConProveedor,
  AbonoConRelaciones,
} from "@/services/proveedorService";
import { EstadoCuentaProveedorExportService } from "@/services/estadoCuentaProveedorExportService";
import {
  addDaysLocal,
  calcularAntiguedadSaldos,
  calcularEstadoVencimiento,
  construirKardexProveedor,
  construirMensajeWhatsAppConciliacion,
  getCategoriaConfig,
  getLocalDateString,
} from "@/lib/proveedoresUtils";

export type RangoFechasKey = "30D" | "90D" | "ANIO" | "TODO";
export type EstadoCuentaSubTab = "notas" | "kardex" | "abonos";

interface EstadoCuentaTabProps {
  empresaNombre: string;
  proveedores: Proveedor[];
  compras: CompraConProveedor[];
  abonos: AbonoConRelaciones[];
  loading: boolean;
  selectedProveedorId: string;
  onSelectProveedor: (id: string) => void;
  filtroEstatusPago: string;
  onFiltroEstatusPagoChange: (est: string) => void;
  rangoFechas: RangoFechasKey;
  onRangoFechasChange: (rango: RangoFechasKey) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedTicketIds: Set<string>;
  onToggleTicket: (compra: CompraConProveedor) => void;
  onSelectAllTickets: (comprasElegibles: CompraConProveedor[]) => void;
  onClearSelectedTickets: () => void;
  onOpenTicketDetalle: (compra: CompraConProveedor) => void;
  onPagarSeleccionados: (tickets: CompraConProveedor[]) => void;
  onNuevaCompraProveedor: (proveedorId?: string) => void;
  onAbonarProveedor: (proveedorId?: string) => void;
  onEditarProveedor: (proveedor: Proveedor) => void;
  onEliminarProveedor?: (proveedor: Proveedor) => void;
}

const ESTATUS_OPTIONS: SelectOption<string>[] = [
  { value: "TODOS", label: "Todos los Estatus" },
  { value: "PENDIENTE", label: "Pendiente (Crédito)", dotColor: "bg-amber-500" },
  { value: "PARCIAL", label: "Pago Parcial", dotColor: "bg-blue-500" },
  { value: "VENCIDO", label: "Solo Vencidas", dotColor: "bg-rose-500" },
  { value: "PAGADO", label: "Pagado", dotColor: "bg-emerald-500" },
  { value: "CANCELADO", label: "Cancelado / Anulado", dotColor: "bg-zinc-400" },
];

const RANGO_OPTIONS: SelectOption<RangoFechasKey>[] = [
  { value: "30D", label: "Últimos 30 días" },
  { value: "90D", label: "Últimos 90 días" },
  { value: "ANIO", label: "Este año" },
  { value: "TODO", label: "Todo el historial" },
];

export const EstadoCuentaTab = React.memo(function EstadoCuentaTab({
  empresaNombre,
  proveedores,
  compras,
  abonos,
  loading,
  selectedProveedorId,
  onSelectProveedor,
  filtroEstatusPago,
  onFiltroEstatusPagoChange,
  rangoFechas,
  onRangoFechasChange,
  searchQuery,
  onSearchChange,
  selectedTicketIds,
  onToggleTicket,
  onSelectAllTickets,
  onClearSelectedTickets,
  onOpenTicketDetalle,
  onPagarSeleccionados,
  onNuevaCompraProveedor,
  onAbonarProveedor,
  onEditarProveedor,
  onEliminarProveedor,
}: EstadoCuentaTabProps) {
  const [subTab, setSubTab] = useState<EstadoCuentaSubTab>("notas");
  const [exportingExcel, setExportingExcel] = useState(false);

  const hoy = getLocalDateString();

  const fechaCorteDesde = useMemo(() => {
    if (rangoFechas === "30D") return addDaysLocal(hoy, -30);
    if (rangoFechas === "90D") return addDaysLocal(hoy, -90);
    if (rangoFechas === "ANIO") return `${hoy.slice(0, 4)}-01-01`;
    return null;
  }, [rangoFechas, hoy]);

  const proveedorOptions: SelectOption<string>[] = useMemo(
    () => [
      { value: "TODOS", label: "Todos los Proveedores" },
      ...proveedores.map((p) => ({
        value: p.id,
        label: p.nombre_comercial,
        dotColor: Number(p.saldo_deudor_actual || 0) > 0 ? "bg-amber-500" : "bg-emerald-500",
      })),
    ],
    [proveedores]
  );

  const selectedProveedor = useMemo(
    () =>
      selectedProveedorId !== "TODOS"
        ? proveedores.find((p) => p.id === selectedProveedorId) || null
        : null,
    [proveedores, selectedProveedorId]
  );

  // Todas las compras y abonos del proveedor seleccionado (sin filtro de fecha) para Aging y Kardex exacto
  const comprasProveedorCompleta = useMemo(() => {
    if (!selectedProveedor) return [];
    return compras.filter((c) => c.proveedor_id === selectedProveedor.id);
  }, [compras, selectedProveedor]);

  const abonosProveedorCompleto = useMemo(() => {
    if (!selectedProveedor) return [];
    return abonos.filter((a) => a.proveedor_id === selectedProveedor.id);
  }, [abonos, selectedProveedor]);

  const agingProveedor = useMemo(
    () => calcularAntiguedadSaldos(comprasProveedorCompleta, hoy),
    [comprasProveedorCompleta, hoy]
  );

  const kardexProveedor = useMemo(
    () => construirKardexProveedor(comprasProveedorCompleta, abonosProveedorCompleto),
    [comprasProveedorCompleta, abonosProveedorCompleto]
  );

  // Filtrado de Compras para tabla/tarjetas
  const comprasFiltradas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return compras.filter((c) => {
      if (selectedProveedorId !== "TODOS" && c.proveedor_id !== selectedProveedorId) {
        return false;
      }
      if (fechaCorteDesde && c.fecha_compra < fechaCorteDesde) {
        return false;
      }
      if (filtroEstatusPago === "VENCIDO") {
        const venc = calcularEstadoVencimiento(
          c.fecha_limite_pago,
          c.monto_saldo_pendiente,
          c.estatus_pago,
          hoy
        );
        if (venc.estado !== "VENCIDO") return false;
      } else if (filtroEstatusPago !== "TODOS" && c.estatus_pago !== filtroEstatusPago) {
        return false;
      }
      if (q) {
        const matchFolio = c.folio_ticket_nota.toLowerCase().includes(q);
        const matchDesc = c.descripcion.toLowerCase().includes(q);
        const matchProv = c.proveedor?.nombre_comercial.toLowerCase().includes(q) || false;
        if (!matchFolio && !matchDesc && !matchProv) return false;
      }
      return true;
    });
  }, [compras, selectedProveedorId, fechaCorteDesde, filtroEstatusPago, searchQuery, hoy]);

  // Filtrado de Abonos (SIEMPRE respeta proveedor seleccionado, rango de fechas y búsqueda)
  const abonosFiltrados = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return abonos.filter((a) => {
      if (selectedProveedorId !== "TODOS" && a.proveedor_id !== selectedProveedorId) {
        return false;
      }
      if (fechaCorteDesde) {
        const fechaSolo = String(a.fecha_abono || "").slice(0, 10);
        if (fechaSolo && fechaSolo < fechaCorteDesde) return false;
      }
      if (q) {
        const matchRef = a.referencia?.toLowerCase().includes(q) || false;
        const matchProv = a.proveedor?.nombre_comercial.toLowerCase().includes(q) || false;
        const matchTicket = a.compra?.folio_ticket_nota?.toLowerCase().includes(q) || false;
        const matchMetodo = a.metodo_pago.toLowerCase().includes(q);
        if (!matchRef && !matchProv && !matchTicket && !matchMetodo) return false;
      }
      return true;
    });
  }, [abonos, selectedProveedorId, fechaCorteDesde, searchQuery]);

  // Movimientos Kardex filtrados por fecha/búsqueda
  const kardexMovimientosFiltrados = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return kardexProveedor.movimientos.filter((m) => {
      if (fechaCorteDesde && m.fechaOrden < fechaCorteDesde) return false;
      if (q) {
        const matchFolio = m.folioOReferencia.toLowerCase().includes(q);
        const matchConcepto = m.concepto.toLowerCase().includes(q);
        if (!matchFolio && !matchConcepto) return false;
      }
      return true;
    });
  }, [kardexProveedor.movimientos, fechaCorteDesde, searchQuery]);

  // Control de selección multi-ticket: solo tickets de un mismo proveedor a la vez
  const ticketsSeleccionados = useMemo(
    () => compras.filter((c) => selectedTicketIds.has(c.id)),
    [compras, selectedTicketIds]
  );

  const proveedorBloqueadoPorSeleccion = ticketsSeleccionados[0]?.proveedor_id || null;

  const comprasElegiblesSelectAll = useMemo(() => {
    return comprasFiltradas.filter((c) => {
      if (c.estatus_pago === "CANCELADO" || Number(c.monto_saldo_pendiente || 0) <= 0) {
        return false;
      }
      if (proveedorBloqueadoPorSeleccion) {
        return c.proveedor_id === proveedorBloqueadoPorSeleccion;
      }
      if (selectedProveedorId !== "TODOS") {
        return c.proveedor_id === selectedProveedorId;
      }
      // En "Todos los Proveedores", si no hay selección previa, limitar Select All al proveedor del primer ticket elegible
      const firstPendiente = comprasFiltradas.find(
        (x) => x.estatus_pago !== "CANCELADO" && Number(x.monto_saldo_pendiente || 0) > 0
      );
      return firstPendiente ? c.proveedor_id === firstPendiente.proveedor_id : false;
    });
  }, [comprasFiltradas, proveedorBloqueadoPorSeleccion, selectedProveedorId]);

  const totalSeleccionadoMXN = useMemo(
    () =>
      ticketsSeleccionados.reduce(
        (acc, c) => acc + Number(c.monto_saldo_pendiente || 0),
        0
      ),
    [ticketsSeleccionados]
  );

  const handleCopyClabe = async (clabe: string) => {
    try {
      await navigator.clipboard.writeText(clabe);
      toast.success("CLABE copiada al portapapeles");
    } catch {
      toast.error("No se pudo copiar la CLABE");
    }
  };

  const handleExportExcel = async () => {
    if (!selectedProveedor) return;
    setExportingExcel(true);
    try {
      await EstadoCuentaProveedorExportService.exportarEstadoCuentaExcel({
        empresaNombre,
        proveedor: selectedProveedor,
        compras: comprasProveedorCompleta,
        abonos: abonosProveedorCompleto,
        aging: agingProveedor,
        kardex: kardexProveedor,
      });
      toast.success("Estado de cuenta exportado a Excel");
    } catch (err: any) {
      toast.error(err.message || "Error al exportar a Excel");
    } finally {
      setExportingExcel(false);
    }
  };

  const handlePrintPdf = () => {
    if (!selectedProveedor) return;
    const opened = EstadoCuentaProveedorExportService.imprimirEstadoCuentaPDF({
      empresaNombre,
      proveedor: selectedProveedor,
      compras: comprasProveedorCompleta,
      abonos: abonosProveedorCompleto,
      aging: agingProveedor,
      kardex: kardexProveedor,
    });
    if (!opened) {
      toast.error("Permite las ventanas emergentes para imprimir el Estado de Cuenta");
    }
  };

  const whatsappConciliacionUrl = useMemo(() => {
    if (!selectedProveedor) return null;
    const tel = (selectedProveedor.whatsapp || selectedProveedor.telefono || "").replace(
      /[^0-9]/g,
      ""
    );
    if (!tel) return null;
    const pendientes = comprasProveedorCompleta.filter(
      (c) => c.estatus_pago !== "CANCELADO" && Number(c.monto_saldo_pendiente || 0) > 0
    );
    const msg = construirMensajeWhatsAppConciliacion({
      empresaNombre,
      proveedorNombre: selectedProveedor.nombre_comercial,
      saldoDeudor: Number(selectedProveedor.saldo_deudor_actual || 0),
      comprasPendientes: pendientes,
      aging: agingProveedor,
    });
    const fullPhone = tel.startsWith("52") ? tel : `52${tel}`;
    return `https://wa.me/${fullPhone}?text=${encodeURIComponent(msg)}`;
  }, [selectedProveedor, comprasProveedorCompleta, empresaNombre, agingProveedor]);

  const renderVencimientoBadge = (compra: CompraConProveedor) => {
    const est = calcularEstadoVencimiento(
      compra.fecha_limite_pago,
      compra.monto_saldo_pendiente,
      compra.estatus_pago,
      hoy
    );
    const variant =
      est.estado === "VENCIDO"
        ? "destructive"
        : est.estado === "VENCE_HOY" || est.estado === "POR_VENCER"
        ? "warning"
        : est.estado === "LIQUIDADO"
        ? "success"
        : "neutral";

    return (
      <div className="flex flex-col items-start lg:items-center gap-0.5">
        <Badge variant={variant} size="sm">
          {est.label}
        </Badge>
        {compra.fecha_limite_pago && est.estado !== "LIQUIDADO" && est.estado !== "CANCELADO" && (
          <span className="text-[10px] font-mono text-zinc-600">{compra.fecha_limite_pago}</span>
        )}
      </div>
    );
  };

  const renderEstatusPagoBadge = (estatus: string) => {
    const variant =
      estatus === "PAGADO"
        ? "success"
        : estatus === "PARCIAL"
        ? "info"
        : estatus === "CANCELADO"
        ? "destructive"
        : "warning";
    return (
      <Badge variant={variant} size="sm">
        {estatus}
      </Badge>
    );
  };

  return (
    <div className="space-y-4">
      {/* ===================================================================== */}
      {/* ENCABEZADO EJECUTIVO CUANDO HAY UN PROVEEDOR SELECCIONADO */}
      {/* ===================================================================== */}
      {selectedProveedor && (
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-xl border border-blue-200">
                  <Building2 className="w-5 h-5" />
                </div>
                <h2 className="text-lg sm:text-xl font-black text-zinc-900 tracking-tight">
                  Estado de Cuenta: {selectedProveedor.nombre_comercial}
                </h2>
                <Badge variant={getCategoriaConfig(selectedProveedor.categoria).badgeVariant} size="sm">
                  {getCategoriaConfig(selectedProveedor.categoria).shortLabel}
                </Badge>
                <Badge variant={selectedProveedor.dias_credito > 0 ? "outline" : "neutral"} size="sm">
                  {selectedProveedor.dias_credito > 0
                    ? `${selectedProveedor.dias_credito} días de crédito`
                    : "Contado"}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-700">
                {selectedProveedor.razon_social && (
                  <span>
                    Razón Social: <strong className="text-zinc-900">{selectedProveedor.razon_social}</strong>
                  </span>
                )}
                {selectedProveedor.rfc && (
                  <span className="font-mono">
                    RFC: <strong className="text-zinc-900">{selectedProveedor.rfc}</strong>
                  </span>
                )}
                {selectedProveedor.contacto_nombre && (
                  <span>
                    Asesor: <strong className="text-zinc-900">{selectedProveedor.contacto_nombre}</strong>
                  </span>
                )}
                {selectedProveedor.telefono && (
                  <span className="font-mono">
                    Tel: <strong className="text-zinc-900">{selectedProveedor.telefono}</strong>
                  </span>
                )}
              </div>

              {/* Datos bancarios SPEI con copia rápida */}
              {(selectedProveedor.banco || selectedProveedor.clabe || selectedProveedor.numero_cuenta) && (
                <div className="inline-flex flex-wrap items-center gap-2 px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs">
                  <span className="font-bold text-zinc-700">SPEI:</span>
                  {selectedProveedor.banco && (
                    <span className="font-semibold text-zinc-900">{selectedProveedor.banco}</span>
                  )}
                  {selectedProveedor.clabe && (
                    <button
                      type="button"
                      onClick={() => handleCopyClabe(selectedProveedor.clabe!)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-blue-50 text-zinc-900 border border-zinc-300 rounded-lg font-mono font-bold cursor-pointer transition-colors"
                      title="Copiar CLABE"
                    >
                      <span>CLABE: {selectedProveedor.clabe}</span>
                      <Copy className="w-3.5 h-3.5 text-blue-600" />
                    </button>
                  )}
                  {selectedProveedor.numero_cuenta && (
                    <span className="font-mono text-zinc-700">
                      Cta: {selectedProveedor.numero_cuenta}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Acciones Rápidas del Estado de Cuenta */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="default"
                className="h-11"
                onClick={() => onEditarProveedor(selectedProveedor)}
                leftIcon={<Pencil className="w-4 h-4" />}
              >
                Editar
              </Button>
              {onEliminarProveedor && (
                <Button
                  variant="outline"
                  size="default"
                  className="h-11 text-rose-700 border-rose-200 hover:bg-rose-50 hover:text-rose-800"
                  onClick={() => onEliminarProveedor(selectedProveedor)}
                  leftIcon={<Trash2 className="w-4 h-4" />}
                >
                  Eliminar
                </Button>
              )}
              <Button
                variant="outline"
                size="default"
                className="h-11"
                loading={exportingExcel}
                onClick={handleExportExcel}
                leftIcon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
              >
                Excel
              </Button>
              <Button
                variant="outline"
                size="default"
                className="h-11"
                onClick={handlePrintPdf}
                leftIcon={<Printer className="w-4 h-4 text-zinc-700" />}
              >
                PDF / Imprimir
              </Button>
              {whatsappConciliacionUrl && (
                <a
                  href={whatsappConciliacionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-11 px-4 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  Conciliar WhatsApp
                </a>
              )}
              <Button
                variant="secondary"
                size="default"
                className="h-11 font-bold"
                onClick={() => onNuevaCompraProveedor(selectedProveedor.id)}
                leftIcon={<Plus className="w-4 h-4 text-blue-600" />}
              >
                Compra
              </Button>
              {Number(selectedProveedor.saldo_deudor_actual || 0) > 0 && (
                <Button
                  variant="success"
                  size="default"
                  className="h-11 font-bold"
                  onClick={() => onAbonarProveedor(selectedProveedor.id)}
                  leftIcon={<DollarSign className="w-4 h-4" />}
                >
                  Abonar
                </Button>
              )}
            </div>
          </div>

          {/* Panel de Salud Crediticia, Antigüedad (Aging) y Conciliación */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-3 border-t border-zinc-200">
            <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200">
              <span className="text-[11px] font-bold uppercase text-zinc-600 block">
                Saldo Actual
              </span>
              <span
                className={`text-lg font-black font-mono mt-0.5 block ${
                  Number(selectedProveedor.saldo_deudor_actual || 0) > 0
                    ? "text-amber-800"
                    : "text-emerald-700"
                }`}
              >
                ${Number(selectedProveedor.saldo_deudor_actual || 0).toLocaleString("es-MX", {
                  minimumFractionDigits: 2,
                })}
              </span>
              {selectedProveedor.limite_credito > 0 && (
                <span className="text-[11px] text-zinc-600 font-mono">
                  Disp: $
                  {Math.max(
                    0,
                    Number(selectedProveedor.limite_credito) -
                      Number(selectedProveedor.saldo_deudor_actual || 0)
                  ).toLocaleString("es-MX")}
                </span>
              )}
            </div>

            <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200">
              <span className="text-[11px] font-bold uppercase text-emerald-900 block">
                Al Corriente
              </span>
              <span className="text-lg font-black font-mono text-emerald-800 mt-0.5 block">
                ${agingProveedor.alCorriente.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
              </span>
              <span className="text-[11px] text-emerald-800">
                {agingProveedor.conteoPorVencer > 0
                  ? `${agingProveedor.conteoPorVencer} por vencer (7d)`
                  : "En plazo"}
              </span>
            </div>

            <div className="p-3 bg-amber-50/80 rounded-xl border border-amber-200">
              <span className="text-[11px] font-bold uppercase text-amber-900 block">
                Vencido 1–15d
              </span>
              <span className="text-lg font-black font-mono text-amber-800 mt-0.5 block">
                ${agingProveedor.vencido1a15.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="p-3 bg-orange-50/80 rounded-xl border border-orange-200">
              <span className="text-[11px] font-bold uppercase text-orange-900 block">
                Vencido 16–30d
              </span>
              <span className="text-lg font-black font-mono text-orange-800 mt-0.5 block">
                ${agingProveedor.vencido16a30.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="p-3 bg-rose-50/80 rounded-xl border border-rose-200">
              <span className="text-[11px] font-bold uppercase text-rose-900 block">
                Vencido +30d
              </span>
              <span className="text-lg font-black font-mono text-rose-700 mt-0.5 block">
                ${agingProveedor.vencidoMas30.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="p-3 bg-zinc-900 text-white rounded-xl flex flex-col justify-between">
              <span className="text-[10px] font-bold uppercase text-zinc-300 block">
                Conciliación Kardex
              </span>
              <div className="text-[11px] font-mono space-y-0.5 mt-1">
                <div className="flex justify-between">
                  <span className="text-zinc-300">Cargos:</span>
                  <span>${kardexProveedor.totalCargosCredito.toLocaleString("es-MX")}</span>
                </div>
                <div className="flex justify-between text-emerald-400">
                  <span>Abonos:</span>
                  <span>-${kardexProveedor.totalAbonos.toLocaleString("es-MX")}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* CONTENEDOR PRINCIPAL DE FILTROS + SUB-PESTAÑAS + CONTENIDO */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs p-4 sm:p-5 space-y-4">
        {/* Sub-pestañas del Estado de Cuenta */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-zinc-200">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            <button
              type="button"
              onClick={() => setSubTab("notas")}
              className={`h-10 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                subTab === "notas"
                  ? "bg-zinc-900 text-white"
                  : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
              }`}
            >
              <Receipt className="w-4 h-4" />
              <span>Notas y Facturas ({comprasFiltradas.length})</span>
            </button>

            {selectedProveedor && (
              <button
                type="button"
                onClick={() => setSubTab("kardex")}
                className={`h-10 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  subTab === "kardex"
                    ? "bg-zinc-900 text-white"
                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
                }`}
              >
                <ListChecks className="w-4 h-4" />
                <span>Kardex Cronológico ({kardexMovimientosFiltrados.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSubTab("abonos")}
              className={`h-10 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                subTab === "abonos"
                  ? "bg-zinc-900 text-white"
                  : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
              }`}
            >
              <CreditCard className="w-4 h-4" />
              <span>Abonos Realizados ({abonosFiltrados.length})</span>
            </button>
          </div>

          {selectedProveedorId !== "TODOS" && (
            <button
              type="button"
              onClick={() => {
                onSelectProveedor("TODOS");
                setSubTab("notas");
              }}
              className="text-xs font-bold text-blue-700 hover:underline self-start lg:self-auto cursor-pointer"
            >
              Ver todos los proveedores
            </button>
          )}
        </div>

        {/* Barra de Filtros */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <CustomSelect
              value={selectedProveedorId}
              onChange={(val) => {
                onSelectProveedor(val);
                if (val === "TODOS" && subTab === "kardex") setSubTab("notas");
              }}
              options={proveedorOptions}
              searchable
              searchPlaceholder="Buscar proveedor..."
              variant="default"
              triggerClassName="h-11 min-w-[220px]"
            />

            {subTab === "notas" && (
              <CustomSelect
                value={filtroEstatusPago}
                onChange={onFiltroEstatusPagoChange}
                options={ESTATUS_OPTIONS}
                variant="default"
                triggerClassName="h-11 min-w-[180px]"
              />
            )}

            <CustomSelect
              value={rangoFechas}
              onChange={onRangoFechasChange}
              options={RANGO_OPTIONS}
              variant="default"
              triggerClassName="h-11 min-w-[165px]"
            />
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Buscar folio, nota, refacción o referencia..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full h-11 pl-10 pr-9 bg-zinc-50 border border-zinc-300 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 text-zinc-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-900 cursor-pointer"
                title="Limpiar búsqueda"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* =================================================================== */}
        {/* SUB-TAB 1: NOTAS Y FACTURAS */}
        {/* =================================================================== */}
        {subTab === "notas" && (
          <>
            {proveedorBloqueadoPorSeleccion && selectedProveedorId === "TODOS" && (
              <div className="px-3.5 py-2.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-medium">
                  <AlertCircle className="w-4 h-4 text-blue-600 shrink-0" />
                  Selección multi-ticket bloqueada al proveedor{" "}
                  <strong>{ticketsSeleccionados[0]?.proveedor?.nombre_comercial}</strong> para garantizar
                  un pago único limpio.
                </span>
                <button
                  type="button"
                  onClick={onClearSelectedTickets}
                  className="font-bold text-blue-800 hover:underline shrink-0 cursor-pointer"
                >
                  Limpiar selección
                </button>
              </div>
            )}

            {/* Desktop Table (lg+) */}
            <div className="hidden lg:block overflow-x-auto border border-zinc-200 rounded-xl">
              <table className="w-full text-left text-xs text-zinc-700">
                <thead className="bg-zinc-50 text-zinc-800 font-bold uppercase text-[11px] tracking-wider border-b border-zinc-200">
                  <tr>
                    <th className="py-3 px-3 w-10 text-center">
                      <input
                        type="checkbox"
                        title="Seleccionar todos los tickets elegibles con saldo"
                        checked={
                          comprasElegiblesSelectAll.length > 0 &&
                          comprasElegiblesSelectAll.every((c) => selectedTicketIds.has(c.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            onSelectAllTickets(comprasElegiblesSelectAll);
                          } else {
                            onClearSelectedTickets();
                          }
                        }}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-3">Fecha</th>
                    <th className="py-3 px-3">Folio / Ticket</th>
                    <th className="py-3 px-3">Proveedor</th>
                    <th className="py-3 px-3">Descripción / Refacción</th>
                    <th className="py-3 px-3 text-right">Costo Total</th>
                    <th className="py-3 px-3 text-right">Saldo Pendiente</th>
                    <th className="py-3 px-3 text-center">Vencimiento</th>
                    <th className="py-3 px-3 text-center">Estatus</th>
                    <th className="py-3 px-3 text-center">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <SkeletonTableRow key={i} columns={10} />
                    ))
                  ) : comprasFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-zinc-600 text-sm">
                        No se encontraron compras con los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    comprasFiltradas.map((compra) => {
                      const saldo = Number(compra.monto_saldo_pendiente || 0);
                      const isCancelado = compra.estatus_pago === "CANCELADO";
                      const esOtroProveedor =
                        Boolean(proveedorBloqueadoPorSeleccion) &&
                        compra.proveedor_id !== proveedorBloqueadoPorSeleccion;
                      const seleccionable = !isCancelado && saldo > 0 && !esOtroProveedor;
                      const isChecked = selectedTicketIds.has(compra.id);

                      return (
                        <tr
                          key={compra.id}
                          onClick={() => onOpenTicketDetalle(compra)}
                          className={`hover:bg-sky-50/70 transition-colors cursor-pointer group ${
                            isChecked ? "bg-blue-50/60" : isCancelado ? "opacity-60 bg-zinc-50" : ""
                          }`}
                        >
                          <td className="py-3 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                            {saldo > 0 && !isCancelado ? (
                              <input
                                type="checkbox"
                                disabled={!seleccionable}
                                checked={isChecked}
                                onChange={() => onToggleTicket(compra)}
                                title={
                                  esOtroProveedor
                                    ? "Solo puedes combinar tickets del mismo proveedor"
                                    : "Seleccionar ticket para pago"
                                }
                                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-600 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                              />
                            ) : (
                              <span className="text-zinc-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono font-medium text-zinc-900 whitespace-nowrap">
                            {compra.fecha_compra}
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-blue-700 group-hover:text-blue-900 whitespace-nowrap">
                            #{compra.folio_ticket_nota}
                          </td>
                          <td className="py-3 px-3 font-semibold text-zinc-900">
                            {compra.proveedor?.nombre_comercial || "Proveedor"}
                          </td>
                          <td className="py-3 px-3 text-zinc-800 max-w-xs truncate" title={compra.descripcion}>
                            {compra.descripcion}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-zinc-900 whitespace-nowrap">
                            ${Number(compra.monto_costo).toLocaleString("es-MX", {
                              minimumFractionDigits: 2,
                            })}
                          </td>
                          <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                            <span
                              className={`font-black ${
                                saldo > 0 && !isCancelado ? "text-amber-800" : "text-emerald-700"
                              }`}
                            >
                              ${saldo.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            {renderVencimientoBadge(compra)}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            {renderEstatusPagoBadge(compra.estatus_pago)}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenTicketDetalle(compra);
                              }}
                              className="px-3 py-1.5 bg-zinc-100 hover:bg-blue-100 text-zinc-900 hover:text-blue-900 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer border border-zinc-200"
                            >
                              <Eye className="w-3.5 h-3.5 text-blue-600" />
                              <span>Ver</span>
                              {compra.evidencia_url && (
                                <span
                                  className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                                  title="Comprobante digital adjunto"
                                />
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile / Tablet Cards (< 1024px) */}
            <div className="block lg:hidden space-y-3">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
              ) : comprasFiltradas.length === 0 ? (
                <div className="py-12 text-center text-zinc-600 text-sm bg-zinc-50 rounded-xl border border-zinc-200">
                  No se encontraron compras con los filtros seleccionados.
                </div>
              ) : (
                comprasFiltradas.map((compra) => {
                  const saldo = Number(compra.monto_saldo_pendiente || 0);
                  const isCancelado = compra.estatus_pago === "CANCELADO";
                  const esOtroProveedor =
                    Boolean(proveedorBloqueadoPorSeleccion) &&
                    compra.proveedor_id !== proveedorBloqueadoPorSeleccion;
                  const seleccionable = !isCancelado && saldo > 0 && !esOtroProveedor;
                  const isChecked = selectedTicketIds.has(compra.id);

                  return (
                    <div
                      key={compra.id}
                      onClick={() => onOpenTicketDetalle(compra)}
                      className={`p-4 rounded-2xl border shadow-2xs space-y-3 transition-colors cursor-pointer ${
                        isChecked
                          ? "bg-blue-50/70 border-blue-400"
                          : "bg-white border-zinc-200 hover:border-zinc-300"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          {saldo > 0 && !isCancelado && (
                            <input
                              type="checkbox"
                              disabled={!seleccionable}
                              checked={isChecked}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() => onToggleTicket(compra)}
                              className="w-5 h-5 rounded text-blue-600 cursor-pointer disabled:opacity-30"
                            />
                          )}
                          <div>
                            <span className="font-mono font-black text-sm text-blue-700">
                              #{compra.folio_ticket_nota}
                            </span>
                            <p className="text-xs font-bold text-zinc-900">
                              {compra.proveedor?.nombre_comercial || "Proveedor"}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          {renderEstatusPagoBadge(compra.estatus_pago)}
                          <span className="text-[11px] font-mono text-zinc-600">
                            {compra.fecha_compra}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-zinc-800 line-clamp-2">{compra.descripcion}</p>

                      <div className="flex items-center justify-between pt-2 border-t border-zinc-100">
                        <div>{renderVencimientoBadge(compra)}</div>
                        <div className="text-right font-mono">
                          <span className="text-[11px] text-zinc-600 block">
                            Total: ${Number(compra.monto_costo).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                          </span>
                          <span
                            className={`text-sm font-black ${
                              saldo > 0 && !isCancelado ? "text-amber-800" : "text-emerald-700"
                            }`}
                          >
                            Saldo: ${saldo.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* =================================================================== */}
        {/* SUB-TAB 2: KARDEX CRONOLÓGICO UNIFICADO */}
        {/* =================================================================== */}
        {subTab === "kardex" && selectedProveedor && (
          <>
            <div className="hidden lg:block overflow-x-auto border border-zinc-200 rounded-xl">
              <table className="w-full text-left text-xs text-zinc-700">
                <thead className="bg-zinc-50 text-zinc-800 font-bold uppercase text-[11px] border-b border-zinc-200">
                  <tr>
                    <th className="py-3 px-3">Fecha</th>
                    <th className="py-3 px-3">Movimiento</th>
                    <th className="py-3 px-3">Folio / Referencia</th>
                    <th className="py-3 px-3">Concepto</th>
                    <th className="py-3 px-3 text-right">Cargo (+)</th>
                    <th className="py-3 px-3 text-right">Abono (-)</th>
                    <th className="py-3 px-4 text-right">Saldo Acumulado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {kardexMovimientosFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-zinc-600 text-sm">
                        No hay movimientos a crédito ni abonos en el periodo seleccionado.
                      </td>
                    </tr>
                  ) : (
                    kardexMovimientosFiltrados.map((m) => (
                      <tr key={m.id} className="hover:bg-zinc-50 transition-colors">
                        <td className="py-3 px-3 font-mono whitespace-nowrap text-zinc-900">
                          {m.fechaDisplay}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {m.tipo === "CARGO" ? (
                            <Badge variant="warning" size="sm">
                              <ArrowUpRight className="w-3 h-3" />
                              CARGO CRÉDITO
                            </Badge>
                          ) : (
                            <Badge variant="success" size="sm">
                              <ArrowDownLeft className="w-3 h-3" />
                              ABONO
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-zinc-900 whitespace-nowrap">
                          {m.folioOReferencia}
                          {m.comprobanteUrl && (
                            <a
                              href={m.comprobanteUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ml-2 inline-flex items-center text-blue-700 hover:underline font-sans text-[11px]"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </td>
                        <td className="py-3 px-3 text-zinc-800 max-w-md truncate" title={m.concepto}>
                          {m.concepto}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-amber-800 whitespace-nowrap">
                          {m.cargo > 0
                            ? `$${m.cargo.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`
                            : "—"}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                          {m.abono > 0
                            ? `-$${m.abono.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`
                            : "—"}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-black text-zinc-900 whitespace-nowrap">
                          ${m.saldoAcumulado.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="block lg:hidden space-y-2.5">
              {kardexMovimientosFiltrados.length === 0 ? (
                <div className="py-12 text-center text-zinc-600 text-sm bg-zinc-50 rounded-xl border border-zinc-200">
                  No hay movimientos a crédito ni abonos en el periodo seleccionado.
                </div>
              ) : (
                kardexMovimientosFiltrados.map((m) => (
                  <div key={m.id} className="p-3.5 rounded-xl border border-zinc-200 bg-white space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Badge variant={m.tipo === "CARGO" ? "warning" : "success"} size="sm">
                        {m.tipo === "CARGO" ? "Cargo Crédito" : "Abono"}
                      </Badge>
                      <span className="font-mono text-xs text-zinc-700">{m.fechaDisplay}</span>
                    </div>
                    <p className="text-xs font-bold text-zinc-900 font-mono">{m.folioOReferencia}</p>
                    <p className="text-xs text-zinc-700">{m.concepto}</p>
                    <div className="flex justify-between items-center pt-1.5 border-t border-zinc-100 font-mono text-xs">
                      <span className={m.cargo > 0 ? "font-bold text-amber-800" : "font-bold text-emerald-700"}>
                        {m.cargo > 0
                          ? `+$${m.cargo.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`
                          : `-$${m.abono.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`}
                      </span>
                      <span className="font-black text-zinc-900">
                        Saldo: ${m.saldoAcumulado.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {/* =================================================================== */}
        {/* SUB-TAB 3: HISTORIAL DE ABONOS (SIEMPRE FILTRADO) */}
        {/* =================================================================== */}
        {subTab === "abonos" && (
          <>
            <div className="hidden lg:block overflow-x-auto border border-zinc-200 rounded-xl">
              <table className="w-full text-left text-xs text-zinc-700">
                <thead className="bg-zinc-50 text-zinc-800 font-bold uppercase text-[11px] tracking-wider border-b border-zinc-200">
                  <tr>
                    <th className="py-3 px-3">Fecha y Hora</th>
                    <th className="py-3 px-3">Proveedor</th>
                    <th className="py-3 px-3 text-right">Monto Abonado</th>
                    <th className="py-3 px-3">Método de Pago</th>
                    <th className="py-3 px-3">Referencia / Rastreo</th>
                    <th className="py-3 px-3">Ticket Aplicado</th>
                    <th className="py-3 px-3 text-center">Comprobante</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <SkeletonTableRow key={i} columns={7} />
                    ))
                  ) : abonosFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-zinc-600 text-sm">
                        No se encontraron abonos con los filtros actuales.
                      </td>
                    </tr>
                  ) : (
                    abonosFiltrados.map((a) => (
                      <tr key={a.id} className="hover:bg-zinc-50">
                        <td className="py-3 px-3 whitespace-nowrap font-mono text-zinc-900">
                          {new Date(a.fecha_abono).toLocaleString("es-MX", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </td>
                        <td className="py-3 px-3 font-semibold text-zinc-900">
                          {a.proveedor?.nombre_comercial || "Proveedor"}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-black text-emerald-700 whitespace-nowrap">
                          ${Number(a.monto).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-3 font-medium text-zinc-800">
                          {a.metodo_pago.replace(/_/g, " ")}
                        </td>
                        <td className="py-3 px-3 font-mono text-zinc-700">
                          {a.referencia || "S/R"}
                        </td>
                        <td className="py-3 px-3 text-zinc-800 font-mono">
                          {a.compra?.folio_ticket_nota
                            ? `#${a.compra.folio_ticket_nota}`
                            : "Cuenta corriente general"}
                        </td>
                        <td className="py-3 px-3 text-center">
                          {a.comprobante_url ? (
                            <a
                              href={a.comprobante_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-bold hover:bg-blue-100"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Ver
                            </a>
                          ) : (
                            <span className="text-zinc-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="block lg:hidden space-y-2.5">
              {abonosFiltrados.length === 0 ? (
                <div className="py-12 text-center text-zinc-600 text-sm bg-zinc-50 rounded-xl border border-zinc-200">
                  No se encontraron abonos con los filtros actuales.
                </div>
              ) : (
                abonosFiltrados.map((a) => (
                  <div key={a.id} className="p-4 rounded-xl border border-zinc-200 bg-white space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-zinc-900">
                          {a.proveedor?.nombre_comercial || "Proveedor"}
                        </p>
                        <p className="text-xs text-zinc-600 font-mono">
                          {new Date(a.fecha_abono).toLocaleString("es-MX", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </p>
                      </div>
                      <span className="font-mono font-black text-base text-emerald-700">
                        ${Number(a.monto).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-zinc-700 pt-1.5 border-t border-zinc-100">
                      <span>{a.metodo_pago.replace(/_/g, " ")}</span>
                      <span className="font-mono">{a.referencia || "S/R"}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-zinc-600">
                        {a.compra?.folio_ticket_nota
                          ? `Ticket #${a.compra.folio_ticket_nota}`
                          : "Cuenta corriente general"}
                      </span>
                      {a.comprobante_url && (
                        <a
                          href={a.comprobante_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 font-bold"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Comprobante
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {/* BARRA FLOTANTE STICKY DE PAGO MULTI-TICKET */}
        {ticketsSeleccionados.length > 0 && (
          <div className="sticky bottom-4 z-20 bg-zinc-900 text-white p-4 sm:px-6 rounded-2xl shadow-2xl border border-zinc-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-xl shrink-0">
                <DollarSign className="w-5 h-5" />
              </div>
              <div>
                <p className="font-bold text-sm text-white flex items-center gap-2 flex-wrap">
                  <span>{ticketsSeleccionados.length} ticket(s) seleccionado(s)</span>
                  <span className="text-zinc-500">•</span>
                  <span className="text-emerald-400 font-mono font-black text-base">
                    ${totalSeleccionadoMXN.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
                  </span>
                </p>
                <p className="text-xs text-zinc-300">
                  Proveedor: <strong>{ticketsSeleccionados[0]?.proveedor?.nombre_comercial}</strong> — Pago
                  atómico en una sola operación
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <Button
                type="button"
                variant="ghost"
                size="default"
                onClick={onClearSelectedTickets}
                className="h-12 text-zinc-300 hover:text-white hover:bg-zinc-800"
              >
                Desmarcar
              </Button>
              <Button
                type="button"
                variant="success"
                size="touch"
                onClick={() => onPagarSeleccionados(ticketsSeleccionados)}
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
              >
                Pagar {ticketsSeleccionados.length} Ticket(s)
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
