"use client";

import React, { useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useTenant } from "@/context/TenantContext";
import {
  generateCsvTemplate,
  parseClientImportRows,
  parseTireImportRows,
  type ImportEntity,
  type ImportRowError,
  type ParsedClientImportRow,
  type ParsedTireImportRow,
} from "@/lib/bulkImporter";

interface BulkImportModalProps {
  isOpen: boolean;
  entity: ImportEntity;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

export function BulkImportModal({ isOpen, entity, onClose, onSuccess }: BulkImportModalProps) {
  const { empresa, sucursalActiva } = useTenant();
  const [fileName, setFileName] = useState("");
  const [validTires, setValidTires] = useState<ParsedTireImportRow[]>([]);
  const [validClients, setValidClients] = useState<ParsedClientImportRow[]>([]);
  const [errors, setErrors] = useState<ImportRowError[]>([]);
  const [importing, setImporting] = useState(false);

  if (!isOpen) return null;

  const isTires = entity === "llantas";
  const validCount = isTires ? validTires.length : validClients.length;

  const handleDownloadTemplate = () => {
    const csv = generateCsvTemplate(entity);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `plantilla_tallertrack_${entity}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "" });

      if (isTires) {
        const parsed = parseTireImportRows(rows);
        setValidTires(parsed.valid);
        setValidClients([]);
        setErrors(parsed.errors);
      } else {
        const parsed = parseClientImportRows(rows);
        setValidClients(parsed.valid);
        setValidTires([]);
        setErrors(parsed.errors);
      }
    } catch {
      toast.error("No se pudo leer el archivo. Usa formato .xlsx o .csv válido.");
      setValidTires([]);
      setValidClients([]);
      setErrors([]);
    }
  };

  const handleConfirmImport = async () => {
    if (!empresa?.id) {
      toast.error("No se identificó la empresa activa.");
      return;
    }
    if (validCount === 0) {
      toast.info("No hay filas válidas para importar.");
      return;
    }

    setImporting(true);
    try {
      const supabase = createClient();
      const BATCH_SIZE = 50;

      if (isTires) {
        const payload = validTires.map((t) => ({
          empresa_id: empresa.id,
          sucursal_id: sucursalActiva?.id || null,
          ...t,
        }));
        for (let i = 0; i < payload.length; i += BATCH_SIZE) {
          const { error } = await (supabase.from("inventario_llantas_base" as any) as any).insert(
            payload.slice(i, i + BATCH_SIZE)
          );
          if (error) throw error;
        }
      } else {
        const payload = validClients.map((c) => ({
          empresa_id: empresa.id,
          nombre: c.nombre,
          telefono: c.telefono,
          correo: c.correo,
          rfc: c.rfc || null,
        }));
        for (let i = 0; i < payload.length; i += BATCH_SIZE) {
          const { error } = await supabase.from("clientes").insert(payload.slice(i, i + BATCH_SIZE));
          if (error) throw error;
        }
      }

      toast.success(
        `¡Importación exitosa! ${validCount} ${isTires ? "llantas" : "clientes"} cargados.`
      );
      setValidTires([]);
      setValidClients([]);
      setErrors([]);
      setFileName("");
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al importar filas.";
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-[#1C3EFF]" />
            <h3 className="text-sm font-bold text-slate-900">
              Importar {isTires ? "Catálogo de Llantas" : "Cartera de Clientes"} (CSV / Excel)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
            <span className="text-slate-600">
              Descarga la plantilla oficial con las columnas recomendadas:
            </span>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-bold text-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#1C3EFF]" />
              Plantilla CSV
            </button>
          </div>

          <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-slate-200 hover:border-[#1C3EFF]/60 bg-slate-50/40 cursor-pointer transition-colors text-center">
            <Upload className="w-6 h-6 text-[#1C3EFF]" />
            <span className="text-xs font-bold text-slate-800">
              {fileName || "Haz clic para seleccionar tu archivo .xlsx o .csv"}
            </span>
            <span className="text-[11px] text-slate-500">
              Validaremos cada fila antes de guardarla en tu taller.
            </span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {(validCount > 0 || errors.length > 0) && (
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {validCount} filas válidas
                </span>
                {errors.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {errors.length} con observaciones
                  </span>
                )}
              </div>

              {errors.length > 0 && (
                <div className="max-h-28 overflow-y-auto rounded-xl bg-amber-50/60 border border-amber-200 p-3 space-y-1 text-[11px] text-amber-900">
                  {errors.slice(0, 8).map((err, i) => (
                    <p key={i}>
                      <strong>Fila {err.rowNumber}:</strong> {err.reason}
                    </p>
                  ))}
                  {errors.length > 8 && <p>…y {errors.length - 8} filas más con error.</p>}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={importing}
              className="flex-1 min-h-[48px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={importing || validCount === 0}
              onClick={handleConfirmImport}
              className="flex-1 min-h-[48px] rounded-xl bg-[#1C3EFF] hover:bg-[#1532D4] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {importing && <Loader2 className="w-4 h-4 animate-spin" />}
              Importar {validCount} registros
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
