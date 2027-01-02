"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Camera,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Hash,
  DollarSign,
  CheckSquare,
  Square,
  Wand2,
  Receipt,
  Package,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/Button";
import { CustomSelect, SelectOption } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { ProveedorService, Proveedor, CompraProveedorInsert } from "@/services/proveedorService";
import {
  addDaysLocal,
  addMonthsLocal,
  getCategoriaConfig,
  getLocalDateString,
} from "@/lib/proveedoresUtils";
import { useModalDismiss } from "@/hooks/useModalDismiss";

export interface RefaccionItemParaTicket {
  id: string;
  nombre: string;
  cantidad?: number;
  costo_unitario?: number;
  numero_parte?: string;
  compra_proveedor_id?: string | null;
  folio_ticket_nota?: string | null;
  proveedor?: string | null;
}

interface ProveedorEvidenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  empresaId: string;
  sucursalId?: string;
  cajaTurnoId?: string;
  ordenServicioId?: string;
  cotizacionId?: string;
  defaultDescripcion?: string;
  defaultMonto?: number;
  defaultProveedorId?: string;
  proveedoresIniciales?: Proveedor[];
  refaccionesDisponibles?: RefaccionItemParaTicket[];
  serviciosDisponibles?: Array<{ id: string; nombre: string; precio?: number; cantidad?: number }>;
  preselectedRefaccionId?: string;
  editingCompra?: any | null;
  onCompraRegistrada?: (
    compra: any,
    refaccionIdsSeleccionadas?: string[],
    servicioIdsSeleccionados?: string[],
    refaccionIdsDesvinculadas?: string[]
  ) => void;
}

type FuentePago = "CAJA_CHICA" | "FONDO_RESERVA" | "TRANSFERENCIA" | "CREDITO_PENDIENTE";

const FUENTE_PAGO_OPTIONS: SelectOption<FuentePago>[] = [
  { value: "CAJA_CHICA", label: "Efectivo de Caja Chica (Genera Vale)" },
  { value: "FONDO_RESERVA", label: "Fondo 2: Reserva Taller" },
  { value: "CREDITO_PENDIENTE", label: "A Crédito (Pendiente / Pasivo CxP)" },
  { value: "TRANSFERENCIA", label: "Transferencia SPEI del Taller" },
];

const GARANTIA_OPTIONS: SelectOption<number>[] = [
  { value: 1, label: "1 Mes (30 días)" },
  { value: 3, label: "3 Meses (90 días)" },
  { value: 6, label: "6 Meses" },
  { value: 12, label: "1 Año (12 meses)" },
  { value: 24, label: "2 Años" },
];

export function ProveedorEvidenceModal({
  isOpen,
  onClose,
  empresaId,
  sucursalId,
  cajaTurnoId,
  ordenServicioId,
  cotizacionId,
  defaultDescripcion = "",
  defaultMonto = 0,
  defaultProveedorId,
  proveedoresIniciales,
  refaccionesDisponibles = [],
  serviciosDisponibles = [],
  preselectedRefaccionId,
  editingCompra = null,
  onCompraRegistrada,
}: ProveedorEvidenceModalProps) {
  const isEditMode = Boolean(editingCompra?.id);
  const [proveedores, setProveedores] = useState<Proveedor[]>(proveedoresIniciales || []);
  const [loadingProveedores, setLoadingProveedores] = useState(false);

  const [proveedorId, setProveedorId] = useState<string>(defaultProveedorId || "");
  const [folioTicket, setFolioTicket] = useState<string>("");
  const [descripcion, setDescripcion] = useState<string>(defaultDescripcion);
  const [isDescripcionCustom, setIsDescripcionCustom] = useState(false);
  const [montoCosto, setMontoCosto] = useState<string>(defaultMonto > 0 ? String(defaultMonto) : "");
  const [fuentePago, setFuentePago] = useState<FuentePago>("CAJA_CHICA");
  const [fechaCompra, setFechaCompra] = useState<string>(() => getLocalDateString());
  const [mesesGarantia, setMesesGarantia] = useState<number>(1);
  const [notasGarantia, setNotasGarantia] = useState<string>("");
  const [motivoEdicion, setMotivoEdicion] = useState<string>("");
  const [isAmountLocked, setIsAmountLocked] = useState<boolean>(false);
  const [amountLockReason, setAmountLockReason] = useState<string | null>(null);
  const [initialLinkedRefIds, setInitialLinkedRefIds] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);

  const [selectedRefaccionIds, setSelectedRefaccionIds] = useState<string[]>([]);
  const [selectedServicioIds, setSelectedServicioIds] = useState<string[]>([]);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { handleBackdropClick } = useModalDismiss({
    isOpen,
    onClose,
    disabled: isSubmitting,
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  // Limpiar ObjectURL para evitar fugas de memoria
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const generarConcepto = (refIds: string[], servIds: string[]): string => {
    const nombres: string[] = [];
    refaccionesDisponibles
      .filter((r) => refIds.includes(r.id))
      .forEach((r) => {
        const pn = r.numero_parte ? ` (${r.numero_parte})` : "";
        nombres.push(`${r.nombre}${pn}`);
      });
    serviciosDisponibles
      .filter((s) => servIds.includes(s.id))
      .forEach((s) => {
        nombres.push(s.nombre);
      });
    return nombres.join(", ");
  };

  const applyProveedorDefaults = (prov?: Proveedor) => {
    if (!prov) return;
    setMesesGarantia(prov.meses_garantia_default || 1);
    setFuentePago(prov.dias_credito > 0 ? "CREDITO_PENDIENTE" : "CAJA_CHICA");
  };

  useEffect(() => {
    if (!isOpen || !empresaId) return;

    setErrorMsg(null);
    setSelectedFile(null);
    setPreviewUrl(null);
    setMotivoEdicion("");
    setIsAmountLocked(false);
    setAmountLockReason(null);

    if (proveedoresIniciales && proveedoresIniciales.length > 0) {
      setProveedores(proveedoresIniciales);
    } else {
      cargarProveedores();
    }

    if (editingCompra?.id) {
      setProveedorId(editingCompra.proveedor_id || defaultProveedorId || "");
      setFolioTicket(editingCompra.folio_ticket_nota || "");
      setDescripcion(editingCompra.descripcion || "");
      setIsDescripcionCustom(true);
      setMontoCosto(String(Number(editingCompra.monto_costo || 0)));
      setFuentePago((editingCompra.fuente_pago as FuentePago) || "CAJA_CHICA");
      setFechaCompra(editingCompra.fecha_compra || getLocalDateString());
      setMesesGarantia(Number(editingCompra.meses_garantia || 1));
      setNotasGarantia("");

      const currentlyLinked = refaccionesDisponibles
        .filter((r) => r.compra_proveedor_id === editingCompra.id)
        .map((r) => r.id);
      setInitialLinkedRefIds(currentlyLinked);
      setSelectedRefaccionIds(currentlyLinked);
      setSelectedServicioIds([]);

      // Verificar si el monto está bloqueado (crédito con abonos o turno de caja cerrado)
      if (
        editingCompra.fuente_pago === "CREDITO_PENDIENTE" &&
        (editingCompra.estatus_pago === "PAGADO" ||
          Number(editingCompra.monto_pagado || 0) > 0.009 ||
          Number(editingCompra.monto_saldo_pendiente || 0) < Number(editingCompra.monto_costo || 0) - 0.009)
      ) {
        setIsAmountLocked(true);
        setAmountLockReason("Compra a crédito con abonos aplicados: solo puedes editar folio, PDF, garantía o refacciones.");
      } else if (editingCompra.caja_movimiento_id) {
        void (async () => {
          const { data: mov } = await supabase
            .from("caja_movimientos")
            .select("turno_id")
            .eq("id", editingCompra.caja_movimiento_id)
            .maybeSingle();
          if (mov?.turno_id) {
            const { data: turno } = await supabase
              .from("caja_turnos")
              .select("estatus")
              .eq("id", mov.turno_id)
              .maybeSingle();
            if (turno?.estatus && String(turno.estatus).toUpperCase() !== "ABIERTO") {
              setIsAmountLocked(true);
              setAmountLockReason("Pago registrado en un turno de caja cerrado (Corte Z): solo puedes editar folio, PDF, garantía o refacciones.");
            }
          }
        })();
      }
      return;
    }

    setFolioTicket("");
    setFechaCompra(getLocalDateString());
    setNotasGarantia("");
    setIsDescripcionCustom(false);
    setInitialLinkedRefIds([]);

    if (proveedoresIniciales && proveedoresIniciales.length > 0) {
      const targetId = defaultProveedorId || proveedoresIniciales[0].id;
      setProveedorId(targetId);
      applyProveedorDefaults(proveedoresIniciales.find((p) => p.id === targetId));
    }

    let initialRefIds: string[] = [];
    if (preselectedRefaccionId) {
      initialRefIds = [preselectedRefaccionId];
    } else if (refaccionesDisponibles.length > 0) {
      const sinTicket = refaccionesDisponibles
        .filter((r) => !r.compra_proveedor_id)
        .map((r) => r.id);
      initialRefIds = sinTicket.length > 0 ? sinTicket : refaccionesDisponibles.map((r) => r.id);
    }
    setSelectedRefaccionIds(initialRefIds);
    setSelectedServicioIds([]);

    const autoConcepto = generarConcepto(initialRefIds, []);
    setDescripcion(autoConcepto || defaultDescripcion || "");

    if (defaultMonto > 0) {
      setMontoCosto(String(defaultMonto));
    } else {
      const autoSuma = refaccionesDisponibles
        .filter((r) => initialRefIds.includes(r.id))
        .reduce((acc, r) => acc + Number(r.costo_unitario || 0) * Number(r.cantidad || 1), 0);
      setMontoCosto(autoSuma > 0 ? String(autoSuma.toFixed(2)) : "");
    }
  }, [
    isOpen,
    empresaId,
    ordenServicioId,
    defaultDescripcion,
    defaultMonto,
    defaultProveedorId,
    preselectedRefaccionId,
    editingCompra?.id,
  ]);

  const cargarProveedores = async () => {
    setLoadingProveedores(true);
    const { data } = await ProveedorService.obtenerProveedores(empresaId);
    setProveedores(data);
    if (data.length > 0 && !editingCompra?.id) {
      const targetId = defaultProveedorId || proveedorId || data[0].id;
      setProveedorId(targetId);
      applyProveedorDefaults(data.find((p) => p.id === targetId) || data[0]);
    }
    setLoadingProveedores(false);
  };

  const handleProveedorChange = (id: string) => {
    setProveedorId(id);
    applyProveedorDefaults(proveedores.find((p) => p.id === id));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    if (file.type.startsWith("image/")) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
  };

  const toggleRefaccion = (id: string) => {
    const next = selectedRefaccionIds.includes(id)
      ? selectedRefaccionIds.filter((item) => item !== id)
      : [...selectedRefaccionIds, id];
    setSelectedRefaccionIds(next);

    if (!isDescripcionCustom) {
      setDescripcion(generarConcepto(next, selectedServicioIds) || defaultDescripcion || "");
    }
  };

  const toggleServicio = (id: string) => {
    const next = selectedServicioIds.includes(id)
      ? selectedServicioIds.filter((item) => item !== id)
      : [...selectedServicioIds, id];
    setSelectedServicioIds(next);

    if (!isDescripcionCustom) {
      setDescripcion(generarConcepto(selectedRefaccionIds, next) || defaultDescripcion || "");
    }
  };

  const totalDisponibles = refaccionesDisponibles.length + serviciosDisponibles.length;
  const totalSeleccionados = selectedRefaccionIds.length + selectedServicioIds.length;

  const toggleSelectAll = () => {
    if (totalSeleccionados === totalDisponibles) {
      setSelectedRefaccionIds([]);
      setSelectedServicioIds([]);
      if (!isDescripcionCustom) {
        setDescripcion(defaultDescripcion || "");
      }
    } else {
      const allRefIds = refaccionesDisponibles.map((r) => r.id);
      const allServIds = serviciosDisponibles.map((s) => s.id);
      setSelectedRefaccionIds(allRefIds);
      setSelectedServicioIds(allServIds);
      if (!isDescripcionCustom) {
        setDescripcion(generarConcepto(allRefIds, allServIds) || defaultDescripcion || "");
      }
    }
  };

  const autoSumarCostosSeleccionados = () => {
    const total = refaccionesDisponibles
      .filter((r) => selectedRefaccionIds.includes(r.id))
      .reduce((acc, r) => acc + Number(r.costo_unitario || 0) * Number(r.cantidad || 1), 0);
    if (total > 0) {
      setMontoCosto(String(total.toFixed(2)));
    }
  };

  const proveedorOptions: SelectOption<string>[] = useMemo(() => {
    return proveedores.map((p) => {
      const cat = getCategoriaConfig(p.categoria);
      return {
        value: p.id,
        label: `${p.nombre_comercial} ${p.dias_credito > 0 ? `(${p.dias_credito}d)` : "(Contado)"}`,
        description: cat.shortLabel,
      };
    });
  }, [proveedores]);

  const handleSubmitNuevoTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proveedorId) {
      setErrorMsg("Selecciona un proveedor válido.");
      return;
    }
    if (!folioTicket.trim()) {
      setErrorMsg("El folio o número de ticket/nota es obligatorio para la trazabilidad de garantías.");
      return;
    }
    const numericMonto = parseFloat(montoCosto) || 0;
    if (numericMonto <= 0) {
      setErrorMsg("Ingresa un monto de costo válido mayor a cero.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      let evidenciaUrl: string | null = null;
      let storagePath: string | null = null;
      let evidenciaTipo: "IMAGE" | "PDF" | "OTHER" | null = null;

      if (selectedFile) {
        const uploadRes = await ProveedorService.subirEvidenciaCompra(
          selectedFile,
          empresaId,
          proveedorId
        );
        if (uploadRes.error) throw new Error(uploadRes.error);
        evidenciaUrl = uploadRes.publicUrl;
        storagePath = uploadRes.storagePath;
        evidenciaTipo = selectedFile.type.includes("pdf") ? "PDF" : "IMAGE";
      }

      const fechaCompraVal = fechaCompra || getLocalDateString();
      const fechaVencGarantia = addMonthsLocal(fechaCompraVal, mesesGarantia);

      if (isEditMode && editingCompra?.id) {
        const montoChanged =
          Math.abs(numericMonto - Number(editingCompra.monto_costo || 0)) > 0.009;
        const folioChanged =
          folioTicket.trim() !== String(editingCompra.folio_ticket_nota || "").trim();
        if ((montoChanged || folioChanged) && !motivoEdicion.trim()) {
          setErrorMsg("Indica el motivo del cambio de monto o folio para dejar registro en bitácora.");
          setIsSubmitting(false);
          return;
        }

        const unlinkedIds = initialLinkedRefIds.filter((id) => !selectedRefaccionIds.includes(id));

        const editRes = await ProveedorService.editarCompraProveedor({
          compraId: editingCompra.id,
          folioTicketNota: folioTicket.trim(),
          descripcion: descripcion.trim() || editingCompra.descripcion || `Ticket #${folioTicket.trim()}`,
          montoCosto: isAmountLocked ? Number(editingCompra.monto_costo || 0) : numericMonto,
          mesesGarantia,
          fechaVencimientoGarantia: fechaVencGarantia,
          evidenciaUrl: evidenciaUrl ?? undefined,
          evidenciaStoragePath: storagePath ?? undefined,
          evidenciaTipo: evidenciaTipo ?? undefined,
          motivo: motivoEdicion.trim() || null,
          refaccionIdsVinculadas: selectedRefaccionIds,
          refaccionIdsDesvinculadas: unlinkedIds,
        });

        if (!editRes.success || !editRes.data) {
          throw new Error(editRes.error || "No se pudo actualizar el comprobante.");
        }

        toast.success(`Ticket #${folioTicket.trim()} actualizado correctamente`);
        onCompraRegistrada?.(editRes.data, selectedRefaccionIds, selectedServicioIds, unlinkedIds);
        onClose();
        return;
      }

      const prov = proveedores.find((p) => p.id === proveedorId);
      const diasCredito = prov?.dias_credito || 0;
      const fechaLimitePago = addDaysLocal(fechaCompraVal, diasCredito);

      const totalItemsCount = selectedRefaccionIds.length + selectedServicioIds.length;
      const defaultDesc = `Ticket #${folioTicket.trim()} (${totalItemsCount} conceptos)`;

      const compraData: CompraProveedorInsert = {
        empresa_id: empresaId,
        sucursal_id: sucursalId || null,
        proveedor_id: proveedorId,
        caja_turno_id: cajaTurnoId || null,
        orden_servicio_id: ordenServicioId || null,
        cotizacion_id: cotizacionId || null,
        folio_ticket_nota: folioTicket.trim(),
        descripcion: descripcion.trim() || defaultDesc,
        monto_costo: Number(numericMonto.toFixed(2)),
        fuente_pago: fuentePago,
        estatus_pago: fuentePago === "CREDITO_PENDIENTE" ? "PENDIENTE" : "PAGADO",
        monto_pagado: fuentePago === "CREDITO_PENDIENTE" ? 0.0 : Number(numericMonto.toFixed(2)),
        monto_saldo_pendiente: fuentePago === "CREDITO_PENDIENTE" ? Number(numericMonto.toFixed(2)) : 0.0,
        fecha_compra: fechaCompraVal,
        fecha_limite_pago: fechaLimitePago,
        evidencia_url: evidenciaUrl,
        evidencia_storage_path: storagePath,
        evidencia_tipo: evidenciaTipo,
        meses_garantia: mesesGarantia,
        fecha_vencimiento_garantia: fechaVencGarantia,
        estatus_garantia: "VIGENTE",
        notas_garantia: notasGarantia.trim() || null,
      };

      const res = await ProveedorService.registrarCompraProveedor(compraData);
      if (res.error || !res.data) throw new Error(res.error || "Error al crear compra");

      if (selectedRefaccionIds.length > 0) {
        await ProveedorService.vincularRefaccionesATicket(res.data, selectedRefaccionIds);
      }

      toast.success(`Ticket #${folioTicket.trim()} registrado correctamente`);
      onCompraRegistrada?.(res.data, selectedRefaccionIds, selectedServicioIds, []);
      onClose();
    } catch (err: any) {
      console.error("Error al registrar evidencia:", err);
      setErrorMsg(err.message || "No se pudo guardar el comprobante.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || !mounted || typeof document === "undefined") return null;

  return createPortal(
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-[105] flex items-center justify-center p-3 sm:p-4 bg-zinc-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-modal-title"
    >
      <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-zinc-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 bg-zinc-50 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-200">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h3 id="evidence-modal-title" className="font-bold text-zinc-900 text-sm sm:text-base">
                {isEditMode
                  ? `Editar Comprobante #${editingCompra?.folio_ticket_nota || ""}`
                  : "Comprobante de Compra y Garantía"}
              </h3>
              <p className="text-xs text-zinc-600">
                {isEditMode
                  ? "Actualiza folio, evidencia, refacciones amparadas o monto (queda rastro en bitácora)"
                  : "1 Ticket ampara múltiples refacciones con su póliza de garantía"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-xl hover:bg-zinc-200/70 transition-colors cursor-pointer"
            title="Cerrar (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmitNuevoTicket} className="p-5 sm:p-6 overflow-y-auto space-y-4">
            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            {(refaccionesDisponibles.length > 0 || serviciosDisponibles.length > 0) && (
              <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-blue-600" />
                    <span className="text-xs font-bold text-zinc-900">
                      Conceptos amparados ({totalSeleccionados}/{totalDisponibles})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
                  >
                    {totalSeleccionados === totalDisponibles ? "Deseleccionar todos" : "Marcar todos"}
                  </button>
                </div>

                <div className="max-h-48 overflow-y-auto space-y-1.5 divide-y divide-zinc-200/70 pr-1">
                  {refaccionesDisponibles.map((r) => {
                    const isSelected = selectedRefaccionIds.includes(r.id);
                    const subtotal = Number(r.costo_unitario || 0) * Number(r.cantidad || 1);
                    return (
                      <div
                        key={r.id}
                        onClick={() => toggleRefaccion(r.id)}
                        className={`pt-1.5 first:pt-0 flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors ${
                          isSelected ? "bg-blue-50 border border-blue-200" : "hover:bg-zinc-100"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-zinc-400 shrink-0" />
                          )}
                          <div className="truncate">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-zinc-900 truncate">
                                {r.nombre}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                Refacción
                              </span>
                            </div>
                            <span className="text-[11px] text-zinc-600 font-mono">
                              Cant: {r.cantidad || 1} {r.numero_parte ? `• P/N: ${r.numero_parte}` : ""}
                              {r.folio_ticket_nota ? ` • Ticket previo #${r.folio_ticket_nota}` : ""}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0 ml-2">
                          <span className="text-xs font-bold font-mono text-zinc-900">
                            ${subtotal.toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {serviciosDisponibles.map((s) => {
                    const isSelected = selectedServicioIds.includes(s.id);
                    return (
                      <div
                        key={s.id}
                        onClick={() => toggleServicio(s.id)}
                        className={`pt-1.5 first:pt-0 flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors ${
                          isSelected ? "bg-blue-50 border border-blue-200" : "hover:bg-zinc-100"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-zinc-400 shrink-0" />
                          )}
                          <div className="truncate">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-zinc-900 truncate">
                                {s.nombre}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-cyan-50 text-cyan-800 border border-cyan-200">
                                Servicio / Maquila
                              </span>
                            </div>
                            <span className="text-[11px] text-zinc-600 font-mono">
                              Cant: {s.cantidad || 1}
                            </span>
                          </div>
                        </div>

                        {s.precio ? (
                          <div className="text-right shrink-0 ml-2">
                            <span className="text-xs font-bold font-mono text-zinc-600">
                              (P. Venta: ${Number(s.precio).toLocaleString("es-MX", { minimumFractionDigits: 2 })})
                            </span>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                {selectedRefaccionIds.length > 0 && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={autoSumarCostosSeleccionados}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg cursor-pointer transition-colors"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-emerald-600" />
                      Auto-sumar costos al ticket ($)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Proveedor, Folio y Fecha de Compra */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-zinc-800 mb-1.5">
                  Proveedor *
                </label>
                <CustomSelect
                  value={proveedorId}
                  onChange={handleProveedorChange}
                  options={proveedorOptions}
                  disabled={loadingProveedores || isEditMode}
                  searchable
                  searchPlaceholder="Buscar proveedor..."
                  placeholder={loadingProveedores ? "Cargando catálogo..." : "Selecciona proveedor..."}
                  variant="touch"
                  className="w-full"
                  triggerClassName="w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-800 mb-1.5">
                  Folio Ticket / Nota / Factura *
                </label>
                <div className="relative">
                  <Hash className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    placeholder="ej. T-84920"
                    value={folioTicket}
                    onChange={(e) => setFolioTicket(e.target.value)}
                    className="w-full h-12 pl-9 pr-3 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:border-blue-600 font-bold text-zinc-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-800 mb-1.5">
                  Fecha de Compra *
                </label>
                <DatePicker
                  value={fechaCompra}
                  onChange={(val) => setFechaCompra(val || getLocalDateString())}
                  clearable={false}
                  disabled={isEditMode}
                  variant="touch"
                  className="w-full"
                  ariaLabel="Fecha de Compra"
                />
              </div>
            </div>

            {/* Descripción y Monto */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-zinc-800">
                    Descripción o Concepto del Ticket *
                  </label>
                  {(selectedRefaccionIds.length > 0 || selectedServicioIds.length > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        const nuevo = generarConcepto(selectedRefaccionIds, selectedServicioIds);
                        if (nuevo) {
                          setDescripcion(nuevo);
                          setIsDescripcionCustom(false);
                        }
                      }}
                      className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <Wand2 className="w-3 h-3" />
                      Llenar con seleccionados
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="ej. Balatas, Discos y Líquido de Frenos"
                  value={descripcion}
                  onChange={(e) => {
                    setDescripcion(e.target.value);
                    setIsDescripcionCustom(true);
                  }}
                  className="w-full h-12 px-3.5 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:border-blue-600 font-medium text-zinc-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-800 mb-1.5 flex items-center gap-1">
                  <span>Monto Total ($) *</span>
                  {isAmountLocked && <Lock className="w-3.5 h-3.5 text-amber-600" />}
                </label>
                <div className="relative">
                  <DollarSign className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    disabled={isAmountLocked}
                    placeholder="0.00"
                    value={montoCosto}
                    onChange={(e) => setMontoCosto(e.target.value)}
                    className="w-full h-12 pl-9 pr-3 text-base bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:border-blue-600 font-mono font-black text-zinc-900 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>
            </div>

            {isAmountLocked && amountLockReason && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-[11px] flex items-start gap-2 font-medium">
                <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600 mt-0.5" />
                <span>{amountLockReason}</span>
              </div>
            )}

            {/* Fuente de Pago y Garantía */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-zinc-800 mb-1.5">
                  Fuente de Pago del Costo *
                </label>
                <CustomSelect
                  value={fuentePago}
                  onChange={setFuentePago}
                  disabled={isEditMode}
                  options={FUENTE_PAGO_OPTIONS}
                  variant="touch"
                  className="w-full"
                  triggerClassName="w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-800 mb-1.5">
                  Garantía Otorgada por Proveedor
                </label>
                <CustomSelect
                  value={mesesGarantia}
                  onChange={(v) => setMesesGarantia(Number(v) || 1)}
                  options={GARANTIA_OPTIONS}
                  variant="touch"
                  className="w-full"
                  triggerClassName="w-full"
                />
              </div>
            </div>

            {/* Evidencia */}
            <div>
              <label className="text-xs font-bold text-zinc-800 mb-1.5 flex items-center justify-between">
                <span>Foto del Ticket / Nota / Factura (Opcional)</span>
                <span className="text-[11px] font-normal text-zinc-600">
                  Amparará todas las piezas marcadas
                </span>
              </label>

              <div className="border-2 border-dashed border-zinc-300 hover:border-blue-500 rounded-xl p-4 text-center bg-zinc-50 hover:bg-zinc-100/70 transition-colors relative">
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  capture="environment"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />

                {previewUrl ? (
                  <div className="flex flex-col items-center gap-2">
                    <img
                      src={previewUrl}
                      alt="Evidencia"
                      className="max-h-36 rounded-lg shadow-xs border border-zinc-200 object-contain"
                    />
                    <span className="text-xs text-blue-700 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Foto lista: {selectedFile?.name}
                    </span>
                  </div>
                ) : selectedFile ? (
                  <div className="flex flex-col items-center gap-2">
                    <FileText className="w-10 h-10 text-blue-600" />
                    <span className="text-xs text-zinc-900 font-semibold">{selectedFile.name}</span>
                    <span className="text-[11px] text-zinc-600">Clic para cambiar archivo</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 text-zinc-600">
                    <div className="w-10 h-10 rounded-full bg-zinc-200/80 flex items-center justify-center text-zinc-700">
                      <Camera className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-zinc-800">
                        Toma una foto o selecciona archivo del ticket
                      </span>
                      <p className="text-[11px] text-zinc-600 mt-0.5">
                        JPG, PNG, WebP o PDF hasta 10MB
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {isEditMode && (
              <div>
                <label className="block text-xs font-bold text-zinc-800 mb-1.5">
                  Motivo de la edición (obligatorio si cambia monto o folio)
                </label>
                <input
                  type="text"
                  value={motivoEdicion}
                  onChange={(e) => setMotivoEdicion(e.target.value)}
                  placeholder="Ej. Error de captura en monto, cambio de folio de factura por proveedor..."
                  className="w-full h-11 px-3.5 text-xs bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:border-blue-600 text-zinc-900"
                />
              </div>
            )}

            {/* Botones */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-200">
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={isSubmitting}
                onClick={onClose}
                className="h-12 px-5"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="default"
                size="touch"
                loading={isSubmitting}
                leftIcon={!isSubmitting ? <CheckCircle2 className="w-4 h-4" /> : undefined}
              >
                {isEditMode
                  ? "Guardar Cambios del Ticket"
                  : selectedRefaccionIds.length > 0
                  ? `Guardar Ticket y Vincular (${selectedRefaccionIds.length})`
                  : "Guardar Compra / Ticket"}
              </Button>
            </div>
          </form>
      </div>
    </div>,
    document.body
  );
}
