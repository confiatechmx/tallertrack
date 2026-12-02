"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Camera,
  ImagePlus,
  Trash2,
  Shield,
  ShieldCheck,
  Loader2,
  RefreshCw,
  ZoomIn,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  X,
  Clock,
  AlertCircle,
  CheckCircle2,
  Plus,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import {
  INSPECCION_SLOTS_FIJOS,
  MAX_FOTOS_ADICIONALES,
  QUICK_DAMAGE_TAGS,
  InspeccionVisualService,
  type FotoInspeccionItem,
  type TipoFotoInspeccion,
  calcularDiasRestantesExpiracion,
  formatBytesKB,
  getTipoFotoLabel,
  sortInspectionPhotos,
} from "@/services/inspeccionVisualService";

export interface VisualInspectionPanelProps {
  ordenId: string;
  empresaId: string;
  sucursalId?: string | null;
  ordenEstado?: string | null;
  isExpressOrder?: boolean;
  isVisible?: boolean;
  onCountChange?: (activeCount: number) => void;
}

interface PendingCaptureTarget {
  tipoFoto: TipoFotoInspeccion;
  existingFoto?: FotoInspeccionItem | null;
}

interface FailedUploadRetry {
  key: string;
  tipoFoto: TipoFotoInspeccion;
  file: File;
  existingFoto?: FotoInspeccionItem | null;
  etiqueta?: string | null;
  errorMsg: string;
}

function VehicleAngleIcon({ tipo }: { tipo: Exclude<TipoFotoInspeccion, "adicional"> }) {
  const stroke = "currentColor";
  if (tipo === "frente") {
    return (
      <svg viewBox="0 0 48 32" className="w-8 h-6 text-zinc-700" fill="none" aria-hidden="true">
        <path d="M11 14L15 6H33L37 14" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="7" y="14" width="34" height="10" rx="3" stroke={stroke} strokeWidth="1.8" />
        <rect x="9" y="24" width="6" height="3.5" rx="1" fill="currentColor" />
        <rect x="33" y="24" width="6" height="3.5" rx="1" fill="currentColor" />
        <circle cx="13" cy="19" r="2" stroke={stroke} strokeWidth="1.6" />
        <circle cx="35" cy="19" r="2" stroke={stroke} strokeWidth="1.6" />
        <path d="M18 18H30M19 21H29" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (tipo === "trasera") {
    return (
      <svg viewBox="0 0 48 32" className="w-8 h-6 text-zinc-700" fill="none" aria-hidden="true">
        <path d="M11 14L14.5 6.5H33.5L37 14" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="7" y="14" width="34" height="10" rx="3" stroke={stroke} strokeWidth="1.8" />
        <rect x="9" y="24" width="6" height="3.5" rx="1" fill="currentColor" />
        <rect x="33" y="24" width="6" height="3.5" rx="1" fill="currentColor" />
        <rect x="10.5" y="16.5" width="6" height="3.2" rx="1" stroke={stroke} strokeWidth="1.5" />
        <rect x="31.5" y="16.5" width="6" height="3.2" rx="1" stroke={stroke} strokeWidth="1.5" />
        <rect x="19.5" y="17.5" width="9" height="3.5" rx="0.8" stroke={stroke} strokeWidth="1.4" />
      </svg>
    );
  }
  if (tipo === "lateral_izq") {
    return (
      <svg viewBox="0 0 48 32" className="w-9 h-6 text-zinc-700" fill="none" aria-hidden="true">
        <path d="M6 21V16.5L13 14.5L19 8.5H33L39.5 14.5L42 17V21H38.5M14.5 21H30.5M6 21H8.5" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="11.5" cy="22" r="3.2" stroke={stroke} strokeWidth="1.8" />
        <circle cx="34.5" cy="22" r="3.2" stroke={stroke} strokeWidth="1.8" />
        <path d="M25 9.5V14.5M16 14.5H35" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (tipo === "lateral_der") {
    return (
      <svg viewBox="0 0 48 32" className="w-9 h-6 text-zinc-700" fill="none" aria-hidden="true">
        <path d="M42 21V16.5L35 14.5L29 8.5H15L8.5 14.5L6 17V21H9.5M33.5 21H17.5M42 21H39.5" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="36.5" cy="22" r="3.2" stroke={stroke} strokeWidth="1.8" />
        <circle cx="13.5" cy="22" r="3.2" stroke={stroke} strokeWidth="1.8" />
        <path d="M23 9.5V14.5M13 14.5H32" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 32" className="w-8 h-6 text-zinc-700" fill="none" aria-hidden="true">
      <path d="M9 24A15 15 0 1 1 39 24" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <circle cx="24" cy="21" r="2.2" fill="currentColor" />
      <path d="M24 21L31.5 13.5" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <rect x="17" y="25" width="14" height="4" rx="1" stroke={stroke} strokeWidth="1.4" />
    </svg>
  );
}

export function VisualInspectionPanel({
  ordenId,
  empresaId,
  sucursalId,
  ordenEstado,
  isExpressOrder = false,
  isVisible = true,
  onCountChange,
}: VisualInspectionPanelProps) {
  const [fotos, setFotos] = useState<FotoInspeccionItem[]>([]);
  const [hasFetched, setHasFetched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(!isExpressOrder);
  const [uploadingPreviews, setUploadingPreviews] = useState<Record<string, string>>({});
  const [deletingIds, setDeletingIds] = useState<Record<string, boolean>>({});
  const [togglingShieldIds, setTogglingShieldIds] = useState<Record<string, boolean>>({});
  const [failedRetries, setFailedRetries] = useState<Record<string, FailedUploadRetry>>({});
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const [newDamageNote, setNewDamageNote] = useState("");
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const gallerySingleInputRef = useRef<HTMLInputElement>(null);
  const galleryMultiInputRef = useRef<HTMLInputElement>(null);
  const pendingCaptureRef = useRef<PendingCaptureTarget | null>(null);
  const loadedOrderIdRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);
  const refreshedErrorIdsRef = useRef<Set<string>>(new Set());
  const previewsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    previewsRef.current = uploadingPreviews;
  }, [uploadingPreviews]);

  useEffect(() => {
    return () => {
      Object.values(previewsRef.current).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const loadFotos = useCallback(
    async (force = false) => {
      if (!ordenId) return;
      if (!force && loadedOrderIdRef.current === ordenId) return;

      const reqSeq = ++requestSeqRef.current;
      setLoading(true);
      const { data, error } = await InspeccionVisualService.listarFotosOrden(ordenId);
      if (reqSeq !== requestSeqRef.current) return;

      if (error) {
        toast.error("No se pudieron cargar las fotos de inspección.");
      } else {
        loadedOrderIdRef.current = ordenId;
        setFotos(data);
        setHasFetched(true);
        if (data.length > 0) {
          setIsExpanded(true);
        }
      }
      setLoading(false);
    },
    [ordenId]
  );

  // Reiniciar estado local cuando cambia de orden
  useEffect(() => {
    loadedOrderIdRef.current = null;
    refreshedErrorIdsRef.current.clear();
    setFotos([]);
    setHasFetched(false);
    setFailedRetries({});
    setLightboxPhotoId(null);
    setIsExpanded(!isExpressOrder);
  }, [ordenId, isExpressOrder]);

  // Lazy-fetch real: solo consulta Storage/BD cuando el tab es visible
  useEffect(() => {
    if (isVisible && ordenId && loadedOrderIdRef.current !== ordenId) {
      loadFotos(false);
    }
  }, [isVisible, ordenId, loadFotos]);

  const activeFotos = useMemo(() => fotos.filter((f) => !f.purgado_at), [fotos]);

  useEffect(() => {
    if (hasFetched) {
      onCountChange?.(activeFotos.length);
    }
  }, [hasFetched, activeFotos.length, onCountChange]);

  const fixedSlotMap = useMemo(() => {
    const map = new Map<string, FotoInspeccionItem>();
    for (const f of fotos) {
      if (f.tipo_foto !== "adicional") {
        map.set(f.tipo_foto, f);
      }
    }
    return map;
  }, [fotos]);

  const additionalFotos = useMemo(
    () => fotos.filter((f) => f.tipo_foto === "adicional"),
    [fotos]
  );

  const fixedActiveCount = useMemo(
    () =>
      INSPECCION_SLOTS_FIJOS.filter((slot) => {
        const f = fixedSlotMap.get(slot.key);
        return Boolean(f && !f.purgado_at);
      }).length,
    [fixedSlotMap]
  );

  const additionalActiveCount = useMemo(
    () => additionalFotos.filter((f) => !f.purgado_at).length,
    [additionalFotos]
  );

  const totalCompressedBytes = useMemo(
    () => activeFotos.reduce((acc, f) => acc + Number(f.tamano_bytes || 0), 0),
    [activeFotos]
  );

  const lightboxIndex = useMemo(
    () => (lightboxPhotoId ? activeFotos.findIndex((f) => f.id === lightboxPhotoId) : -1),
    [activeFotos, lightboxPhotoId]
  );

  const lightboxPhoto = lightboxIndex >= 0 ? activeFotos[lightboxIndex] : null;

  // Navegación por teclado en el lightbox
  useEffect(() => {
    if (!lightboxPhoto) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxPhotoId(null);
      } else if (e.key === "ArrowLeft" && activeFotos.length > 1) {
        const prevIdx = (lightboxIndex - 1 + activeFotos.length) % activeFotos.length;
        setLightboxPhotoId(activeFotos[prevIdx].id);
      } else if (e.key === "ArrowRight" && activeFotos.length > 1) {
        const nextIdx = (lightboxIndex + 1) % activeFotos.length;
        setLightboxPhotoId(activeFotos[nextIdx].id);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxPhoto, lightboxIndex, activeFotos]);

  const openFilePicker = (
    mode: "camera" | "gallery",
    tipoFoto: TipoFotoInspeccion,
    existingFoto?: FotoInspeccionItem | null
  ) => {
    pendingCaptureRef.current = { tipoFoto, existingFoto };
    const ref =
      mode === "camera"
        ? cameraInputRef.current
        : tipoFoto === "adicional"
        ? galleryMultiInputRef.current
        : gallerySingleInputRef.current;

    if (ref) {
      ref.value = "";
      ref.click();
    }
  };

  const executeUpload = async (params: {
    key: string;
    tipoFoto: TipoFotoInspeccion;
    file: File;
    existingFoto?: FotoInspeccionItem | null;
    etiqueta?: string | null;
  }) => {
    const { key, tipoFoto, file, existingFoto, etiqueta } = params;
    const optimisticUrl = URL.createObjectURL(file);
    setUploadingPreviews((prev) => ({ ...prev, [key]: optimisticUrl }));
    setFailedRetries((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

    const res = await InspeccionVisualService.subirFotoInspeccion({
      empresaId,
      sucursalId,
      ordenId,
      ordenEstado,
      tipoFoto,
      file,
      etiqueta,
      existingFoto,
    });

    URL.revokeObjectURL(optimisticUrl);
    setUploadingPreviews((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

    if (res.error || !res.data) {
      const errMsg = res.error || "Error de red al subir la foto.";
      toast.error(errMsg);
      setFailedRetries((prev) => ({
        ...prev,
        [key]: { key, tipoFoto, file, existingFoto, etiqueta, errorMsg: errMsg },
      }));
      return;
    }

    const uploaded = res.data;
    setHasFetched(true);
    setFotos((prev) => {
      const existsIdx = prev.findIndex((item) => item.id === uploaded.id);
      if (existsIdx >= 0) {
        const copy = prev.slice();
        copy[existsIdx] = uploaded;
        return sortInspectionPhotos(copy);
      }
      return sortInspectionPhotos([...prev, uploaded]);
    });

    if (tipoFoto === "adicional") {
      setNewDamageNote("");
    }
    toast.success(
      `${getTipoFotoLabel(tipoFoto)} guardada (${formatBytesKB(uploaded.tamano_bytes)})`
    );
  };

  const handleUploadFiles = async (
    files: File[],
    target: PendingCaptureTarget
  ) => {
    if (files.length === 0) return;

    if (target.tipoFoto !== "adicional") {
      await executeUpload({
        key: target.tipoFoto,
        tipoFoto: target.tipoFoto,
        file: files[0],
        existingFoto: target.existingFoto,
      });
      return;
    }

    const remainingSlots = MAX_FOTOS_ADICIONALES - additionalFotos.length;
    if (remainingSlots <= 0) {
      toast.error(`Máximo ${MAX_FOTOS_ADICIONALES} fotos adicionales por orden.`);
      return;
    }

    const acceptedFiles = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      toast.warning(
        `Solo se subirán ${remainingSlots} foto(s) para respetar el límite de ${MAX_FOTOS_ADICIONALES} adicionales.`
      );
    }

    const noteSnapshot = newDamageNote.trim() || null;
    // Concurrencia controlada de 2 para no saturar memoria en tablets/celulares
    for (let i = 0; i < acceptedFiles.length; i += 2) {
      const batch = acceptedFiles.slice(i, i + 2);
      await Promise.all(
        batch.map((file, batchIdx) =>
          executeUpload({
            key: `adicional_${Date.now()}_${i + batchIdx}`,
            tipoFoto: "adicional",
            file,
            etiqueta: noteSnapshot,
          })
        )
      );
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    const target = pendingCaptureRef.current;
    e.target.value = "";
    pendingCaptureRef.current = null;
    if (fileList.length === 0 || !target) return;
    await handleUploadFiles(fileList, target);
  };

  const handleSlotDrop = async (
    e: React.DragEvent,
    tipoFoto: TipoFotoInspeccion,
    existingFoto?: FotoInspeccionItem | null
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverTarget(null);
    const files = Array.from(e.dataTransfer.files || []).filter((f) =>
      f.type.startsWith("image/")
    );
    if (files.length === 0) {
      toast.error("Arrastra únicamente archivos de imagen.");
      return;
    }
    await handleUploadFiles(files, { tipoFoto, existingFoto });
  };

  const handleSaveEtiqueta = async (foto: FotoInspeccionItem, value: string) => {
    const clean = value.trim();
    if ((foto.etiqueta || "") === clean) return;
    const { error } = await InspeccionVisualService.actualizarEtiqueta(foto.id, clean);
    if (error) {
      toast.error("No se pudo guardar la descripción del daño.");
      return;
    }
    setFotos((prev) =>
      prev.map((item) => (item.id === foto.id ? { ...item, etiqueta: clean || null } : item))
    );
    toast.success("Nota del daño actualizada.");
  };

  const handleToggleRetener = async (foto: FotoInspeccionItem) => {
    const nextValue = !foto.retener_indefinidamente;
    setTogglingShieldIds((prev) => ({ ...prev, [foto.id]: true }));
    const { error } = await InspeccionVisualService.toggleRetenerIndefinidamente(
      foto.id,
      nextValue
    );
    setTogglingShieldIds((prev) => {
      const copy = { ...prev };
      delete copy[foto.id];
      return copy;
    });

    if (error) {
      toast.error("No se pudo actualizar la retención de la evidencia.");
      return;
    }

    setFotos((prev) =>
      prev.map((item) =>
        item.id === foto.id ? { ...item, retener_indefinidamente: nextValue } : item
      )
    );
    toast.success(
      nextValue
        ? "Evidencia protegida: no se borrará automáticamente."
        : "Protección removida: seguirá el calendario de caducidad."
    );
  };

  const handleDeleteFoto = async (foto: FotoInspeccionItem) => {
    setDeletingIds((prev) => ({ ...prev, [foto.id]: true }));
    const { error } = await InspeccionVisualService.eliminarFoto(
      foto.id,
      foto.storage_path,
      { bucket: foto.storage_bucket, alreadyPurged: Boolean(foto.purgado_at) }
    );
    setDeletingIds((prev) => {
      const copy = { ...prev };
      delete copy[foto.id];
      return copy;
    });

    if (error) {
      toast.error("No se pudo eliminar la fotografía.");
      return;
    }

    setFotos((prev) => prev.filter((item) => item.id !== foto.id));
    if (lightboxPhotoId === foto.id) {
      setLightboxPhotoId(null);
    }
    toast.success("Fotografía eliminada.");
  };

  const handleImageLoadError = (fotoId: string) => {
    if (refreshedErrorIdsRef.current.has(fotoId)) return;
    refreshedErrorIdsRef.current.add(fotoId);
    loadFotos(true);
  };

  const handleQuickTagClick = (tag: string) => {
    setNewDamageNote((prev) => {
      const current = prev.trim();
      if (!current) return tag;
      if (current.toLowerCase().includes(tag.toLowerCase())) return current;
      const combined = `${current} · ${tag}`;
      return combined.length <= 100 ? combined : tag;
    });
  };

  const additionalUploadEntries = Object.entries(uploadingPreviews).filter(([k]) =>
    k.startsWith("adicional_")
  );
  const anyAdditionalUploading = additionalUploadEntries.length > 0;

  // Vista colapsada compacta (aplica en Express o cuando el usuario contrae manualmente)
  if (!isExpanded) {
    return (
      <div className="bg-white border border-zinc-300 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
            <Camera size={20} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-zinc-900">
                Inspección Visual de Ingreso (Opcional)
              </p>
              {activeFotos.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-200 tabular-nums">
                  {fixedActiveCount}/5 base
                  {additionalActiveCount > 0 ? ` + ${additionalActiveCount}` : ""}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-600 mt-0.5">
              {activeFotos.length > 0
                ? `${activeFotos.length} fotografía(s) registrada(s) (${formatBytesKB(totalCompressedBytes)}).`
                : "¿El vehículo se queda en el taller? Toma las 5 fotos de resguardo (4 lados + tablero) o golpes previos."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          className="h-12 px-5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 active:scale-95 transition-transform cursor-pointer"
        >
          {activeFotos.length > 0 ? <ChevronDown size={18} /> : <Camera size={18} />}
          <span>
            {activeFotos.length > 0 ? "Mostrar Galería" : "Iniciar Inspección Visual"}
          </span>
        </button>
      </div>
    );
  }

  return (
    <section className="bg-white border border-zinc-300 rounded-xl shadow-2xs overflow-hidden">
      {/* Inputs ocultos: cámara directa, galería individual y galería múltiple */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="hidden"
      />
      <input
        ref={gallerySingleInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="hidden"
      />
      <input
        ref={galleryMultiInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Encabezado Dirty Hands UX + Barra de progreso */}
      <div className="px-4 py-3.5 bg-zinc-50 border-b border-zinc-200 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold uppercase tracking-wide text-zinc-900 flex items-center gap-2">
                <Camera size={16} className="text-emerald-700 shrink-0" />
                <span>Inspección Visual de Ingreso (Opcional)</span>
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-200 tabular-nums">
                {fixedActiveCount}/5 base
                {additionalActiveCount > 0 ? ` + ${additionalActiveCount} adicionales` : ""}
              </span>
              {totalCompressedBytes > 0 && (
                <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-zinc-200/80 text-zinc-800">
                  {formatBytesKB(totalCompressedBytes)}
                </span>
              )}
            </div>

            <div className="flex items-start gap-1.5 text-xs text-zinc-700 mt-1.5 leading-snug">
              <Clock size={13} className="text-zinc-600 shrink-0 mt-0.5" />
              <span>
                Auto-compresión WebP al subir · Se eliminan automáticamente 30 días después de entregar el vehículo (o 7 días si se cancela).
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadFotos(true)}
              disabled={loading}
              className="h-10 px-3 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              title="Actualizar galería"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              <span>Sincronizar</span>
            </button>
            <button
              type="button"
              onClick={() => setIsExpanded(false)}
              className="h-10 px-3 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-bold text-zinc-700 inline-flex items-center gap-1 cursor-pointer"
              title="Contraer panel de fotos"
            >
              <ChevronUp size={14} />
              <span>Contraer</span>
            </button>
          </div>
        </div>

        {/* Barra de progreso de 5 segmentos */}
        <div className="grid grid-cols-5 gap-1.5" aria-label={`Progreso ${fixedActiveCount} de 5 vistas`}>
          {INSPECCION_SLOTS_FIJOS.map((slot) => {
            const f = fixedSlotMap.get(slot.key);
            const filled = Boolean(f && !f.purgado_at);
            return (
              <div
                key={slot.key}
                className={`h-1.5 rounded-full transition-colors ${
                  filled ? "bg-emerald-600" : "bg-zinc-200"
                }`}
                title={`${slot.label}: ${filled ? "Capturada" : "Pendiente"}`}
              />
            );
          })}
        </div>
      </div>

      {/* Errores con reintento individual */}
      {Object.values(failedRetries).length > 0 && (
        <div className="px-4 py-3 bg-red-50 border-b border-red-200 space-y-2">
          {Object.values(failedRetries).map((retry) => (
            <div
              key={retry.key}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-red-900"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle size={15} className="text-red-600 shrink-0" />
                <span>
                  Falló la subida de <strong>{getTipoFotoLabel(retry.tipoFoto)}</strong>: {retry.errorMsg}
                </span>
              </div>
              <button
                type="button"
                onClick={() => executeUpload(retry)}
                className="h-10 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <RefreshCw size={14} />
                <span>Reintentar subida</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {loading && !hasFetched ? (
        <div className="p-8 flex items-center justify-center gap-2 text-zinc-700 text-sm font-semibold">
          <Loader2 size={18} className="animate-spin text-emerald-700" />
          <span>Cargando resguardo fotográfico...</span>
        </div>
      ) : (
        <div className="p-3.5 sm:p-4 space-y-5">
          {/* Sección 1: 5 slots fijos en grid simétrico (2x2 + 1 full en móvil/tablet, 5 cols en desktop) */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
              <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-900">
                1. Vistas Principales (4 Lados + Tablero)
              </span>
              <span className="text-[11px] font-medium text-zinc-600">
                Toca o arrastra una foto en cada ángulo
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
              {INSPECCION_SLOTS_FIJOS.map((slot, slotIdx) => {
                const foto = fixedSlotMap.get(slot.key);
                const optimisticPreview = uploadingPreviews[slot.key];
                const isUploading = Boolean(optimisticPreview);
                const isPurged = Boolean(foto?.purgado_at);
                const hasActiveImage = Boolean(foto && !isPurged && foto.signedUrl);
                const isDragOver = dragOverTarget === slot.key;
                const isTableroSpan = slot.key === "tablero";
                const daysLeft =
                  foto && !isPurged
                    ? calcularDiasRestantesExpiracion(foto.expira_en)
                    : null;

                return (
                  <div
                    key={slot.key}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverTarget(slot.key);
                    }}
                    onDragLeave={() => setDragOverTarget((prev) => (prev === slot.key ? null : prev))}
                    onDrop={(e) => handleSlotDrop(e, slot.key, foto)}
                    className={`${isTableroSpan ? "col-span-2 lg:col-span-1" : ""} rounded-xl border p-2.5 flex flex-col justify-between gap-2 transition-all ${
                      isDragOver
                        ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/30"
                        : hasActiveImage
                        ? "bg-emerald-50/30 border-emerald-300"
                        : isPurged
                        ? "bg-zinc-50 border-zinc-300"
                        : "bg-white border-zinc-300"
                    }`}
                  >
                    {/* Header tarjeta */}
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-zinc-900 text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                            {slotIdx + 1}
                          </span>
                          <p className="text-xs font-extrabold text-zinc-900 truncate">
                            <span className="sm:hidden">{slot.shortLabel}</span>
                            <span className="hidden sm:inline">{slot.label}</span>
                          </p>
                        </div>
                        <p className="text-[11px] text-zinc-600 leading-tight mt-0.5 line-clamp-2">
                          {slot.hint}
                        </p>
                      </div>
                      {hasActiveImage && (
                        <CheckCircle2
                          size={16}
                          className="text-emerald-700 shrink-0 mt-0.5"
                        />
                      )}
                    </div>

                    {/* Preview / Estado */}
                    {isUploading ? (
                      <div className="relative h-[132px] rounded-lg overflow-hidden border border-emerald-400 bg-zinc-900">
                        <img
                          src={optimisticPreview}
                          alt={`Subiendo ${slot.label}`}
                          className="w-full h-full object-cover opacity-45"
                        />
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-2 text-center bg-zinc-950/30">
                          <Loader2 size={22} className="animate-spin text-white" />
                          <span className="px-2 py-0.5 rounded bg-zinc-900/90 text-white text-[11px] font-bold">
                            Comprimiendo...
                          </span>
                        </div>
                      </div>
                    ) : hasActiveImage && foto ? (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setLightboxPhotoId(foto.id)}
                          className="relative w-full h-[132px] rounded-lg overflow-hidden border border-zinc-300 bg-zinc-900 group cursor-pointer block"
                        >
                          <img
                            src={foto.signedUrl!}
                            alt={slot.label}
                            onError={() => handleImageLoadError(foto.id)}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                            <span className="opacity-0 group-hover:opacity-100 bg-white/95 text-zinc-900 px-2.5 py-1 rounded-md text-xs font-bold inline-flex items-center gap-1 shadow">
                              <ZoomIn size={13} /> Ver
                            </span>
                          </span>
                          {foto.retener_indefinidamente && (
                            <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold inline-flex items-center gap-1 shadow">
                              <ShieldCheck size={11} /> Protegida
                            </span>
                          )}
                        </button>

                        <div className="flex items-center justify-between text-[11px] text-zinc-700 font-medium">
                          <span className="font-mono">{formatBytesKB(foto.tamano_bytes)}</span>
                          {foto.retener_indefinidamente ? (
                            <span className="text-amber-800 font-bold">Sin caducidad</span>
                          ) : (
                            <span>
                              {ordenEstado === "Entregado" || ordenEstado === "Cancelado"
                                ? `Expira en ${daysLeft}d`
                                : "Activa"}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() => openFilePicker("camera", slot.key, foto)}
                            className="col-span-2 h-11 px-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                            title="Reemplazar foto con cámara"
                          >
                            <Camera size={14} />
                            <span>Retomar</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(deletingIds[foto.id])}
                            onClick={() => handleDeleteFoto(foto)}
                            className="h-11 px-2 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                            title="Eliminar foto"
                          >
                            {deletingIds[foto.id] ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Trash2 size={14} />
                            )}
                          </button>
                        </div>
                      </div>
                    ) : isPurged && foto ? (
                      <div className="min-h-[132px] rounded-lg bg-zinc-100 border border-zinc-300 p-3 flex flex-col justify-between gap-2 text-center">
                        <div className="my-auto space-y-1">
                          <Clock size={18} className="text-zinc-500 mx-auto" />
                          <p className="text-xs font-bold text-zinc-800">Evidencia expirada</p>
                          <p className="text-[11px] text-zinc-600">
                            Purgada automáticamente tras cumplir retención.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openFilePicker("camera", slot.key, foto)}
                          className="h-12 w-full rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Camera size={15} />
                          <span>Tomar nueva</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() => openFilePicker("camera", slot.key)}
                          className={`w-full ${
                            isTableroSpan ? "min-h-[96px] lg:min-h-[108px]" : "min-h-[108px]"
                          } rounded-lg border-2 border-dashed border-zinc-300 hover:border-emerald-600 hover:bg-emerald-50/40 bg-zinc-50 flex flex-col items-center justify-center gap-1.5 p-2.5 text-zinc-800 transition-colors active:scale-95 cursor-pointer`}
                        >
                          <VehicleAngleIcon tipo={slot.key} />
                          <span className="text-xs font-bold text-zinc-900 inline-flex items-center gap-1">
                            <Camera size={13} className="text-emerald-700" />
                            Tomar Foto
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openFilePicker("gallery", slot.key)}
                          className="w-full h-10 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-bold text-zinc-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Upload size={13} />
                          <span>Subir archivo</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sección 2: Golpes / Daños Adicionales */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverTarget("adicional");
            }}
            onDragLeave={() => setDragOverTarget((prev) => (prev === "adicional" ? null : prev))}
            onDrop={(e) => handleSlotDrop(e, "adicional")}
            className={`pt-4 border-t border-zinc-200 space-y-3 rounded-lg transition-colors ${
              dragOverTarget === "adicional" ? "bg-emerald-50/50 p-2 -m-2" : ""
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-900 block">
                  2. Golpes, Rayones o Detalles Específicos ({additionalFotos.length}/{MAX_FOTOS_ADICIONALES})
                </span>
                <p className="text-xs text-zinc-600 mt-0.5">
                  Agrega acercamientos de abolladuras, rines raspados o testigos (puedes subir varias fotos juntas).
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={newDamageNote}
                  onChange={(e) => setNewDamageNote(e.target.value)}
                  placeholder="Nota opcional (ej. Rayón puerta izq.)"
                  maxLength={100}
                  disabled={additionalFotos.length >= MAX_FOTOS_ADICIONALES || anyAdditionalUploading}
                  className="h-12 px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-600 sm:w-64"
                />
                <button
                  type="button"
                  disabled={additionalFotos.length >= MAX_FOTOS_ADICIONALES || anyAdditionalUploading}
                  onClick={() => openFilePicker("camera", "adicional")}
                  className="h-12 px-5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-transform disabled:opacity-50 cursor-pointer"
                >
                  {anyAdditionalUploading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      <span>Subiendo ({additionalUploadEntries.length})...</span>
                    </>
                  ) : (
                    <>
                      <Plus size={18} />
                      <span>Agregar Foto de Golpe / Daño</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={additionalFotos.length >= MAX_FOTOS_ADICIONALES || anyAdditionalUploading}
                  onClick={() => openFilePicker("gallery", "adicional")}
                  className="h-12 px-4 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-bold text-zinc-800 inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <ImagePlus size={16} />
                  <span>Galería</span>
                </button>
              </div>
            </div>

            {/* Chips rápidos táctiles para describir daños en 1 toque */}
            {additionalFotos.length < MAX_FOTOS_ADICIONALES && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-zinc-600 mr-1">Etiquetas rápidas:</span>
                {QUICK_DAMAGE_TAGS.map((tag) => {
                  const isActive = newDamageNote.toLowerCase().includes(tag.toLowerCase());
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleQuickTagClick(tag)}
                      className={`h-8 px-2.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                        isActive
                          ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                          : "bg-zinc-100 text-zinc-800 border-zinc-300 hover:bg-zinc-200"
                      }`}
                    >
                      + {tag}
                    </button>
                  );
                })}
              </div>
            )}

            {(additionalFotos.length > 0 || additionalUploadEntries.length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {additionalUploadEntries.map(([uploadKey, previewUrl]) => (
                  <div
                    key={uploadKey}
                    className="rounded-xl border border-emerald-400 bg-zinc-50 p-2.5 flex flex-col gap-2"
                  >
                    <div className="relative h-36 rounded-lg overflow-hidden border border-emerald-300 bg-zinc-900">
                      <img
                        src={previewUrl}
                        alt="Subiendo foto adicional"
                        className="w-full h-full object-cover opacity-50"
                      />
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-zinc-950/30">
                        <Loader2 size={22} className="animate-spin text-white" />
                        <span className="px-2 py-0.5 rounded bg-zinc-900/90 text-white text-[11px] font-bold">
                          Comprimiendo...
                        </span>
                      </div>
                    </div>
                  </div>
                ))}

                {additionalFotos.map((foto, idx) => {
                  const isPurged = Boolean(foto.purgado_at);
                  const hasActive = Boolean(!isPurged && foto.signedUrl);
                  return (
                    <div
                      key={foto.id}
                      className="rounded-xl border border-zinc-300 bg-zinc-50 p-2.5 flex flex-col gap-2"
                    >
                      {hasActive ? (
                        <button
                          type="button"
                          onClick={() => setLightboxPhotoId(foto.id)}
                          className="relative w-full h-36 rounded-lg overflow-hidden border border-zinc-300 bg-zinc-900 group cursor-pointer block"
                        >
                          <img
                            src={foto.signedUrl!}
                            alt={foto.etiqueta || `Daño adicional ${idx + 1}`}
                            onError={() => handleImageLoadError(foto.id)}
                            className="w-full h-full object-cover"
                          />
                          {foto.retener_indefinidamente && (
                            <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold inline-flex items-center gap-1 shadow">
                              <ShieldCheck size={11} /> Protegida
                            </span>
                          )}
                        </button>
                      ) : (
                        <div className="h-36 rounded-lg bg-zinc-200/70 border border-zinc-300 flex flex-col items-center justify-center p-3 text-center">
                          <Clock size={18} className="text-zinc-500 mb-1" />
                          <span className="text-xs font-bold text-zinc-700">Foto expirada</span>
                        </div>
                      )}

                      <input
                        type="text"
                        defaultValue={foto.etiqueta || ""}
                        onBlur={(e) => handleSaveEtiqueta(foto, e.target.value)}
                        placeholder={`Descripción golpe #${idx + 1}...`}
                        maxLength={100}
                        className="h-10 px-2.5 rounded-lg border border-zinc-300 bg-white text-xs font-semibold text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-600"
                      />

                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-mono text-zinc-700">
                          {formatBytesKB(foto.tamano_bytes)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {!isPurged && (
                            <button
                              type="button"
                              disabled={Boolean(togglingShieldIds[foto.id])}
                              onClick={() => handleToggleRetener(foto)}
                              className={`h-10 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 border cursor-pointer ${
                                foto.retener_indefinidamente
                                  ? "bg-amber-100 text-amber-900 border-amber-300"
                                  : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-100"
                              }`}
                              title="Proteger evidencia para que no caduque automáticamente"
                            >
                              <Shield size={13} />
                              <span>{foto.retener_indefinidamente ? "Protegida" : "Proteger"}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={Boolean(deletingIds[foto.id])}
                            onClick={() => handleDeleteFoto(foto)}
                            className="h-10 px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                            title="Eliminar foto"
                          >
                            {deletingIds[foto.id] ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Trash2 size={13} />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lightbox Inline Independiente (NO modal anidado) */}
      {lightboxPhoto && lightboxPhoto.signedUrl && (
        <div
          className="fixed inset-0 z-[70] bg-zinc-950/90 flex flex-col justify-between p-4 sm:p-6"
          onClick={() => setLightboxPhotoId(null)}
        >
          {/* Topbar */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 text-white max-w-5xl w-full mx-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h4 className="text-base font-extrabold flex flex-wrap items-center gap-2">
                <span>
                  {getTipoFotoLabel(lightboxPhoto.tipo_foto)}
                  {lightboxPhoto.etiqueta ? ` — ${lightboxPhoto.etiqueta}` : ""}
                </span>
                <span className="text-xs font-mono font-semibold bg-zinc-800 px-2 py-0.5 rounded text-zinc-200">
                  Foto {lightboxIndex + 1} de {activeFotos.length}
                </span>
              </h4>
              <p className="text-xs text-zinc-300 mt-0.5">
                {new Date(lightboxPhoto.created_at).toLocaleString("es-MX")} ·{" "}
                {formatBytesKB(lightboxPhoto.tamano_bytes)}
                {lightboxPhoto.ancho_px && lightboxPhoto.alto_px
                  ? ` · ${lightboxPhoto.ancho_px}×${lightboxPhoto.alto_px}px`
                  : ""}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={Boolean(togglingShieldIds[lightboxPhoto.id])}
                onClick={() => handleToggleRetener(lightboxPhoto)}
                className={`h-11 px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  lightboxPhoto.retener_indefinidamente
                    ? "bg-amber-500 text-white hover:bg-amber-600"
                    : "bg-zinc-800 text-zinc-100 hover:bg-zinc-700 border border-zinc-600"
                }`}
              >
                <ShieldCheck size={16} />
                <span>
                  {lightboxPhoto.retener_indefinidamente
                    ? "Evidencia Protegida (Sin Caducidad)"
                    : "Proteger Evidencia"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setLightboxPhotoId(null)}
                className="h-11 w-11 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white inline-flex items-center justify-center cursor-pointer"
                aria-label="Cerrar visor"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Imagen central con navegación */}
          <div
            className="relative flex-1 flex items-center justify-center my-4 max-w-5xl w-full mx-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {activeFotos.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const prevIdx =
                    (lightboxIndex - 1 + activeFotos.length) % activeFotos.length;
                  setLightboxPhotoId(activeFotos[prevIdx].id);
                }}
                className="absolute left-2 h-12 w-12 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-white border border-zinc-600 inline-flex items-center justify-center cursor-pointer z-10"
                aria-label="Foto anterior"
              >
                <ChevronLeft size={24} />
              </button>
            )}

            <img
              src={lightboxPhoto.signedUrl}
              alt={getTipoFotoLabel(lightboxPhoto.tipo_foto)}
              onError={() => handleImageLoadError(lightboxPhoto.id)}
              className="max-h-[72vh] max-w-full object-contain rounded-xl shadow-2xl border border-zinc-700"
            />

            {activeFotos.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const nextIdx = (lightboxIndex + 1) % activeFotos.length;
                  setLightboxPhotoId(activeFotos[nextIdx].id);
                }}
                className="absolute right-2 h-12 w-12 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-white border border-zinc-600 inline-flex items-center justify-center cursor-pointer z-10"
                aria-label="Siguiente foto"
              >
                <ChevronRight size={24} />
              </button>
            )}
          </div>

          {/* Footer */}
          <div
            className="text-center text-xs text-zinc-300"
            onClick={(e) => e.stopPropagation()}
          >
            {lightboxPhoto.retener_indefinidamente ? (
              <span>Esta fotografía está protegida contra la purga automática.</span>
            ) : (
              <span>
                Caducidad programada:{" "}
                <strong>
                  {new Date(lightboxPhoto.expira_en).toLocaleDateString("es-MX")}
                </strong>{" "}
                ({calcularDiasRestantesExpiracion(lightboxPhoto.expira_en)} días restantes)
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
