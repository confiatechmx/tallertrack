"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  AlertCircle,
  Building2,
  ChevronDown,
  ChevronUp,
  Landmark,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { CustomSelect, SelectOption } from "@/components/ui/Select";
import {
  ProveedorService,
  Proveedor,
  ProveedorInsert,
} from "@/services/proveedorService";
import { CATEGORIAS_PROVEEDOR, getCategoriaConfig } from "@/lib/proveedoresUtils";
import { useModalDismiss } from "@/hooks/useModalDismiss";

interface ProveedorFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  empresaId: string;
  sucursalId?: string | null;
  proveedorEditar?: Proveedor | null;
  defaultCategoria?: string;
  onSaved?: (proveedor: Proveedor) => void;
}

const CATEGORIA_OPTIONS: SelectOption<string>[] = CATEGORIAS_PROVEEDOR.map((c) => ({
  value: c.id,
  label: c.label,
}));

const GARANTIA_OPTIONS: SelectOption<number>[] = [
  { value: 1, label: "1 Mes (30 días)" },
  { value: 3, label: "3 Meses (90 días - Refacciones)" },
  { value: 6, label: "6 Meses" },
  { value: 12, label: "12 Meses (1 año - Llantas)" },
  { value: 24, label: "24 Meses (2 años)" },
];

export function ProveedorFormModal({
  isOpen,
  onClose,
  empresaId,
  sucursalId,
  proveedorEditar,
  defaultCategoria = "SUSPENSION",
  onSaved,
}: ProveedorFormModalProps) {
  const isEditing = Boolean(proveedorEditar?.id);

  const [formData, setFormData] = useState<ProveedorInsert>({
    empresa_id: empresaId,
    sucursal_id: sucursalId || null,
    nombre_comercial: "",
    categoria: defaultCategoria,
    razon_social: "",
    rfc: "",
    contacto_nombre: "",
    telefono: "",
    whatsapp: "",
    email: "",
    dias_credito: 0,
    limite_credito: 0,
    meses_garantia_default: getCategoriaConfig(defaultCategoria).defaultMesesGarantia,
    condiciones_garantia: "",
    banco: "",
    clabe: "",
    numero_cuenta: "",
    beneficiario: "",
    activo: true,
  });

  const [mostrarOpcionales, setMostrarOpcionales] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (proveedorEditar) {
      const tieneOpcionales = Boolean(
        proveedorEditar.razon_social ||
          proveedorEditar.rfc ||
          proveedorEditar.email ||
          proveedorEditar.condiciones_garantia ||
          proveedorEditar.banco ||
          proveedorEditar.clabe ||
          proveedorEditar.numero_cuenta ||
          proveedorEditar.beneficiario
      );
      setMostrarOpcionales(tieneOpcionales);
      setFormData({
        empresa_id: proveedorEditar.empresa_id,
        sucursal_id: proveedorEditar.sucursal_id,
        nombre_comercial: proveedorEditar.nombre_comercial,
        categoria: proveedorEditar.categoria || "SUSPENSION",
        razon_social: proveedorEditar.razon_social || "",
        rfc: proveedorEditar.rfc || "",
        contacto_nombre: proveedorEditar.contacto_nombre || "",
        telefono: proveedorEditar.telefono || "",
        whatsapp: proveedorEditar.whatsapp || "",
        email: proveedorEditar.email || "",
        dias_credito: proveedorEditar.dias_credito || 0,
        limite_credito: proveedorEditar.limite_credito || 0,
        meses_garantia_default: proveedorEditar.meses_garantia_default || 3,
        condiciones_garantia: proveedorEditar.condiciones_garantia || "",
        banco: proveedorEditar.banco || "",
        clabe: proveedorEditar.clabe || "",
        numero_cuenta: proveedorEditar.numero_cuenta || "",
        beneficiario: proveedorEditar.beneficiario || "",
        activo: proveedorEditar.activo,
      });
    } else {
      const cat = defaultCategoria && defaultCategoria !== "TODAS" ? defaultCategoria : "SUSPENSION";
      setMostrarOpcionales(false);
      setFormData({
        empresa_id: empresaId,
        sucursal_id: sucursalId || null,
        nombre_comercial: "",
        categoria: cat,
        razon_social: "",
        rfc: "",
        contacto_nombre: "",
        telefono: "",
        whatsapp: "",
        email: "",
        dias_credito: 0,
        limite_credito: 0,
        meses_garantia_default: getCategoriaConfig(cat).defaultMesesGarantia,
        condiciones_garantia: "",
        banco: "",
        clabe: "",
        numero_cuenta: "",
        beneficiario: "",
        activo: true,
      });
    }
  }, [isOpen, proveedorEditar, empresaId, sucursalId, defaultCategoria]);

  const { handleBackdropClick } = useModalDismiss({
    isOpen,
    onClose,
    disabled: saving,
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nombre = formData.nombre_comercial.trim();
    if (!nombre) {
      setErrorMsg("El nombre comercial es obligatorio.");
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      const cleanPayload = {
        ...formData,
        nombre_comercial: nombre,
        razon_social: formData.razon_social?.trim() || null,
        rfc: formData.rfc?.trim().toUpperCase() || null,
        contacto_nombre: formData.contacto_nombre?.trim() || null,
        telefono: formData.telefono?.trim() || null,
        whatsapp: (formData.whatsapp || formData.telefono)?.trim() || null,
        email: formData.email?.trim() || null,
        condiciones_garantia: formData.condiciones_garantia?.trim() || null,
        banco: formData.banco?.trim() || null,
        clabe: formData.clabe?.replace(/\s+/g, "") || null,
        numero_cuenta: formData.numero_cuenta?.trim() || null,
        beneficiario: formData.beneficiario?.trim() || null,
      };

      if (isEditing && proveedorEditar) {
        const res = await ProveedorService.actualizarProveedor(proveedorEditar.id, cleanPayload);
        if (res.error || !res.data) throw new Error(res.error || "Error al actualizar proveedor");
        toast.success(`Proveedor "${res.data.nombre_comercial}" actualizado`);
        onSaved?.(res.data);
      } else {
        const res = await ProveedorService.crearProveedor({
          ...cleanPayload,
          empresa_id: empresaId,
        });
        if (res.error || !res.data) throw new Error(res.error || "Error al crear proveedor");
        toast.success(`Proveedor "${res.data.nombre_comercial}" registrado`);
        onSaved?.(res.data);
      }
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Error al guardar el proveedor.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-zinc-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proveedor-modal-title"
    >
      <div className="bg-white w-full max-w-xl max-h-[92vh] rounded-2xl shadow-2xl border border-zinc-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 bg-zinc-50 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-200">
              <Building2 className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 id="proveedor-modal-title" className="font-bold text-zinc-900 text-sm sm:text-base">
                {isEditing ? `Editar: ${proveedorEditar?.nombre_comercial}` : "Nuevo Proveedor / Mayorista"}
              </h3>
              <p className="text-xs text-zinc-600">
                Solo el nombre comercial es obligatorio; datos fiscales y bancarios son opcionales.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-2 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 rounded-xl transition-colors cursor-pointer"
            title="Cerrar (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="font-bold text-zinc-800 block mb-1.5 text-xs">
                Nombre Comercial *
              </label>
              <input
                type="text"
                required
                placeholder="ej. Ayon, Tersa, AutoZone, Obal Zapata"
                value={formData.nombre_comercial}
                onChange={(e) => setFormData({ ...formData, nombre_comercial: e.target.value })}
                className="w-full h-11 px-3.5 bg-white border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-semibold text-zinc-900 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-bold text-zinc-800 block mb-1.5 text-xs">
                Giro / Categoría Comercial
              </label>
              <CustomSelect
                value={formData.categoria || "SUSPENSION"}
                onChange={(newCat) => {
                  const cfg = getCategoriaConfig(newCat);
                  setFormData({
                    ...formData,
                    categoria: newCat,
                    meses_garantia_default: isEditing
                      ? formData.meses_garantia_default
                      : cfg.defaultMesesGarantia,
                  });
                }}
                options={CATEGORIA_OPTIONS}
                variant="touch"
                className="w-full"
                triggerClassName="w-full"
              />
            </div>

            <div>
              <label className="font-bold text-zinc-800 block mb-1.5 text-xs">
                Días de Crédito (0 = Contado)
              </label>
              <input
                type="number"
                min={0}
                placeholder="0"
                value={formData.dias_credito === 0 ? "" : formData.dias_credito}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    dias_credito: e.target.value === "" ? 0 : parseInt(e.target.value, 10) || 0,
                  })
                }
                className="w-full h-11 px-3.5 bg-white border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-mono font-bold text-zinc-900"
              />
            </div>

            <div>
              <label className="font-bold text-zinc-800 block mb-1.5 text-xs">
                Límite de Crédito ($ MXN)
              </label>
              <input
                type="number"
                min={0}
                step="100"
                placeholder="0.00"
                value={formData.limite_credito === 0 ? "" : formData.limite_credito}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    limite_credito: e.target.value === "" ? 0 : parseFloat(e.target.value) || 0,
                  })
                }
                className="w-full h-11 px-3.5 bg-white border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-mono font-bold text-zinc-900"
              />
            </div>

            <div>
              <label className="font-bold text-zinc-800 block mb-1.5 text-xs">
                Garantía Estándar
              </label>
              <CustomSelect
                value={formData.meses_garantia_default || 3}
                onChange={(val) =>
                  setFormData({ ...formData, meses_garantia_default: Number(val) || 1 })
                }
                options={GARANTIA_OPTIONS}
                variant="touch"
                className="w-full"
                triggerClassName="w-full"
              />
            </div>

            <div>
              <label className="font-bold text-zinc-800 block mb-1.5 text-xs">
                Teléfono / WhatsApp
              </label>
              <input
                type="tel"
                placeholder="+52 667..."
                value={formData.telefono || ""}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    telefono: e.target.value,
                    whatsapp: e.target.value,
                  })
                }
                className="w-full h-11 px-3.5 bg-white border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-mono text-zinc-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-bold text-zinc-800 block mb-1.5 text-xs">
                Nombre de Asesor / Vendedor
              </label>
              <input
                type="text"
                placeholder="ej. Lic. Fernando Ortiz (Ventas Taller)"
                value={formData.contacto_nombre || ""}
                onChange={(e) => setFormData({ ...formData, contacto_nombre: e.target.value })}
                className="w-full h-11 px-3.5 bg-white border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 text-zinc-900"
              />
            </div>
          </div>

          {/* Acordeón inline: Datos Bancarios SPEI y Fiscales */}
          <div className="border border-zinc-200 rounded-xl overflow-hidden bg-zinc-50/70">
            <button
              type="button"
              onClick={() => setMostrarOpcionales((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-zinc-100/80 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-zinc-800">
                <Landmark className="w-4 h-4 text-blue-600" />
                Datos Bancarios (SPEI), Fiscales y Garantía (Opcional)
              </span>
              {mostrarOpcionales ? (
                <ChevronUp className="w-4 h-4 text-zinc-600" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-600" />
              )}
            </button>

            {mostrarOpcionales && (
              <div className="p-4 pt-2 border-t border-zinc-200 bg-white grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">Banco</label>
                  <input
                    type="text"
                    placeholder="ej. BBVA, BanBajío, Santander"
                    value={formData.banco || ""}
                    onChange={(e) => setFormData({ ...formData, banco: e.target.value })}
                    className="w-full h-10 px-3 bg-zinc-50 border border-zinc-300 rounded-xl text-zinc-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">
                    CLABE Interbancaria (18 dígitos)
                  </label>
                  <input
                    type="text"
                    maxLength={22}
                    placeholder="012345678901234567"
                    value={formData.clabe || ""}
                    onChange={(e) => setFormData({ ...formData, clabe: e.target.value })}
                    className="w-full h-10 px-3 bg-zinc-50 border border-zinc-300 rounded-xl font-mono text-zinc-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">No. de Cuenta / Tarjeta</label>
                  <input
                    type="text"
                    placeholder="Opcional"
                    value={formData.numero_cuenta || ""}
                    onChange={(e) => setFormData({ ...formData, numero_cuenta: e.target.value })}
                    className="w-full h-10 px-3 bg-zinc-50 border border-zinc-300 rounded-xl font-mono text-zinc-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">Beneficiario / Titular</label>
                  <input
                    type="text"
                    placeholder="Nombre del titular bancario"
                    value={formData.beneficiario || ""}
                    onChange={(e) => setFormData({ ...formData, beneficiario: e.target.value })}
                    className="w-full h-10 px-3 bg-zinc-50 border border-zinc-300 rounded-xl text-zinc-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">Razón Social</label>
                  <input
                    type="text"
                    placeholder="Para facturación"
                    value={formData.razon_social || ""}
                    onChange={(e) => setFormData({ ...formData, razon_social: e.target.value })}
                    className="w-full h-10 px-3 bg-zinc-50 border border-zinc-300 rounded-xl text-zinc-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">RFC</label>
                  <input
                    type="text"
                    maxLength={13}
                    placeholder="XAXX010101000"
                    value={formData.rfc || ""}
                    onChange={(e) => setFormData({ ...formData, rfc: e.target.value })}
                    className="w-full h-10 px-3 bg-zinc-50 border border-zinc-300 rounded-xl font-mono uppercase text-zinc-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-semibold text-zinc-700 block mb-1">Correo Electrónico</label>
                  <input
                    type="email"
                    placeholder="facturacion@proveedor.com"
                    value={formData.email || ""}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full h-10 px-3 bg-zinc-50 border border-zinc-300 rounded-xl text-zinc-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-semibold text-zinc-700 flex items-center gap-1 mb-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    Políticas / Condiciones de Garantía
                  </label>
                  <textarea
                    rows={2}
                    placeholder="ej. Requiere ticket original y empaque sin daño..."
                    value={formData.condiciones_garantia || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, condiciones_garantia: e.target.value })
                    }
                    className="w-full p-2.5 bg-zinc-50 border border-zinc-300 rounded-xl text-zinc-900"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-200">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={onClose}
              disabled={saving}
              className="h-12 px-5"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="default"
              size="touch"
              loading={saving}
              leftIcon={!saving ? <CheckCircle2 className="w-4 h-4" /> : undefined}
            >
              {isEditing ? "Guardar Cambios" : "Crear Proveedor"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
