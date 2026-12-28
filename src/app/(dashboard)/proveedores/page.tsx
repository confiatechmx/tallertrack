"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import {
  Building2,
  Plus,
  DollarSign,
  ShieldCheck,
  Clock,
  RefreshCw,
  CreditCard,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { DeleteEntityModal } from "@/components/common/DeleteEntityModal";
import { useTenant } from "@/context/TenantContext";
import { CajaTurnoService } from "@/services/cajaTurnoService";
import {
  ProveedorService,
  Proveedor,
  CompraConProveedor,
  AbonoConRelaciones,
  DetalleTicketCompra,
} from "@/services/proveedorService";
import {
  ProveedoresDirectorioTab,
  DirectorioSortKey,
} from "@/components/proveedores/ProveedoresDirectorioTab";
import { AlertasCxpBanner } from "@/components/proveedores/AlertasCxpBanner";
import {
  EstadoCuentaTab,
  RangoFechasKey,
} from "@/components/proveedores/EstadoCuentaTab";
import { GarantiasBodegaTab } from "@/components/proveedores/GarantiasBodegaTab";
import {
  calcularAntiguedadSaldos,
  getLocalDateString,
} from "@/lib/proveedoresUtils";

// Lazy-load de modales pesados para optimizar rendimiento en computadoras de taller
const ProveedorEvidenceModal = dynamic(
  () =>
    import("@/components/proveedores/ProveedorEvidenceModal").then(
      (m) => m.ProveedorEvidenceModal
    ),
  { ssr: false }
);
const RegistrarAbonoModal = dynamic(
  () =>
    import("@/components/proveedores/RegistrarAbonoModal").then(
      (m) => m.RegistrarAbonoModal
    ),
  { ssr: false }
);
const DetalleTicketProveedorModal = dynamic(
  () =>
    import("@/components/proveedores/DetalleTicketProveedorModal").then(
      (m) => m.DetalleTicketProveedorModal
    ),
  { ssr: false }
);
const ProveedorFormModal = dynamic(
  () =>
    import("@/components/proveedores/ProveedorFormModal").then(
      (m) => m.ProveedorFormModal
    ),
  { ssr: false }
);

export default function ProveedoresPage() {
  const { empresa, sucursalActiva } = useTenant();
  const empresaId = empresa?.id || "";
  const sucursalId = sucursalActiva?.id || undefined;
  const empresaNombre = empresa?.nombre_comercial || "TallerTrack";

  // Datos principales
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [compras, setCompras] = useState<CompraConProveedor[]>([]);
  const [abonos, setAbonos] = useState<AbonoConRelaciones[]>([]);
  const [cajaTurnoId, setCajaTurnoId] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Pestaña activa
  const [activeTab, setActiveTab] = useState<"directorio" | "transacciones" | "garantias">(
    "directorio"
  );

  // Estado aislado para Directorio
  const [categoriaSeleccionada, setCategoriaSeleccionada] = useState<string>("TODAS");
  const [soloConDeuda, setSoloConDeuda] = useState<boolean>(false);
  const [searchDirectorio, setSearchDirectorio] = useState("");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [sortKey, setSortKey] = useState<DirectorioSortKey>("saldo_desc");

  // Estado aislado para Estado de Cuenta / Transacciones
  const [selectedProveedorId, setSelectedProveedorId] = useState<string>("TODOS");
  const [filtroEstatusPago, setFiltroEstatusPago] = useState<string>("TODOS");
  const [rangoFechas, setRangoFechas] = useState<RangoFechasKey>("90D");
  const [searchTransacciones, setSearchTransacciones] = useState("");
  const [selectedTicketIdsInTable, setSelectedTicketIdsInTable] = useState<Set<string>>(
    new Set()
  );

  // Estado aislado para Garantías
  const [filtroGarantia, setFiltroGarantia] = useState<string>("TODAS");
  const [garantiaProveedorId, setGarantiaProveedorId] = useState<string>("TODOS");
  const [searchGarantias, setSearchGarantias] = useState("");

  // Modales
  const [isCompraModalOpen, setIsCompraModalOpen] = useState(false);
  const [compraDefaultProveedorId, setCompraDefaultProveedorId] = useState<string | undefined>();

  const [isAbonoModalOpen, setIsAbonoModalOpen] = useState(false);
  const [abonoDefaultProveedorId, setAbonoDefaultProveedorId] = useState<string | undefined>();
  const [abonoDefaultCompraId, setAbonoDefaultCompraId] = useState<string | undefined>();
  const [abonoDefaultCompraIds, setAbonoDefaultCompraIds] = useState<string[] | undefined>();
  const [abonoDefaultMonto, setAbonoDefaultMonto] = useState<number | undefined>();

  const [isProvModalOpen, setIsProvModalOpen] = useState(false);
  const [editingProveedor, setEditingProveedor] = useState<Proveedor | null>(null);
  const [proveedorToDelete, setProveedorToDelete] = useState<Proveedor | null>(null);

  const [ticketDetalleModal, setTicketDetalleModal] = useState<{
    isOpen: boolean;
    compraId: string | null;
    compra: CompraConProveedor | null;
  }>({
    isOpen: false,
    compraId: null,
    compra: null,
  });

  const cargarDatosCompletos = useCallback(async () => {
    if (!empresaId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [provRes, comprasRes, abonosRes, turnoActivo] = await Promise.all([
        ProveedorService.obtenerProveedores(empresaId),
        ProveedorService.obtenerCompras({ empresaId }),
        ProveedorService.obtenerAbonos({ empresaId }),
        CajaTurnoService.obtenerTurnoActivo(sucursalId || null, empresaId).catch(() => null),
      ]);

      if (provRes.error) throw new Error(provRes.error);
      if (comprasRes.error) throw new Error(comprasRes.error);
      if (abonosRes.error) throw new Error(abonosRes.error);

      setProveedores(provRes.data || []);
      setCompras(comprasRes.data || []);
      setAbonos(abonosRes.data || []);
      setCajaTurnoId(turnoActivo?.id || undefined);
    } catch (err: any) {
      console.error("Error al cargar datos de proveedores:", err);
      setLoadError(err.message || "No se pudieron cargar los datos de proveedores.");
    } finally {
      setLoading(false);
    }
  }, [empresaId, sucursalId]);

  useEffect(() => {
    if (empresaId) {
      cargarDatosCompletos();
    }
  }, [empresaId, sucursalId, cargarDatosCompletos]);

  // Métricas KPI derivadas sin doble fetch
  const kpis = useMemo(() => {
    const hoy = getLocalDateString();
    let totalDeuda = 0;
    let proveedoresConDeuda = 0;
    for (const p of proveedores) {
      const saldo = Number(p.saldo_deudor_actual || 0);
      if (saldo > 0) {
        totalDeuda += saldo;
        proveedoresConDeuda += 1;
      }
    }

    const aging = calcularAntiguedadSaldos(compras, hoy);

    let garantiasVigentes = 0;
    let garantiasEnReclamacion = 0;
    for (const c of compras) {
      if (c.estatus_pago === "CANCELADO") continue;
      if (c.estatus_garantia === "VIGENTE") garantiasVigentes += 1;
      if (c.estatus_garantia === "EN_RECLAMACION") garantiasEnReclamacion += 1;
    }

    return {
      totalDeuda: Number(totalDeuda.toFixed(2)),
      proveedoresConDeuda,
      comprasVencidas: aging.conteoVencidas,
      montoVencido: aging.montoVencido,
      comprasPorVencer: aging.conteoPorVencer,
      garantiasVigentes,
      garantiasEnReclamacion,
    };
  }, [proveedores, compras]);

  const handleVerEstadoCuenta = useCallback((provId: string) => {
    setSelectedProveedorId(provId);
    setFiltroEstatusPago("TODOS");
    setSearchTransacciones("");
    setSelectedTicketIdsInTable(new Set());
    setActiveTab("transacciones");
  }, []);

  const handleSelectProveedorCuenta = useCallback((provId: string) => {
    setSelectedProveedorId(provId);
    setSelectedTicketIdsInTable(new Set());
  }, []);

  const handleOpenAbonoModal = useCallback((provId?: string) => {
    setAbonoDefaultProveedorId(provId);
    setAbonoDefaultCompraId(undefined);
    setAbonoDefaultCompraIds(undefined);
    setAbonoDefaultMonto(undefined);
    setIsAbonoModalOpen(true);
  }, []);

  const handleAbonarTicket = useCallback((compra: DetalleTicketCompra) => {
    setAbonoDefaultProveedorId(compra.proveedor_id);
    setAbonoDefaultCompraId(compra.id);
    setAbonoDefaultCompraIds([compra.id]);
    setAbonoDefaultMonto(compra.monto_saldo_pendiente);
    setIsAbonoModalOpen(true);
  }, []);

  const handlePagarSeleccionados = useCallback((tickets: CompraConProveedor[]) => {
    if (tickets.length === 0) return;
    const provId = tickets[0].proveedor_id;
    setAbonoDefaultProveedorId(provId);
    setAbonoDefaultCompraId(undefined);
    setAbonoDefaultCompraIds(tickets.map((t) => t.id));
    setAbonoDefaultMonto(undefined);
    setIsAbonoModalOpen(true);
  }, []);

  const handleToggleTicket = useCallback((compra: CompraConProveedor) => {
    setSelectedTicketIdsInTable((prev) => {
      const next = new Set(prev);
      if (next.has(compra.id)) {
        next.delete(compra.id);
      } else {
        next.add(compra.id);
      }
      return next;
    });
  }, []);

  const handleSelectAllTickets = useCallback((elegibles: CompraConProveedor[]) => {
    setSelectedTicketIdsInTable(new Set(elegibles.map((c) => c.id)));
  }, []);

  const handleClearSelectedTickets = useCallback(() => {
    setSelectedTicketIdsInTable(new Set());
  }, []);

  const handleOpenTicketDetalle = useCallback((compra: CompraConProveedor) => {
    setTicketDetalleModal({
      isOpen: true,
      compraId: compra.id,
      compra,
    });
  }, []);

  const handleCambiarEstatusGarantia = useCallback(
    async (
      compraId: string,
      nuevoEstatus: "VIGENTE" | "EXPIRADA" | "EN_RECLAMACION" | "APLICADA" | "RECHAZADA"
    ) => {
      const res = await ProveedorService.actualizarEstatusGarantia(compraId, nuevoEstatus);
      if (res.success) {
        setCompras((prev) =>
          prev.map((c) => (c.id === compraId ? { ...c, estatus_garantia: nuevoEstatus } : c))
        );
        toast.success(`Garantía actualizada a ${nuevoEstatus.replace(/_/g, " ")}`);
      } else {
        toast.error(res.error || "No se pudo actualizar la garantía");
      }
    },
    []
  );

  const handleOpenNuevoProveedor = useCallback(() => {
    setEditingProveedor(null);
    setIsProvModalOpen(true);
  }, []);

  const handleOpenEditarProveedor = useCallback((prov: Proveedor) => {
    setEditingProveedor(prov);
    setIsProvModalOpen(true);
  }, []);

  const handleRequestEliminarProveedor = useCallback((prov: Proveedor) => {
    setProveedorToDelete(prov);
  }, []);

  const handleOpenNuevaCompra = useCallback((provId?: string) => {
    setCompraDefaultProveedorId(provId);
    setIsCompraModalOpen(true);
  }, []);

  return (
    <div className="min-h-screen bg-zinc-50 p-4 md:p-8 space-y-6">
      <AlertasCxpBanner />

      {/* Encabezado y Acciones Rápidas (Dirty Hands UX >= 44px-48px) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-zinc-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl border border-blue-200">
              <Building2 className="w-5 h-5" />
            </div>
            <h1 className="text-xl md:text-2xl font-black text-zinc-900 tracking-tight">
              Proveedores, Estados de Cuenta & Garantías
            </h1>
          </div>
          <p className="text-xs md:text-sm text-zinc-600 mt-1">
            Control de crédito por proveedor, antigüedad de saldos, pagos multi-ticket y bodega digital de garantías.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Button
            variant="outline"
            size="default"
            className="h-11 font-bold"
            onClick={() =>
              handleOpenAbonoModal(
                selectedProveedorId !== "TODOS" ? selectedProveedorId : undefined
              )
            }
            leftIcon={<DollarSign className="w-4 h-4 text-emerald-600" />}
          >
            Registrar Abono
          </Button>

          <Button
            variant="secondary"
            size="default"
            className="h-11 font-bold"
            onClick={() =>
              handleOpenNuevaCompra(
                selectedProveedorId !== "TODOS" ? selectedProveedorId : undefined
              )
            }
            leftIcon={<Plus className="w-4 h-4 text-blue-600" />}
          >
            Nueva Compra / Refacción
          </Button>

          <Button
            variant="default"
            size="touch"
            className="h-11 sm:h-12 font-bold"
            onClick={handleOpenNuevoProveedor}
            leftIcon={<Building2 className="w-4 h-4" />}
          >
            Nuevo Proveedor
          </Button>
        </div>
      </div>

      {/* Banner de error visible con Reintentar (sin spinners infinitos) */}
      {loadError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-900">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button
            variant="destructive"
            size="sm"
            onClick={cargarDatosCompletos}
            className="h-10 shrink-0"
            leftIcon={<RefreshCw className="w-4 h-4" />}
          >
            Reintentar
          </Button>
        </div>
      )}

      {/* KPI Cards Interactivas */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            setActiveTab("directorio");
            setSoloConDeuda(true);
            setSortKey("saldo_desc");
          }}
          className="text-left bg-white p-5 rounded-2xl border border-zinc-200 shadow-xs hover:border-amber-400 hover:shadow-sm transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-zinc-700 text-xs font-bold uppercase tracking-wider">
            <span>Deuda Total CxP</span>
            <DollarSign className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black font-mono text-zinc-900 mt-2">
            ${kpis.totalDeuda.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
          </div>
          <p className="text-xs text-zinc-600 mt-1 font-medium">
            {kpis.proveedoresConDeuda} proveedor{kpis.proveedoresConDeuda === 1 ? "" : "es"} con saldo
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("transacciones");
            setSelectedProveedorId("TODOS");
            setFiltroEstatusPago("VENCIDO");
            setRangoFechas("TODO");
          }}
          className="text-left bg-white p-5 rounded-2xl border border-zinc-200 shadow-xs hover:border-rose-400 hover:shadow-sm transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-zinc-700 text-xs font-bold uppercase tracking-wider">
            <span>Facturas Vencidas</span>
            <Clock className="w-4 h-4 text-rose-600" />
          </div>
          <div
            className={`text-2xl font-black font-mono mt-2 ${
              kpis.comprasVencidas > 0 ? "text-rose-700" : "text-zinc-900"
            }`}
          >
            {kpis.comprasVencidas}
          </div>
          <p className="text-xs text-zinc-600 mt-1 font-medium">
            {kpis.comprasVencidas > 0
              ? `$${kpis.montoVencido.toLocaleString("es-MX", { minimumFractionDigits: 2 })} vencido`
              : `${kpis.comprasPorVencer} por vencer en 7d`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("garantias");
            setFiltroGarantia(kpis.garantiasEnReclamacion > 0 ? "EN_RECLAMACION" : "VIGENTE");
          }}
          className="text-left bg-white p-5 rounded-2xl border border-zinc-200 shadow-xs hover:border-emerald-400 hover:shadow-sm transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-zinc-700 text-xs font-bold uppercase tracking-wider">
            <span>Garantías Vigentes</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black font-mono text-emerald-700 mt-2">
            {kpis.garantiasVigentes}
          </div>
          <p className="text-xs text-zinc-600 mt-1 font-medium">
            {kpis.garantiasEnReclamacion > 0
              ? `${kpis.garantiasEnReclamacion} en reclamación activa`
              : "Piezas cubiertas con ticket"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("directorio");
            setSoloConDeuda(false);
            setCategoriaSeleccionada("TODAS");
          }}
          className="text-left bg-white p-5 rounded-2xl border border-zinc-200 shadow-xs hover:border-blue-400 hover:shadow-sm transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-zinc-700 text-xs font-bold uppercase tracking-wider">
            <span>Directorio</span>
            <Building2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black font-mono text-zinc-900 mt-2">
            {proveedores.length}
          </div>
          <p className="text-xs text-zinc-600 mt-1 font-medium">
            Socios y mayoristas activos
          </p>
        </button>
      </div>

      {/* Navegación por Pestañas */}
      <div className="flex items-center justify-between border-b border-zinc-200 gap-2">
        <div className="flex gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("directorio")}
            className={`px-4 py-3 text-xs font-bold rounded-t-xl transition-colors cursor-pointer flex items-center gap-2 border-b-2 whitespace-nowrap ${
              activeTab === "directorio"
                ? "bg-white text-blue-700 border-blue-600 shadow-xs"
                : "text-zinc-600 hover:text-zinc-900 border-transparent"
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Directorio de Proveedores ({proveedores.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("transacciones")}
            className={`px-4 py-3 text-xs font-bold rounded-t-xl transition-colors cursor-pointer flex items-center gap-2 border-b-2 whitespace-nowrap ${
              activeTab === "transacciones"
                ? "bg-white text-blue-700 border-blue-600 shadow-xs"
                : "text-zinc-600 hover:text-zinc-900 border-transparent"
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>Estados de Cuenta & Movimientos ({compras.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("garantias")}
            className={`px-4 py-3 text-xs font-bold rounded-t-xl transition-colors cursor-pointer flex items-center gap-2 border-b-2 whitespace-nowrap ${
              activeTab === "garantias"
                ? "bg-white text-emerald-700 border-emerald-600 shadow-xs"
                : "text-zinc-600 hover:text-zinc-900 border-transparent"
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Bodega de Garantías ({kpis.garantiasVigentes})</span>
            {kpis.garantiasEnReclamacion > 0 && (
              <span className="px-1.5 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 rounded-full text-[10px] font-black">
                {kpis.garantiasEnReclamacion} recl.
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={cargarDatosCompletos}
          disabled={loading}
          className="p-2.5 text-zinc-600 hover:text-zinc-900 rounded-xl hover:bg-zinc-200/70 transition-colors cursor-pointer shrink-0"
          title="Actualizar datos"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Contenido de la Pestaña Activa */}
      {activeTab === "directorio" && (
        <ProveedoresDirectorioTab
          proveedores={proveedores}
          compras={compras}
          loading={loading}
          categoriaSeleccionada={categoriaSeleccionada}
          onCategoriaChange={setCategoriaSeleccionada}
          soloConDeuda={soloConDeuda}
          onSoloConDeudaChange={setSoloConDeuda}
          searchQuery={searchDirectorio}
          onSearchChange={setSearchDirectorio}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          sortKey={sortKey}
          onSortKeyChange={setSortKey}
          onVerEstadoCuenta={handleVerEstadoCuenta}
          onAbonarProveedor={handleOpenAbonoModal}
          onEditarProveedor={handleOpenEditarProveedor}
          onEliminarProveedor={handleRequestEliminarProveedor}
        />
      )}

      {activeTab === "transacciones" && (
        <EstadoCuentaTab
          empresaNombre={empresaNombre}
          proveedores={proveedores}
          compras={compras}
          abonos={abonos}
          loading={loading}
          selectedProveedorId={selectedProveedorId}
          onSelectProveedor={handleSelectProveedorCuenta}
          filtroEstatusPago={filtroEstatusPago}
          onFiltroEstatusPagoChange={setFiltroEstatusPago}
          rangoFechas={rangoFechas}
          onRangoFechasChange={setRangoFechas}
          searchQuery={searchTransacciones}
          onSearchChange={setSearchTransacciones}
          selectedTicketIds={selectedTicketIdsInTable}
          onToggleTicket={handleToggleTicket}
          onSelectAllTickets={handleSelectAllTickets}
          onClearSelectedTickets={handleClearSelectedTickets}
          onOpenTicketDetalle={handleOpenTicketDetalle}
          onPagarSeleccionados={handlePagarSeleccionados}
          onNuevaCompraProveedor={handleOpenNuevaCompra}
          onAbonarProveedor={handleOpenAbonoModal}
          onEditarProveedor={handleOpenEditarProveedor}
          onEliminarProveedor={handleRequestEliminarProveedor}
        />
      )}

      {activeTab === "garantias" && (
        <GarantiasBodegaTab
          proveedores={proveedores}
          compras={compras}
          loading={loading}
          filtroGarantia={filtroGarantia}
          onFiltroGarantiaChange={setFiltroGarantia}
          selectedProveedorId={garantiaProveedorId}
          onProveedorChange={setGarantiaProveedorId}
          searchQuery={searchGarantias}
          onSearchChange={setSearchGarantias}
          onOpenTicketDetalle={handleOpenTicketDetalle}
          onCambiarEstatusGarantia={handleCambiarEstatusGarantia}
        />
      )}

      {/* MODALES LAZY CON MONTAJE CONDICIONAL */}
      {isCompraModalOpen && (
        <ProveedorEvidenceModal
          isOpen={isCompraModalOpen}
          onClose={() => setIsCompraModalOpen(false)}
          empresaId={empresaId}
          sucursalId={sucursalId}
          cajaTurnoId={cajaTurnoId}
          defaultProveedorId={compraDefaultProveedorId}
          proveedoresIniciales={proveedores}
          onCompraRegistrada={() => {
            setIsCompraModalOpen(false);
            cargarDatosCompletos();
          }}
        />
      )}

      {isAbonoModalOpen && (
        <RegistrarAbonoModal
          isOpen={isAbonoModalOpen}
          onClose={() => {
            setIsAbonoModalOpen(false);
            setAbonoDefaultCompraId(undefined);
            setAbonoDefaultCompraIds(undefined);
            setAbonoDefaultMonto(undefined);
          }}
          empresaId={empresaId}
          sucursalId={sucursalId}
          cajaTurnoId={cajaTurnoId}
          defaultProveedorId={abonoDefaultProveedorId}
          defaultCompraId={abonoDefaultCompraId}
          defaultCompraIds={abonoDefaultCompraIds}
          defaultMonto={abonoDefaultMonto}
          proveedores={proveedores}
          onAbonoRegistrado={() => {
            setIsAbonoModalOpen(false);
            setAbonoDefaultCompraId(undefined);
            setAbonoDefaultCompraIds(undefined);
            setAbonoDefaultMonto(undefined);
            setSelectedTicketIdsInTable(new Set());
            cargarDatosCompletos();
          }}
        />
      )}

      {ticketDetalleModal.isOpen && (
        <DetalleTicketProveedorModal
          isOpen={ticketDetalleModal.isOpen}
          onClose={() =>
            setTicketDetalleModal({ isOpen: false, compraId: null, compra: null })
          }
          compraId={ticketDetalleModal.compraId}
          compraInicial={ticketDetalleModal.compra}
          empresaId={empresaId}
          empresaNombre={empresaNombre}
          onAbonarClick={handleAbonarTicket}
          onTicketActualizado={() => {
            cargarDatosCompletos();
          }}
        />
      )}

      {isProvModalOpen && (
        <ProveedorFormModal
          isOpen={isProvModalOpen}
          onClose={() => {
            setIsProvModalOpen(false);
            setEditingProveedor(null);
          }}
          empresaId={empresaId}
          sucursalId={sucursalId}
          proveedorEditar={editingProveedor}
          defaultCategoria={categoriaSeleccionada}
          onSaved={() => {
            cargarDatosCompletos();
          }}
        />
      )}

      {proveedorToDelete && (
        <DeleteEntityModal
          isOpen={Boolean(proveedorToDelete)}
          onClose={() => setProveedorToDelete(null)}
          entityType="proveedor"
          entityName={proveedorToDelete.nombre_comercial}
          entitySubtitle={[
            proveedorToDelete.razon_social,
            proveedorToDelete.rfc ? `RFC: ${proveedorToDelete.rfc}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          entityKey={proveedorToDelete.id}
          onCheck={() =>
            ProveedorService.verificarEliminacionProveedor(
              proveedorToDelete.id,
              empresaId
            )
          }
          onConfirmDelete={() =>
            ProveedorService.eliminarProveedor({
              proveedorId: proveedorToDelete.id,
              empresaId,
              nombre: proveedorToDelete.nombre_comercial,
            })
          }
          onDeleted={() => {
            toast.success(
              `Proveedor "${proveedorToDelete.nombre_comercial}" eliminado correctamente`
            );
            if (selectedProveedorId === proveedorToDelete.id) {
              setSelectedProveedorId("TODOS");
            }
            if (garantiaProveedorId === proveedorToDelete.id) {
              setGarantiaProveedorId("TODOS");
            }
            setProveedorToDelete(null);
            cargarDatosCompletos();
          }}
        />
      )}
    </div>
  );
}
