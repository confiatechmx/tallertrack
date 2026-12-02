"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Trash2,
  ShieldAlert,
  AlertTriangle,
  Loader2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import type {
  DeleteCheckResult,
  DeleteExecutionResult,
  DeleteBlockerItem,
} from "@/types/deletion";

export interface DeleteEntityModalProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: "cliente" | "proveedor";
  entityName: string;
  entitySubtitle?: string | null;
  entityKey: string;
  onCheck: () => Promise<DeleteCheckResult>;
  onConfirmDelete: () => Promise<DeleteExecutionResult>;
  onDeleted: () => void;
}

const CHECK_TIMEOUT_MS = 12000;

export function DeleteEntityModal({
  isOpen,
  onClose,
  entityType,
  entityName,
  entitySubtitle,
  entityKey,
  onCheck,
  onConfirmDelete,
  onDeleted,
}: DeleteEntityModalProps) {
  const [phase, setPhase] = useState<"checking" | "error" | "blocked" | "confirm">(
    "checking"
  );
  const [checkResult, setCheckResult] = useState<DeleteCheckResult | null>(null);
  const [blockers, setBlockers] = useState<DeleteBlockerItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const onCheckRef = useRef(onCheck);
  onCheckRef.current = onCheck;

  const runCheck = useCallback(async () => {
    setPhase("checking");
    setErrorMsg(null);
    setDeleteError(null);
    setCheckResult(null);
    setBlockers([]);

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(
            new Error(
              "La verificación tardó demasiado. Verifica tu conexión e intenta de nuevo."
            )
          );
        }, CHECK_TIMEOUT_MS);
      });

      const res = await Promise.race([onCheckRef.current(), timeoutPromise]);
      if (timeoutId) clearTimeout(timeoutId);

      setCheckResult(res);
      if (res.error) {
        setErrorMsg(res.error);
        setPhase("error");
      } else if (!res.canDelete) {
        setBlockers(res.blockers || []);
        setPhase("blocked");
      } else {
        setPhase("confirm");
      }
    } catch (err: any) {
      if (timeoutId) clearTimeout(timeoutId);
      setErrorMsg(
        err?.message ||
          `No se pudo verificar el historial del ${entityType}. Intenta nuevamente.`
      );
      setPhase("error");
    }
  }, [entityType]);

  useEffect(() => {
    if (!isOpen) return;
    runCheck();
  }, [isOpen, entityKey, runCheck]);

  const handleSafeClose = () => {
    if (deleting) return;
    onClose();
  };

  const handleConfirm = async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      const res = await onConfirmDelete();
      if (res.success) {
        setDeleting(false);
        onDeleted();
        return;
      }

      if (res.blockers && res.blockers.length > 0) {
        setBlockers(res.blockers);
        setPhase("blocked");
      } else {
        setDeleteError(
          res.error || `No se pudo eliminar este ${entityType}. Intenta de nuevo.`
        );
      }
    } catch (err: any) {
      setDeleteError(
        err?.message || `No se pudo eliminar este ${entityType}. Intenta de nuevo.`
      );
    } finally {
      setDeleting(false);
    }
  };

  const entityArticleLabel =
    entityType === "cliente" ? "este cliente" : "este proveedor";
  const modalTitle =
    phase === "blocked"
      ? `No se puede eliminar ${entityArticleLabel}`
      : phase === "confirm"
      ? `¿Eliminar ${entityType} definitivamente?`
      : phase === "error"
      ? `No se pudo verificar ${entityArticleLabel}`
      : `Verificando ${entityType}...`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleSafeClose}
      title={modalTitle}
      size="md"
      zIndex="z-[60]"
    >
      <div className="p-5 sm:p-6 space-y-5 bg-white text-zinc-900">
        {/* Identidad de la entidad */}
        <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
          <p className="text-xs font-bold uppercase tracking-wider text-zinc-600">
            {entityType === "cliente" ? "Cliente seleccionado" : "Proveedor seleccionado"}
          </p>
          <p className="text-base font-bold text-zinc-900 mt-0.5 break-words">
            {entityName}
          </p>
          {entitySubtitle && (
            <p className="text-xs font-medium text-zinc-700 mt-0.5 break-words">
              {entitySubtitle}
            </p>
          )}
        </div>

        {/* Estado 1: Verificando */}
        {phase === "checking" && (
          <div className="space-y-5">
            <div className="py-6 flex flex-col items-center justify-center text-center gap-3">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
              <p className="text-sm font-semibold text-zinc-900">
                Verificando registros asociados...
              </p>
              <p className="text-xs text-zinc-600 max-w-sm">
                Revisando órdenes, historial y movimientos vinculados antes de permitir la eliminación.
              </p>
            </div>

            <div className="flex justify-end pt-2 border-t border-zinc-100">
              <Button
                variant="outline"
                size="touch"
                className="w-full sm:w-auto h-12"
                onClick={handleSafeClose}
              >
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {/* Estado 2: Error al verificar */}
        {phase === "error" && (
          <div className="space-y-5">
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-rose-900">
                  Error de verificación
                </p>
                <p className="text-xs text-rose-800 leading-relaxed">
                  {errorMsg}
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-zinc-100">
              <Button
                variant="outline"
                size="touch"
                className="w-full sm:w-auto h-12"
                onClick={handleSafeClose}
              >
                Cerrar
              </Button>
              <Button
                variant="default"
                size="touch"
                className="w-full sm:w-auto h-12"
                onClick={runCheck}
                leftIcon={<RefreshCw className="w-4 h-4" />}
              >
                Reintentar
              </Button>
            </div>
          </div>
        )}

        {/* Estado 3: Bloqueado por dependencias */}
        {phase === "blocked" && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-zinc-900">
                  Eliminación bloqueada para proteger tu historial
                </p>
                <p className="text-xs text-zinc-700 leading-relaxed">
                  No es posible eliminar {entityArticleLabel} porque tiene registros asociados en el sistema:
                </p>
              </div>
            </div>

            <ul className="space-y-2">
              {blockers.map((b) => (
                <li
                  key={b.key}
                  className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex items-start gap-2.5"
                >
                  <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0 mt-1.5" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-zinc-900">{b.label}</p>
                    <p className="text-xs text-zinc-700 mt-0.5">{b.detail}</p>
                  </div>
                </li>
              ))}
            </ul>

            <p className="text-xs text-zinc-600 leading-relaxed bg-zinc-50 p-3 rounded-xl border border-zinc-200">
              Para conservar la integridad contable, de garantías y de órdenes de servicio, solo se pueden eliminar registros sin historial vinculado.
            </p>

            <div className="flex justify-end pt-2 border-t border-zinc-100">
              <Button
                variant="default"
                size="touch"
                className="w-full sm:w-auto h-12 bg-zinc-900 hover:bg-zinc-800 border-zinc-900"
                onClick={handleSafeClose}
              >
                Entendido
              </Button>
            </div>
          </div>
        )}

        {/* Estado 4: Confirmación para eliminar */}
        {phase === "confirm" && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3">
              <Trash2 className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-rose-950">
                  Confirmar eliminación permanente
                </p>
                <p className="text-xs text-rose-900 leading-relaxed">
                  No se encontraron órdenes ni movimientos vinculados. Esta acción eliminará el registro permanentemente y no se puede deshacer.
                </p>
              </div>
            </div>

            {checkResult?.warnings && checkResult.warnings.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  {checkResult.warnings.map((warn, idx) => (
                    <p
                      key={idx}
                      className="text-xs font-semibold text-amber-950 leading-relaxed"
                    >
                      {warn}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {deleteError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <p className="text-xs font-semibold text-rose-900">{deleteError}</p>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-zinc-100">
              <Button
                variant="outline"
                size="touch"
                className="w-full sm:w-auto h-12"
                onClick={handleSafeClose}
                disabled={deleting}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                size="touch"
                className="w-full sm:w-auto h-12"
                loading={deleting}
                onClick={handleConfirm}
                leftIcon={<Trash2 className="w-4 h-4" />}
              >
                Sí, eliminar
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
