"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  FileText,
  DollarSign,
  Building2,
  Calendar,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Download,
  Camera,
  Car,
  Package,
  Receipt,
  MessageCircle,
  Phone,
  Loader2,
  Ban,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { CustomSelect, SelectOption } from "@/components/ui/Select";
import { useTenant } from "@/context/TenantContext";
import {
  ProveedorService,
  DetalleTicketCompra,
  CompraConProveedor,
} from "@/services/proveedorService";
import { getLocalDateString } from "@/lib/proveedoresUtils";
import { useModalDismiss } from "@/hooks/useModalDismiss";

interface DetalleTicketProveedorModalProps {
  isOpen: boolean;
  onClose: () => void;
  compraId: string | null;
  compraInicial?: CompraConProveedor | null;
  empresaId: string;
  empresaNombre?: string;
  onAbonarClick?: (compra: DetalleTicketCompra) => void;
  onTicketActualizado?: () => void;
}

const GARANTIA_OPTIONS: SelectOption<string>[] = [
  { value: "VIGENTE", label: "VIGENTE (En periodo de cobertura)", dotColor: "bg-emerald-500" },
  { value: "EN_RECLAMACION", label: "EN RECLAMACIÓN (Pieza en revisión)", dotColor: "bg-amber-500" },
  { value: "APLICADA", label: "APLICADA (Reemplazo / Nota de crédito)", dotColor: "bg-blue-500" },
  { value: "EXPIRADA", label: "EXPIRADA (Plazo concluido)", dotColor: "bg-zinc-400" },
  { value: "RECHAZADA", label: "RECHAZADA (Proveedor no procedió)", dotColor: "bg-rose-500" },
];

export function DetalleTicketProveedorModal({
  isOpen,
  onClose,
  compraId,
  compraInicial,
  empresaId,
  empresaNombre,
  onAbonarClick,
  onTicketActualizado,
}: DetalleTicketProveedorModalProps) {
  const { empresa } = useTenant();
  const nombreTaller = empresaNombre || empresa?.nombre_comercial || "nuestro taller";

  const [detalle, setDetalle] = useState<DetalleTicketCompra | null>(
    (compraInicial as DetalleTicketCompra) || null
  );
  const [cargando, setCargando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [estatusGarantia, setEstatusGarantia] = useState<string>("VIGENTE");
  const [notasGarantia, setNotasGarantia] = useState<string>("");
  const [guardandoGarantia, setGuardandoGarantia] = useState(false);
  const [garantiaActualizadaMsg, setGarantiaActualizadaMsg] = useState<string | null>(null);

  const [subiendoEvidencia, setSubiendoEvidencia] = useState(false);
  const [subidaExitosa, setSubidaExitosa] = useState(false);

  // Confirmación inline de anulación (cero modal anidado)
  const [confirmandoAnulacion, setConfirmandoAnulacion] = useState(false);
  const [motivoAnulacion, setMotivoAnulacion] = useState("");
  const [anulando, setAnulando] = useState(false);

  const busy = guardandoGarantia || subiendoEvidencia || anulando;

  const { handleBackdropClick } = useModalDismiss({
    isOpen,
    onClose,
    disabled: busy,
  });

  useEffect(() => {
    if (isOpen && compraId) {
      setConfirmandoAnulacion(false);
      setMotivoAnulacion("");
      cargarDetalleTicket(compraId);
    } else if (!isOpen) {
      setErrorMsg(null);
      setGarantiaActualizadaMsg(null);
      setSubidaExitosa(false);
      setConfirmandoAnulacion(false);
    }
  }, [isOpen, compraId]);

  useEffect(() => {
    if (compraInicial && (!detalle || detalle.id !== compraInicial.id)) {
      setDetalle(compraInicial as DetalleTicketCompra);
      setEstatusGarantia(compraInicial.estatus_garantia || "VIGENTE");
      setNotasGarantia(compraInicial.notas_garantia || "");
    }
  }, [compraInicial]);

  const cargarDetalleTicket = async (id: string) => {
    setCargando(true);
    setErrorMsg(null);
    try {
      const res = await ProveedorService.obtenerDetalleCompra(id);
      if (res.error) throw new Error(res.error);
      if (res.data) {
        setDetalle(res.data);
        setEstatusGarantia(res.data.estatus_garantia || "VIGENTE");
        setNotasGarantia(res.data.notas_garantia || "");
      }
    } catch (err: any) {
      console.error("Error al cargar detalle del ticket:", err);
      setErrorMsg(err.message || "No se pudo obtener el detalle del ticket");
    } finally {
      setCargando(false);
    }
  };

  const handleActualizarGarantia = async () => {
    if (!detalle) return;
    setGuardandoGarantia(true);
    setGarantiaActualizadaMsg(null);
    setErrorMsg(null);
    try {
      const res = await ProveedorService.actualizarEstatusGarantia(
        detalle.id,
        estatusGarantia as any,
        notasGarantia
      );
      if (res.error) throw new Error(res.error);
      setGarantiaActualizadaMsg("Garantía actualizada correctamente");
      toast.success("Póliza de garantía actualizada");
      setDetalle({
        ...detalle,
        estatus_garantia: estatusGarantia,
        notas_garantia: notasGarantia,
      });
      onTicketActualizado?.();
    } catch (err: any) {
      setErrorMsg(err.message || "Error al actualizar garantía");
    } finally {
      setGuardandoGarantia(false);
    }
  };

  const handleSubirEvidencia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !detalle) return;

    setSubiendoEvidencia(true);
    setErrorMsg(null);
    try {
      const res = await ProveedorService.adjuntarEvidenciaCompra(
        detalle.id,
        file,
        empresaId,
        detalle.proveedor_id
      );
      if (res.error) throw new Error(res.error);
      if (res.publicUrl) {
        setDetalle({
          ...detalle,
          evidencia_url: res.publicUrl,
          evidencia_tipo: file.type.includes("pdf") ? "PDF" : "IMAGE",
        });
        setSubidaExitosa(true);
        toast.success("Comprobante archivado exitosamente");
        onTicketActualizado?.();
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Error al subir comprobante");
    } finally {
      setSubiendoEvidencia(false);
    }
  };

  const handleAnularTicket = async () => {
    if (!detalle) return;
    setAnulando(true);
    setErrorMsg(null);
    try {
      const res = await ProveedorService.cancelarCompraProveedor(detalle.id, motivoAnulacion);
      if (res.error) throw new Error(res.error);
      const detallesReversion: string[] = [];
      if (res.saldoRevertido && res.saldoRevertido > 0) {
        detallesReversion.push(
          `$${res.saldoRevertido.toLocaleString("es-MX", {
            minimumFractionDigits: 2,
          })} de saldo revertido`
        );
      }
      if (res.movimientoCajaRevertido) {
        detallesReversion.push("egreso de caja revertido");
      }
      toast.success(
        detallesReversion.length > 0
          ? `Ticket anulado (${detallesReversion.join(" • ")})`
          : "Ticket anulado correctamente"
      );
      setConfirmandoAnulacion(false);
      onTicketActualizado?.();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "No se pudo anular el ticket");
    } finally {
      setAnulando(false);
    }
  };

  if (!isOpen || (!detalle && !cargando)) return null;

  const isPdf =
    detalle?.evidencia_tipo === "PDF" ||
    detalle?.evidencia_url?.toLowerCase().includes(".pdf");
  const isCancelado = detalle?.estatus_pago === "CANCELADO";
  const tieneDeuda = !isCancelado && Number(detalle?.monto_saldo_pendiente || 0) > 0;
  const hoyStr = getLocalDateString();
  const esVencida =
    tieneDeuda &&
    Boolean(detalle?.fecha_limite_pago && detalle.fecha_limite_pago < hoyStr);

  const telLimpio = detalle?.proveedor?.whatsapp || detalle?.proveedor?.telefono || "";
  const numWhatsapp = telLimpio.replace(/[^0-9]/g, "");
  const waUrl = numWhatsapp
    ? `https://wa.me/${numWhatsapp.startsWith("52") ? numWhatsapp : `52${numWhatsapp}`}?text=${encodeURIComponent(
        `Hola, te contacto de ${nombreTaller} referente al ticket/nota #${
          detalle?.folio_ticket_nota || ""
        }`
      )}`
    : null;

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-zinc-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detalle-ticket-title"
    >
      <div className="bg-white w-full max-w-5xl max-h-[92vh] rounded-2xl shadow-2xl border border-zinc-200 flex flex-col overflow-hidden">
        {/* HEADER */}
        <div className="px-5 py-4 bg-zinc-900 text-white flex items-center justify-between border-b border-zinc-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="p-2 bg-sky-500/20 text-sky-400 rounded-xl shrink-0">
              <Receipt className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="detalle-ticket-title" className="text-base font-bold text-white tracking-tight">
                  Detalle del Ticket / Factura:
                </h2>
                <span className="font-mono font-black text-sky-300 bg-sky-950/80 px-2.5 py-0.5 rounded-lg border border-sky-800 text-sm">
                  #{detalle?.folio_ticket_nota || "S/F"}
                </span>

                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold text-xs uppercase flex items-center gap-1 ${
                    isCancelado
                      ? "bg-rose-500/20 text-rose-200 border border-rose-500/40"
                      : detalle?.estatus_pago === "PAGADO"
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                      : detalle?.estatus_pago === "PARCIAL"
                      ? "bg-blue-500/20 text-blue-200 border border-blue-500/40"
                      : "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                  }`}
                >
                  {isCancelado ? (
                    <Ban className="w-3.5 h-3.5" />
                  ) : detalle?.estatus_pago === "PAGADO" ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  {detalle?.estatus_pago}
                </span>

                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold text-xs uppercase flex items-center gap-1 ${
                    detalle?.estatus_garantia === "VIGENTE"
                      ? "bg-emerald-950/80 text-emerald-200 border border-emerald-700/60"
                      : detalle?.estatus_garantia === "EN_RECLAMACION"
                      ? "bg-amber-950/80 text-amber-200 border border-amber-700/60"
                      : "bg-zinc-800 text-zinc-200 border border-zinc-700"
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  {(detalle?.estatus_garantia || "VIGENTE").replace(/_/g, " ")}
                </span>
              </div>
              <p className="text-xs text-zinc-300 truncate mt-0.5">
                {detalle?.proveedor?.nombre_comercial || "Proveedor Mayorista"}
                {detalle?.descripcion ? ` • ${detalle.descripcion}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cargando && <Loader2 className="w-4 h-4 text-sky-400 animate-spin mr-1" />}
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="p-2 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-xl transition-colors cursor-pointer"
              title="Cerrar detalle (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-zinc-50 space-y-5">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Banner Proveedor */}
          <div className="bg-white rounded-xl p-4 border border-zinc-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-zinc-100 text-zinc-800 rounded-xl">
                <Building2 className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-extrabold text-zinc-900 text-sm">
                    {detalle?.proveedor?.nombre_comercial || "Proveedor"}
                  </h3>
                  {detalle?.proveedor?.categoria && (
                    <Badge variant="neutral" size="sm">
                      {detalle.proveedor.categoria}
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 mt-0.5">
                  {detalle?.proveedor?.rfc && (
                    <span>
                      RFC: <strong className="text-zinc-900 font-mono">{detalle.proveedor.rfc}</strong>
                    </span>
                  )}
                  {detalle?.proveedor?.dias_credito !== undefined &&
                    detalle.proveedor.dias_credito !== null && (
                      <span>
                        Crédito:{" "}
                        <strong className="text-zinc-900">
                          {Number(detalle.proveedor.dias_credito) > 0
                            ? `${detalle.proveedor.dias_credito} días`
                            : "Contado"}
                        </strong>
                      </span>
                    )}
                  {detalle?.proveedor?.contacto_nombre && (
                    <span>
                      Asesor: <strong className="text-zinc-900">{detalle.proveedor.contacto_nombre}</strong>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 px-3.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  WhatsApp
                </a>
              )}
              {detalle?.proveedor?.telefono && (
                <a
                  href={`tel:${detalle.proveedor.telefono}`}
                  className="h-10 px-3.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Phone className="w-4 h-4 text-zinc-700" />
                  Llamar
                </a>
              )}
              {!isCancelado && !confirmandoAnulacion && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmandoAnulacion(true)}
                  className="h-10 border-rose-200 text-rose-700 hover:bg-rose-50"
                  leftIcon={<Ban className="w-3.5 h-3.5" />}
                >
                  Anular Ticket
                </Button>
              )}
            </div>
          </div>

          {/* Confirmación inline de anulación (sin modal anidado) */}
          {confirmandoAnulacion && !isCancelado && (
            <div className="p-4 bg-rose-50 border border-rose-300 rounded-xl space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-rose-950 text-xs sm:text-sm">
                    ¿Confirmas anular el ticket #{detalle?.folio_ticket_nota}?
                  </h4>
                  <p className="text-xs text-rose-800 mt-0.5">
                    El ticket pasará a estatus <strong>CANCELADO</strong> y su saldo pendiente (
                    <strong>
                      ${Number(detalle?.monto_saldo_pendiente || 0).toLocaleString("es-MX", {
                        minimumFractionDigits: 2,
                      })}
                    </strong>
                    ) se revertirá del saldo deudor del proveedor.
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="Motivo de anulación (opcional, ej. nota duplicada o devolución total)"
                  value={motivoAnulacion}
                  onChange={(e) => setMotivoAnulacion(e.target.value)}
                  className="flex-1 h-10 px-3 bg-white border border-rose-300 rounded-xl text-xs text-zinc-900"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmandoAnulacion(false)}
                    disabled={anulando}
                    className="h-10"
                  >
                    Cancelar
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    loading={anulando}
                    onClick={handleAnularTicket}
                    className="h-10"
                  >
                    Sí, Anular Ticket
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* KPI FINANCIEROS */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-zinc-200 shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 block">
                Costo Total Ticket
              </span>
              <p className="text-xl font-black font-mono text-zinc-900 mt-1">
                ${Number(detalle?.monto_costo || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[11px] text-zinc-600 mt-0.5 block">
                Comprado el {detalle?.fecha_compra || "N/A"}
              </span>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-zinc-200 shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 block">
                Monto Pagado
              </span>
              <p className="text-xl font-black font-mono text-emerald-700 mt-1">
                ${Number(detalle?.monto_pagado || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[11px] text-emerald-700 mt-0.5 block font-medium">
                {detalle?.estatus_pago === "PAGADO"
                  ? "100% Cubierto"
                  : isCancelado
                  ? "Ticket anulado"
                  : "Abonos aplicados"}
              </span>
            </div>

            <div
              className={`p-3.5 rounded-xl border shadow-xs ${
                tieneDeuda
                  ? esVencida
                    ? "bg-rose-50 border-rose-200"
                    : "bg-amber-50 border-amber-200"
                  : "bg-white border-zinc-200"
              }`}
            >
              <span
                className={`text-[11px] font-bold uppercase tracking-wider block ${
                  tieneDeuda
                    ? esVencida
                      ? "text-rose-800"
                      : "text-amber-900"
                    : "text-zinc-600"
                }`}
              >
                Saldo Pendiente
              </span>
              <p
                className={`text-xl font-black font-mono mt-1 ${
                  tieneDeuda
                    ? esVencida
                      ? "text-rose-700"
                      : "text-amber-800"
                    : "text-emerald-700"
                }`}
              >
                ${Number(detalle?.monto_saldo_pendiente || 0).toLocaleString("es-MX", {
                  minimumFractionDigits: 2,
                })}
              </p>
              <span
                className={`text-[11px] mt-0.5 block font-bold ${
                  esVencida
                    ? "text-rose-700"
                    : tieneDeuda
                    ? "text-amber-800"
                    : "text-emerald-700"
                }`}
              >
                {isCancelado
                  ? "Cancelado"
                  : esVencida
                  ? `Venció: ${detalle?.fecha_limite_pago}`
                  : tieneDeuda
                  ? `Vence: ${detalle?.fecha_limite_pago || "Sin fecha fija"}`
                  : "Liquidado sin adeudo"}
              </span>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-zinc-200 shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 block">
                  Fuente de Pago
                </span>
                <p className="text-sm font-bold text-zinc-900 mt-1">
                  {detalle?.fuente_pago ? detalle.fuente_pago.replace(/_/g, " ") : "N/A"}
                </p>
              </div>

              {tieneDeuda && onAbonarClick && (
                <Button
                  variant="success"
                  size="default"
                  onClick={() => {
                    onClose();
                    onAbonarClick(detalle!);
                  }}
                  className="mt-2 w-full h-11 font-bold"
                  leftIcon={<DollarSign className="w-4 h-4" />}
                >
                  Abonar a este Ticket
                </Button>
              )}
            </div>
          </div>

          {/* LAYOUT PRINCIPAL */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* COLUMNA IZQUIERDA */}
            <div className="lg:col-span-7 space-y-4">
              {detalle?.orden ? (
                <div className="bg-white rounded-xl p-4 border border-zinc-200 shadow-xs">
                  <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5 mb-2.5">
                    <span className="text-xs font-bold text-zinc-900 flex items-center gap-2">
                      <Car className="w-4 h-4 text-sky-600" />
                      Orden de Trabajo Vinculada
                    </span>
                    <Badge variant="info" size="sm" className="font-mono font-black">
                      OT #{detalle.orden.folio}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-zinc-600 block text-[10px] uppercase font-semibold">
                        Vehículo
                      </span>
                      <p className="font-bold text-zinc-900 mt-0.5">
                        {detalle.orden.vehiculo
                          ? `${detalle.orden.vehiculo.marca} ${detalle.orden.vehiculo.modelo} ${
                              detalle.orden.vehiculo.anio || ""
                            }`
                          : "Vehículo en taller"}
                      </p>
                      {detalle.orden.vehiculo?.placas && (
                        <span className="text-zinc-600 font-mono text-[11px]">
                          Placas: {detalle.orden.vehiculo.placas}
                        </span>
                      )}
                    </div>

                    <div>
                      <span className="text-zinc-600 block text-[10px] uppercase font-semibold">
                        Cliente
                      </span>
                      <p className="font-bold text-zinc-900 mt-0.5">
                        {detalle.orden.vehiculo?.cliente?.nombre || "Cliente en mostrador"}
                      </p>
                      {detalle.orden.vehiculo?.cliente?.telefono && (
                        <span className="text-zinc-600 text-[11px]">
                          Tel: {detalle.orden.vehiculo.cliente.telefono}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-zinc-100 rounded-xl p-3 border border-zinc-200 text-xs text-zinc-700 flex items-center gap-2">
                  <Package className="w-4 h-4 text-zinc-500 shrink-0" />
                  <span>
                    <strong>Compra general de almacén / mostrador:</strong> Este ticket no está
                    vinculado a una orden de servicio específica.
                  </span>
                </div>
              )}

              {/* Partidas */}
              <div className="bg-white rounded-xl p-4 border border-zinc-200 shadow-xs">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5 mb-2.5">
                  <span className="text-xs font-bold text-zinc-900 flex items-center gap-2">
                    <Package className="w-4 h-4 text-emerald-600" />
                    Partidas / Refacciones del Ticket ({detalle?.refacciones?.length || 0})
                  </span>
                  <span className="text-[11px] text-zinc-600 font-medium">
                    {detalle?.refacciones && detalle.refacciones.length > 0
                      ? `${detalle.refacciones.length} concepto(s)`
                      : "Partida única"}
                  </span>
                </div>

                {detalle?.refacciones && detalle.refacciones.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-zinc-700">
                      <thead className="bg-zinc-50 text-zinc-800 font-bold uppercase text-[10px] border-b border-zinc-200">
                        <tr>
                          <th className="py-2 px-2.5">Refacción / Pieza</th>
                          <th className="py-2 px-2.5 text-center">Cant.</th>
                          <th className="py-2 px-2.5 text-right">Costo Unit.</th>
                          <th className="py-2 px-2.5 text-right">Subtotal</th>
                          <th className="py-2 px-2.5">Garantía</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {detalle.refacciones.map((ref) => (
                          <tr key={ref.id} className="hover:bg-zinc-50">
                            <td className="py-2 px-2.5">
                              <p className="font-bold text-zinc-900">{ref.nombre}</p>
                              {ref.numero_parte && (
                                <span className="font-mono text-[10px] text-zinc-600">
                                  P/N: {ref.numero_parte}
                                </span>
                              )}
                              {ref.paquete_operacion && (
                                <span className="ml-2 text-[10px] bg-zinc-100 text-zinc-700 px-1.5 py-0.5 rounded font-medium">
                                  {ref.paquete_operacion}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 text-center font-bold text-zinc-900">
                              {ref.cantidad}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono text-zinc-700">
                              ${Number(ref.costo_unitario || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono font-bold text-zinc-900">
                              ${Number(ref.subtotal || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-2 px-2.5 text-[11px] text-zinc-600">
                              {ref.garantia_especifica || `${detalle.meses_garantia || 1} meses`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-3 bg-zinc-50 rounded-lg text-xs text-zinc-800">
                    <span className="text-[10px] font-bold uppercase text-zinc-600 block mb-0.5">
                      Concepto / Descripción del Ticket
                    </span>
                    <p className="font-semibold text-zinc-900">{detalle?.descripcion}</p>
                    <p className="text-[11px] text-zinc-600 mt-1">
                      Este ticket fue registrado como partida global de mostrador.
                    </p>
                  </div>
                )}
              </div>

              {/* Póliza de Garantía */}
              <div className="bg-white rounded-xl p-4 border border-zinc-200 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
                  <span className="text-xs font-bold text-zinc-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    Póliza de Garantía del Proveedor
                  </span>
                  <span className="text-[11px] text-zinc-600 font-semibold">
                    {detalle?.meses_garantia || 1} mes(es) de cobertura
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-[11px] font-bold text-zinc-700 block mb-1">
                      Estatus de Garantía
                    </label>
                    <CustomSelect
                      value={estatusGarantia}
                      onChange={setEstatusGarantia}
                      options={GARANTIA_OPTIONS}
                      variant="default"
                      className="w-full"
                      triggerClassName="w-full"
                    />
                  </div>

                  <div>
                    <span className="text-[11px] font-bold text-zinc-700 block mb-1">
                      Fecha Vencimiento Garantía
                    </span>
                    <div className="h-10 px-3 bg-zinc-100 rounded-xl border border-zinc-200 flex items-center gap-2 font-mono text-xs text-zinc-900">
                      <Calendar className="w-3.5 h-3.5 text-zinc-600" />
                      {detalle?.fecha_vencimiento_garantia || "Sin fecha calculada"}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-zinc-700 block mb-1">
                    Notas / Bitácora de Garantía y Reclamaciones
                  </label>
                  <textarea
                    rows={2}
                    placeholder="ej. Se entregó amortiguador con fuga al asesor el 12 de Nov. Folio de garantía #G-882..."
                    value={notasGarantia}
                    onChange={(e) => setNotasGarantia(e.target.value)}
                    className="w-full p-2.5 bg-zinc-50 border border-zinc-300 rounded-xl text-xs text-zinc-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="flex items-center justify-between pt-1 gap-2 flex-wrap">
                  {garantiaActualizadaMsg ? (
                    <span className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {garantiaActualizadaMsg}
                    </span>
                  ) : (
                    <span className="text-[11px] text-zinc-600">
                      Guarda cambios si el proveedor aceptó un reemplazo o nota de crédito.
                    </span>
                  )}
                  <Button
                    variant="default"
                    size="sm"
                    loading={guardandoGarantia}
                    onClick={handleActualizarGarantia}
                    className="h-10 px-4 bg-zinc-900 hover:bg-zinc-800 border-zinc-900"
                  >
                    Guardar Garantía
                  </Button>
                </div>
              </div>

              {/* Historial de Abonos */}
              <div className="bg-white rounded-xl p-4 border border-zinc-200 shadow-xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
                  <span className="text-xs font-bold text-zinc-900 flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                    Historial de Abonos Aplicados ({detalle?.abonos?.length || 0})
                  </span>
                  {tieneDeuda && onAbonarClick && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onAbonarClick(detalle!);
                      }}
                      className="text-xs text-emerald-700 hover:text-emerald-800 font-bold cursor-pointer"
                    >
                      + Nuevo Abono
                    </button>
                  )}
                </div>

                {detalle?.abonos && detalle.abonos.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-zinc-700">
                      <thead className="bg-zinc-50 text-zinc-800 font-bold uppercase text-[10px] border-b border-zinc-200">
                        <tr>
                          <th className="py-2 px-2.5">Fecha</th>
                          <th className="py-2 px-2.5 text-right">Monto</th>
                          <th className="py-2 px-2.5">Método</th>
                          <th className="py-2 px-2.5 font-mono">Referencia</th>
                          <th className="py-2 px-2.5 text-center">Comprobante</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {detalle.abonos.map((abono) => (
                          <tr key={abono.id} className="hover:bg-zinc-50">
                            <td className="py-2 px-2.5 whitespace-nowrap text-zinc-800">
                              {new Date(abono.fecha_abono).toLocaleDateString("es-MX", {
                                year: "numeric",
                                month: "short",
                                day: "numeric",
                              })}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono font-black text-emerald-700">
                              ${Number(abono.monto).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-2 px-2.5 text-zinc-700">
                              {abono.metodo_pago.replace(/_/g, " ")}
                            </td>
                            <td className="py-2 px-2.5 font-mono text-[11px] text-zinc-600">
                              {abono.referencia || "S/R"}
                            </td>
                            <td className="py-2 px-2.5 text-center">
                              {abono.comprobante_url ? (
                                <a
                                  href={abono.comprobante_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  Ver
                                </a>
                              ) : (
                                <span className="text-zinc-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-600 py-2">
                    No se han registrado abonos específicos a este ticket aún.
                  </p>
                )}
              </div>
            </div>

            {/* COLUMNA DERECHA: Evidencia */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white rounded-xl p-4 border border-zinc-200 shadow-xs flex flex-col h-full min-h-[380px]">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5 mb-3">
                  <span className="text-xs font-bold text-zinc-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-sky-600" />
                    Comprobante / Ticket Digital
                  </span>

                  {detalle?.evidencia_url && (
                    <div className="flex items-center gap-1.5">
                      <a
                        href={detalle.evidencia_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors"
                        title="Abrir en pestaña nueva"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                      <a
                        href={detalle.evidencia_url}
                        download={`Ticket_${detalle.folio_ticket_nota || "nota"}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors"
                        title="Descargar archivo"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    </div>
                  )}
                </div>

                <div className="flex-1 bg-zinc-900 rounded-xl overflow-hidden flex items-center justify-center min-h-[280px] relative p-2">
                  {detalle?.evidencia_url ? (
                    isPdf ? (
                      <iframe
                        src={detalle.evidencia_url}
                        title={`Ticket ${detalle.folio_ticket_nota}`}
                        className="w-full h-full min-h-[350px] rounded border border-zinc-800 bg-white"
                      />
                    ) : (
                      <img
                        src={detalle.evidencia_url}
                        alt={`Ticket ${detalle.folio_ticket_nota}`}
                        className="max-h-[420px] max-w-full object-contain rounded shadow"
                      />
                    )
                  ) : (
                    <div className="text-center p-6 text-zinc-300">
                      <Receipt className="w-12 h-12 text-zinc-500 mx-auto mb-2" />
                      <p className="font-bold text-zinc-200 text-xs">Sin ticket adjunto</p>
                      <p className="text-[11px] text-zinc-400 mt-1 max-w-xs mx-auto">
                        Aún no se ha adjuntado foto ni PDF de este ticket o nota de compra.
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-3 border-t border-zinc-100">
                  <label className="w-full h-12 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer border border-zinc-300">
                    {subiendoEvidencia ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                        <span>Subiendo comprobante...</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-4 h-4 text-zinc-700" />
                        <span>
                          {detalle?.evidencia_url
                            ? "Reemplazar Foto / PDF del Ticket"
                            : "Subir Foto o PDF del Ticket"}
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      disabled={subiendoEvidencia}
                      onChange={handleSubirEvidencia}
                      className="hidden"
                    />
                  </label>
                  {subidaExitosa && (
                    <p className="text-[11px] text-emerald-700 font-bold text-center mt-1.5 flex items-center justify-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Comprobante archivado exitosamente
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 bg-white border-t border-zinc-200 flex items-center justify-between text-xs shrink-0">
          <span className="text-zinc-600">
            ID: <strong className="font-mono text-zinc-800">{detalle?.id}</strong>
          </span>
          <Button
            variant="default"
            size="lg"
            onClick={onClose}
            disabled={busy}
            className="h-11 px-5 bg-zinc-900 hover:bg-zinc-800 border-zinc-900"
          >
            Cerrar
          </Button>
        </div>
      </div>
    </div>
  );
}
