"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  X,
  DollarSign,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Receipt,
  CheckSquare,
  Square,
  Zap,
  Layers,
  Upload,
  FileText,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { CustomSelect, SelectOption } from "@/components/ui/Select";
import {
  ProveedorService,
  Proveedor,
  CompraConProveedor,
  AbonoMultiTicketItem,
  RegistrarAbonoMultiplesTicketsParams,
} from "@/services/proveedorService";
import {
  calcularEstadoVencimiento,
  ordenarComprasFIFO,
} from "@/lib/proveedoresUtils";
import { useModalDismiss } from "@/hooks/useModalDismiss";

interface RegistrarAbonoModalProps {
  isOpen: boolean;
  onClose: () => void;
  empresaId: string;
  sucursalId?: string;
  cajaTurnoId?: string;
  defaultProveedorId?: string;
  defaultCompraId?: string;
  defaultCompraIds?: string[];
  defaultMonto?: number;
  proveedores: Proveedor[];
  onAbonoRegistrado?: () => void;
}

type ModoPago = "SELECCION" | "LIQUIDAR_TODO" | "LIBRE";
type MetodoPago = "EFECTIVO_CAJA" | "TRANSFERENCIA" | "FONDO_RESERVA" | "OTRO";

const METODO_OPTIONS: SelectOption<MetodoPago>[] = [
  { value: "TRANSFERENCIA", label: "Transferencia SPEI (Bancos)" },
  { value: "EFECTIVO_CAJA", label: "Efectivo de Mostrador (Caja Chica)" },
  { value: "FONDO_RESERVA", label: "Fondo de Reserva Taller" },
  { value: "OTRO", label: "Otro / Cheque" },
];

export function RegistrarAbonoModal({
  isOpen,
  onClose,
  empresaId,
  sucursalId,
  cajaTurnoId,
  defaultProveedorId,
  defaultCompraId,
  defaultCompraIds,
  defaultMonto,
  proveedores,
  onAbonoRegistrado,
}: RegistrarAbonoModalProps) {
  const [proveedorId, setProveedorId] = useState<string>(defaultProveedorId || "");
  const [modoPago, setModoPago] = useState<ModoPago>("SELECCION");
  const [montoTotal, setMontoTotal] = useState<string>("");
  const [metodoPago, setMetodoPago] = useState<MetodoPago>("TRANSFERENCIA");
  const [referencia, setReferencia] = useState<string>("");
  const [comprobanteFile, setComprobanteFile] = useState<File | null>(null);

  const [comprasPendientes, setComprasPendientes] = useState<CompraConProveedor[]>([]);
  const [selectedTicketIds, setSelectedTicketIds] = useState<Set<string>>(new Set());
  const [distribuirCascada, setDistribuirCascada] = useState<boolean>(true);
  const [loadingCompras, setLoadingCompras] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { handleBackdropClick } = useModalDismiss({
    isOpen,
    onClose,
    disabled: guardando,
  });

  // Reset limpio cada vez que se abre el modal o cambian los defaults
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setReferencia("");
    setComprobanteFile(null);
    setMetodoPago("TRANSFERENCIA");
    setDistribuirCascada(true);

    const nextProv =
      defaultProveedorId ||
      proveedores.find((p) => Number(p.saldo_deudor_actual || 0) > 0)?.id ||
      proveedores[0]?.id ||
      "";
    setProveedorId(nextProv);

    if (nextProv) {
      cargarComprasPendientes(nextProv, {
        applyDefaults: true,
        compraId: defaultCompraId,
        compraIds: defaultCompraIds,
        monto: defaultMonto,
      });
    } else {
      setComprasPendientes([]);
      setSelectedTicketIds(new Set());
      setMontoTotal("");
    }
  }, [isOpen, defaultProveedorId, defaultCompraId, defaultCompraIds, defaultMonto]);

  const cargarComprasPendientes = async (
    pId: string,
    options?: {
      applyDefaults?: boolean;
      compraId?: string;
      compraIds?: string[];
      monto?: number;
    }
  ) => {
    setLoadingCompras(true);
    try {
      const { data, error } = await ProveedorService.obtenerCompras({
        empresaId,
        proveedorId: pId,
        soloDeudas: true,
        ordenarPor: "fifo",
      });
      if (error) throw new Error(error);

      const list = ordenarComprasFIFO(data || []);
      setComprasPendientes(list);

      if (options?.applyDefaults) {
        if (options.compraIds && options.compraIds.length > 0) {
          const setIds = new Set(options.compraIds);
          setSelectedTicketIds(setIds);
          setModoPago("SELECCION");
          const sum = list
            .filter((c) => setIds.has(c.id))
            .reduce((acc, c) => acc + Number(c.monto_saldo_pendiente || 0), 0);
          setMontoTotal(sum > 0 ? sum.toFixed(2) : options.monto ? options.monto.toString() : "");
        } else if (options.compraId) {
          setSelectedTicketIds(new Set([options.compraId]));
          setModoPago("SELECCION");
          const found = list.find((c) => c.id === options.compraId);
          if (found) {
            setMontoTotal(Number(found.monto_saldo_pendiente || 0).toFixed(2));
          } else if (options.monto) {
            setMontoTotal(options.monto.toString());
          } else {
            setMontoTotal("");
          }
        } else {
          setSelectedTicketIds(new Set());
          setModoPago("SELECCION");
          setMontoTotal(options.monto && options.monto > 0 ? options.monto.toFixed(2) : "");
        }
      } else {
        // Al cambiar manualmente de proveedor dentro del modal
        setSelectedTicketIds(new Set());
        setModoPago("SELECCION");
        setMontoTotal("");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Error al cargar tickets pendientes");
    } finally {
      setLoadingCompras(false);
    }
  };

  const handleProveedorChange = (newProvId: string) => {
    setProveedorId(newProvId);
    setErrorMsg(null);
    if (newProvId) {
      cargarComprasPendientes(newProvId, { applyDefaults: false });
    } else {
      setComprasPendientes([]);
      setSelectedTicketIds(new Set());
      setMontoTotal("");
    }
  };

  const proveedorOptions: SelectOption<string>[] = useMemo(() => {
    return proveedores.map((p) => ({
      value: p.id,
      label: `${p.nombre_comercial} — Saldo: $${Number(p.saldo_deudor_actual || 0).toLocaleString("es-MX", {
        minimumFractionDigits: 2,
      })}`,
      dotColor: Number(p.saldo_deudor_actual || 0) > 0 ? "bg-amber-500" : "bg-emerald-500",
    }));
  }, [proveedores]);

  const proveedorSeleccionado = proveedores.find((p) => p.id === proveedorId);
  const totalDeudaProveedor = Number(proveedorSeleccionado?.saldo_deudor_actual || 0);

  const sumaSeleccionados = useMemo(() => {
    return comprasPendientes
      .filter((c) => selectedTicketIds.has(c.id))
      .reduce((acc, c) => acc + Number(c.monto_saldo_pendiente || 0), 0);
  }, [comprasPendientes, selectedTicketIds]);

  const handleCambiarModo = (nuevoModo: ModoPago) => {
    setModoPago(nuevoModo);
    setErrorMsg(null);

    if (nuevoModo === "LIQUIDAR_TODO") {
      const allIds = new Set(comprasPendientes.map((c) => c.id));
      setSelectedTicketIds(allIds);
      const sumTotal = comprasPendientes.reduce(
        (acc, c) => acc + Number(c.monto_saldo_pendiente || 0),
        0
      );
      const montoFinal = Math.max(sumTotal, totalDeudaProveedor);
      setMontoTotal(montoFinal > 0 ? montoFinal.toFixed(2) : "");
    } else if (nuevoModo === "SELECCION") {
      setMontoTotal(sumaSeleccionados > 0 ? sumaSeleccionados.toFixed(2) : "");
    }
  };

  const handleToggleTicket = (ticketId: string) => {
    const next = new Set(selectedTicketIds);
    if (next.has(ticketId)) {
      next.delete(ticketId);
    } else {
      next.add(ticketId);
    }
    setSelectedTicketIds(next);

    const nuevaSuma = comprasPendientes
      .filter((c) => next.has(c.id))
      .reduce((acc, c) => acc + Number(c.monto_saldo_pendiente || 0), 0);

    setMontoTotal(nuevaSuma > 0 ? nuevaSuma.toFixed(2) : "");
  };

  const handleSelectAllTickets = () => {
    const allIds = new Set(comprasPendientes.map((c) => c.id));
    setSelectedTicketIds(allIds);
    const sum = comprasPendientes.reduce(
      (acc, c) => acc + Number(c.monto_saldo_pendiente || 0),
      0
    );
    setMontoTotal(sum > 0 ? sum.toFixed(2) : "");
  };

  const handleClearTickets = () => {
    setSelectedTicketIds(new Set());
    setMontoTotal("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const montoNum = parseFloat(montoTotal);
    if (!montoNum || montoNum <= 0) {
      setErrorMsg("Ingresa un monto válido mayor a $0.00");
      return;
    }
    if (!proveedorId) {
      setErrorMsg("Selecciona un proveedor");
      return;
    }

    setGuardando(true);
    setErrorMsg(null);

    try {
      let comprobanteUrl: string | null = null;
      if (comprobanteFile) {
        const uploadRes = await ProveedorService.subirComprobanteAbono(
          comprobanteFile,
          empresaId,
          proveedorId
        );
        if (uploadRes.error) throw new Error(uploadRes.error);
        comprobanteUrl = uploadRes.publicUrl;
      }

      const itemsAbonar: AbonoMultiTicketItem[] = [];
      let remanenteGeneral = 0;

      if (modoPago === "SELECCION" || modoPago === "LIQUIDAR_TODO") {
        // Respetar orden FIFO al distribuir
        const ticketsAModificar = ordenarComprasFIFO(
          comprasPendientes.filter((c) => selectedTicketIds.has(c.id))
        );

        if (ticketsAModificar.length > 0) {
          let dineroDisponible = montoNum;

          for (const ticket of ticketsAModificar) {
            if (dineroDisponible <= 0) break;
            const saldoTicket = Number(ticket.monto_saldo_pendiente || 0);
            const abonoParaEsteTicket = Math.min(saldoTicket, dineroDisponible);

            itemsAbonar.push({
              compra_id: ticket.id,
              monto: Number(abonoParaEsteTicket.toFixed(2)),
              folio_ticket_nota: ticket.folio_ticket_nota,
            });

            dineroDisponible -= abonoParaEsteTicket;
          }

          if (dineroDisponible > 0.01) {
            remanenteGeneral = Number(dineroDisponible.toFixed(2));
          }
        } else {
          remanenteGeneral = montoNum;
        }
      } else {
        if (distribuirCascada && comprasPendientes.length > 0) {
          let dineroDisponible = montoNum;
          for (const ticket of ordenarComprasFIFO(comprasPendientes)) {
            if (dineroDisponible <= 0) break;
            const saldoTicket = Number(ticket.monto_saldo_pendiente || 0);
            const abonoTicket = Math.min(saldoTicket, dineroDisponible);

            itemsAbonar.push({
              compra_id: ticket.id,
              monto: Number(abonoTicket.toFixed(2)),
              folio_ticket_nota: ticket.folio_ticket_nota,
            });

            dineroDisponible -= abonoTicket;
          }
          if (dineroDisponible > 0.01) {
            remanenteGeneral = Number(dineroDisponible.toFixed(2));
          }
        } else {
          remanenteGeneral = montoNum;
        }
      }

      const params: RegistrarAbonoMultiplesTicketsParams = {
        empresa_id: empresaId,
        sucursal_id: sucursalId || null,
        caja_turno_id: cajaTurnoId || null,
        proveedor_id: proveedorId,
        metodo_pago: metodoPago,
        referencia: referencia.trim() || null,
        comprobante_url: comprobanteUrl,
        items: itemsAbonar,
        monto_general_adicional: remanenteGeneral > 0 ? remanenteGeneral : undefined,
      };

      const res = await ProveedorService.registrarAbonoMultiplesTickets(params);
      if (res.error) throw new Error(res.error);

      toast.success(
        `Pago de $${montoNum.toLocaleString("es-MX", { minimumFractionDigits: 2 })} registrado correctamente`
      );
      if (onAbonoRegistrado) onAbonoRegistrado();
      onClose();
    } catch (err: any) {
      console.error("Error al registrar abono(s):", err);
      setErrorMsg(err.message || "Error al procesar el pago");
    } finally {
      setGuardando(false);
    }
  };

  if (!isOpen) return null;

  const montoNumParsed = parseFloat(montoTotal) || 0;
  const saldoRestanteEstimado = Math.max(0, totalDeudaProveedor - montoNumParsed);
  const sinTurnoAbierto =
    (metodoPago === "EFECTIVO_CAJA" || metodoPago === "FONDO_RESERVA") && !cajaTurnoId;

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-zinc-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="abono-modal-title"
    >
      <div className="bg-white w-full max-w-2xl max-h-[92vh] rounded-2xl shadow-2xl border border-zinc-200 flex flex-col overflow-hidden">
        {/* HEADER */}
        <div className="px-5 py-4 bg-zinc-900 text-white flex items-center justify-between border-b border-zinc-800 shrink-0">
          <div className="flex items-center gap-3">
            <span className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl">
              <DollarSign className="w-5 h-5" />
            </span>
            <div>
              <h2 id="abono-modal-title" className="text-base font-bold text-white tracking-tight">
                Pagar / Abonar a Proveedor
              </h2>
              <p className="text-xs text-zinc-300">
                Paga un ticket individual, varios en orden FIFO o liquida toda la cuenta
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="p-2 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-xl transition-colors cursor-pointer"
            title="Cerrar modal (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* BODY */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs bg-zinc-50">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 1. PROVEEDOR */}
          <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-xs space-y-2.5">
            <label className="font-bold text-zinc-900 block text-xs">
              Proveedor Mayorista / Centro de Insumos *
            </label>
            <CustomSelect
              value={proveedorId}
              onChange={handleProveedorChange}
              options={proveedorOptions}
              searchable
              searchPlaceholder="Buscar proveedor..."
              placeholder="Selecciona proveedor..."
              variant="touch"
              className="w-full"
              triggerClassName="w-full"
            />

            {proveedorSeleccionado && (
              <div className="flex items-center justify-between p-3 bg-zinc-100 rounded-xl text-xs">
                <span className="text-zinc-700 font-semibold">Deuda acumulada actual:</span>
                <span
                  className={`font-black font-mono text-sm ${
                    totalDeudaProveedor > 0 ? "text-amber-700" : "text-emerald-700"
                  }`}
                >
                  ${totalDeudaProveedor.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
                </span>
              </div>
            )}
          </div>

          {/* 2. MODALIDAD */}
          <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-zinc-900 text-xs flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-blue-600" />
                ¿Cómo deseas aplicar este pago?
              </span>
              <span className="text-[11px] text-zinc-600 font-semibold">
                {comprasPendientes.length} ticket(s) con saldo
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleCambiarModo("SELECCION")}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[72px] ${
                  modoPago === "SELECCION"
                    ? "bg-blue-50 border-blue-500 text-blue-950 shadow-xs ring-1 ring-blue-300"
                    : "bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-bold text-xs flex items-center gap-1">
                    <Receipt className="w-3.5 h-3.5 text-blue-600" />
                    Tickets Elegidos
                  </span>
                  {selectedTicketIds.size > 0 && (
                    <Badge variant="default" size="sm">
                      {selectedTicketIds.size}
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] text-zinc-600 mt-1">
                  Marca 1 o varios tickets específicos
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleCambiarModo("LIQUIDAR_TODO")}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[72px] ${
                  modoPago === "LIQUIDAR_TODO"
                    ? "bg-emerald-50 border-emerald-500 text-emerald-950 shadow-xs ring-1 ring-emerald-300"
                    : "bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-bold text-xs flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-emerald-600" />
                    Liquidar Todo
                  </span>
                  <Badge variant="success" size="sm">
                    100%
                  </Badge>
                </div>
                <p className="text-[11px] text-zinc-600 mt-1">
                  Salda el total acumulado en 1 clic
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleCambiarModo("LIBRE")}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[72px] ${
                  modoPago === "LIBRE"
                    ? "bg-purple-50 border-purple-500 text-purple-950 shadow-xs ring-1 ring-purple-300"
                    : "bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-bold text-xs flex items-center gap-1">
                    <DollarSign className="w-3.5 h-3.5 text-purple-600" />
                    Monto Libre
                  </span>
                </div>
                <p className="text-[11px] text-zinc-600 mt-1">
                  Abono parcial en cascada FIFO o general
                </p>
              </button>
            </div>

            {(modoPago === "SELECCION" || modoPago === "LIQUIDAR_TODO") && (
              <div className="mt-3 pt-3 border-t border-zinc-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-zinc-800">
                    Tickets pendientes (ordenados por vencimiento FIFO):
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllTickets}
                      className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={handleClearTickets}
                      className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      Limpiar
                    </button>
                  </div>
                </div>

                {loadingCompras ? (
                  <div className="py-6 text-center text-zinc-600 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <span>Cargando tickets pendientes...</span>
                  </div>
                ) : comprasPendientes.length === 0 ? (
                  <div className="py-4 text-center text-zinc-600 bg-zinc-50 rounded-xl border border-dashed border-zinc-300">
                    No hay tickets pendientes con saldo para este proveedor.
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                    {comprasPendientes.map((compra) => {
                      const isSelected = selectedTicketIds.has(compra.id);
                      const saldo = Number(compra.monto_saldo_pendiente || 0);
                      const venc = calcularEstadoVencimiento(
                        compra.fecha_limite_pago,
                        saldo,
                        compra.estatus_pago
                      );

                      return (
                        <div
                          key={compra.id}
                          onClick={() => handleToggleTicket(compra.id)}
                          className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                            isSelected
                              ? "bg-blue-50/80 border-blue-400 ring-1 ring-blue-200"
                              : "bg-white border-zinc-200 hover:bg-zinc-50"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={isSelected ? "text-blue-600" : "text-zinc-400"}>
                              {isSelected ? (
                                <CheckSquare className="w-5 h-5" />
                              ) : (
                                <Square className="w-5 h-5" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-black text-zinc-900 text-xs">
                                  #{compra.folio_ticket_nota}
                                </span>
                                <span className="text-[11px] text-zinc-600">
                                  {compra.fecha_compra}
                                </span>
                                <Badge
                                  variant={
                                    venc.estado === "VENCIDO"
                                      ? "destructive"
                                      : venc.estado === "VENCE_HOY" || venc.estado === "POR_VENCER"
                                      ? "warning"
                                      : "neutral"
                                  }
                                  size="sm"
                                >
                                  {venc.label}
                                </Badge>
                              </div>
                              <p className="text-xs text-zinc-700 truncate mt-0.5">
                                {compra.descripcion}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-[10px] text-zinc-600 block">Saldo</span>
                            <span className="font-mono font-black text-xs text-amber-800">
                              ${saldo.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {selectedTicketIds.size > 0 && (
                  <div className="p-3 bg-blue-50 rounded-xl border border-blue-200 flex items-center justify-between text-xs">
                    <span className="font-bold text-blue-950">
                      {selectedTicketIds.size} ticket(s) seleccionado(s):
                    </span>
                    <strong className="font-mono font-black text-blue-950 text-sm">
                      ${sumaSeleccionados.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
                    </strong>
                  </div>
                )}
              </div>
            )}

            {modoPago === "LIBRE" && comprasPendientes.length > 0 && (
              <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 space-y-2">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={distribuirCascada}
                    onChange={(e) => setDistribuirCascada(e.target.checked)}
                    className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500 cursor-pointer"
                  />
                  <span className="font-bold text-purple-950 text-xs">
                    Distribuir automáticamente en cascada a los tickets más antiguos / vencidos (FIFO)
                  </span>
                </label>
                <p className="text-[11px] text-purple-900 pl-6 leading-relaxed">
                  Liquida primero las notas por fecha de vencimiento más antigua; cualquier excedente
                  se registra como abono a cuenta corriente general.
                </p>
              </div>
            )}
          </div>

          {/* 3. MONTO, MÉTODO Y COMPROBANTE */}
          <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-xs space-y-3">
            <div>
              <label className="font-bold text-zinc-900 block text-xs mb-1.5">
                Monto Total a Pagar ($ MXN) *
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 font-bold text-xl">
                  $
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={montoTotal}
                  onChange={(e) => setMontoTotal(e.target.value)}
                  className="w-full h-14 pl-9 pr-4 bg-zinc-50 border-2 border-zinc-300 rounded-xl focus:outline-none focus:border-emerald-600 font-mono font-black text-zinc-900 text-2xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-zinc-800 block mb-1.5 text-xs">
                  Método de Pago / Fuente *
                </label>
                <CustomSelect
                  value={metodoPago}
                  onChange={(val) => setMetodoPago(val)}
                  options={METODO_OPTIONS}
                  variant="touch"
                  className="w-full"
                  triggerClassName="w-full"
                />
              </div>

              <div>
                <label className="font-bold text-zinc-800 block mb-1.5 text-xs">
                  Referencia / Folio SPEI / Recibo
                </label>
                <input
                  type="text"
                  placeholder="ej. Rastreo BBVA 89123 o Recibo #55"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  className="w-full h-12 px-3.5 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:border-blue-600 text-zinc-900"
                />
              </div>
            </div>

            {sinTurnoAbierto && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  No se detectó un turno de caja abierto en esta sucursal. Puedes continuar, pero el
                  egreso quedará sin turno asignado hasta que se concilie manualmente.
                </span>
              </div>
            )}

            {/* Comprobante SPEI / Recibo (Opcional) */}
            <div>
              <label className="font-bold text-zinc-800 block mb-1.5 text-xs">
                Comprobante de Pago / Captura SPEI (Opcional)
              </label>
              <label className="w-full h-11 px-3.5 bg-zinc-50 hover:bg-zinc-100 border border-dashed border-zinc-300 rounded-xl flex items-center justify-between cursor-pointer transition-colors">
                <span className="flex items-center gap-2 text-xs text-zinc-700 font-semibold truncate">
                  {comprobanteFile ? (
                    <>
                      <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate text-emerald-800">{comprobanteFile.name}</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 text-zinc-500 shrink-0" />
                      <span>Adjuntar foto o PDF del comprobante SPEI</span>
                    </>
                  )}
                </span>
                {comprobanteFile && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setComprobanteFile(null);
                    }}
                    className="text-zinc-500 hover:text-zinc-900 p-1"
                    title="Quitar archivo"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => setComprobanteFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          </div>

          {/* 4. RESUMEN */}
          {montoNumParsed > 0 && proveedorSeleccionado && (
            <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-200 text-xs space-y-1.5">
              <div className="flex justify-between items-center text-zinc-800">
                <span>Deuda actual del proveedor:</span>
                <span className="font-mono font-bold">
                  ${totalDeudaProveedor.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between items-center text-emerald-950 font-bold">
                <span>Monto a abonar en esta operación:</span>
                <span className="font-mono text-sm font-black text-emerald-700">
                  -${montoNumParsed.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between items-center pt-1.5 border-t border-emerald-200 text-zinc-900 font-black">
                <span>Nuevo Saldo Deudor Estimado:</span>
                <span
                  className={`font-mono text-sm ${
                    saldoRestanteEstimado === 0 ? "text-emerald-700" : "text-amber-800"
                  }`}
                >
                  ${saldoRestanteEstimado.toLocaleString("es-MX", { minimumFractionDigits: 2 })} MXN
                  {saldoRestanteEstimado === 0 && " (Totalmente Liquidado)"}
                </span>
              </div>
            </div>
          )}

          {/* ACCIONES */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-200">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={onClose}
              disabled={guardando}
              className="h-12 px-5"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="success"
              size="touch"
              loading={guardando}
              disabled={guardando || montoNumParsed <= 0}
              leftIcon={!guardando ? <CheckCircle2 className="w-5 h-5" /> : undefined}
            >
              {guardando
                ? "Procesando pago..."
                : `Confirmar Pago de $${montoNumParsed.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
