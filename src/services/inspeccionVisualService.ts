import { supabase } from "@/lib/supabase";
import { compressInspectionImage } from "@/lib/media/imageCompressor";

export type TipoFotoInspeccion =
  | "frente"
  | "trasera"
  | "lateral_izq"
  | "lateral_der"
  | "tablero"
  | "adicional";

export interface FotoInspeccionSlotDef {
  key: Exclude<TipoFotoInspeccion, "adicional">;
  label: string;
  shortLabel: string;
  hint: string;
}

export const INSPECCION_SLOTS_FIJOS: FotoInspeccionSlotDef[] = [
  {
    key: "frente",
    label: "Frente",
    shortLabel: "Frente",
    hint: "Facia, faros, cofre y parabrisas",
  },
  {
    key: "trasera",
    label: "Parte Trasera",
    shortLabel: "Trasera",
    hint: "Cajuela, facia y calaveras",
  },
  {
    key: "lateral_izq",
    label: "Costado Izquierdo",
    shortLabel: "Lado Izq.",
    hint: "Puertas, salpicaderas y rines piloto",
  },
  {
    key: "lateral_der",
    label: "Costado Derecho",
    shortLabel: "Lado Der.",
    hint: "Puertas, salpicaderas y rines copiloto",
  },
  {
    key: "tablero",
    label: "Tablero / Odómetro",
    shortLabel: "Tablero",
    hint: "Kilometraje, gasolina y testigos",
  },
];

export const MAX_FOTOS_ADICIONALES = 10;
export const INSPECTION_STORAGE_BUCKET = "inspecciones-vehiculos";
const SIGNED_URL_TTL_SECONDS = 3600;

export const QUICK_DAMAGE_TAGS = [
  "Rayón",
  "Abolladura",
  "Rin raspado",
  "Cristal estrellado",
  "Facia dañada",
  "Testigo encendido",
] as const;

export interface FotoInspeccionItem {
  id: string;
  empresa_id: string;
  sucursal_id: string | null;
  orden_servicio_id: string;
  tipo_foto: TipoFotoInspeccion;
  etiqueta: string | null;
  storage_bucket: string;
  storage_path: string;
  tamano_bytes: number;
  ancho_px: number | null;
  alto_px: number | null;
  subido_por: string | null;
  created_at: string;
  expira_en: string;
  purgado_at: string | null;
  retener_indefinidamente: boolean;
  signedUrl: string | null;
}

const SLOT_SORT_RANK: Record<TipoFotoInspeccion, number> = {
  frente: 1,
  trasera: 2,
  lateral_izq: 3,
  lateral_der: 4,
  tablero: 5,
  adicional: 6,
};

export function getTipoFotoLabel(tipo: TipoFotoInspeccion | string): string {
  const found = INSPECCION_SLOTS_FIJOS.find((s) => s.key === tipo);
  if (found) return found.label;
  if (tipo === "adicional") return "Daño / Detalle Adicional";
  return tipo;
}

export function buildInspectionStoragePath(params: {
  empresaId: string;
  ordenId: string;
  tipoFoto: TipoFotoInspeccion;
  extension: "webp" | "jpg";
  uniqueId?: string;
}): string {
  const cleanEmpresa = params.empresaId.replace(/[^a-zA-Z0-9-]/g, "");
  const cleanOrden = params.ordenId.replace(/[^a-zA-Z0-9-]/g, "");
  const cleanTipo = params.tipoFoto.replace(/[^a-zA-Z0-9_]/g, "");
  const uid =
    params.uniqueId ||
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);

  return `${cleanEmpresa}/${cleanOrden}/${cleanTipo}_${uid}.${params.extension}`;
}

export function calcularDiasRestantesExpiracion(
  expiraEnIso: string,
  nowMs: number = Date.now()
): number {
  const expiraMs = new Date(expiraEnIso).getTime();
  if (!Number.isFinite(expiraMs)) return 0;
  const diffMs = expiraMs - nowMs;
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function formatBytesKB(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function sortInspectionPhotos<T extends { tipo_foto: string; created_at: string }>(
  photos: T[]
): T[] {
  return photos.slice().sort((a, b) => {
    const rankA = SLOT_SORT_RANK[a.tipo_foto as TipoFotoInspeccion] ?? 99;
    const rankB = SLOT_SORT_RANK[b.tipo_foto as TipoFotoInspeccion] ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  });
}

function computeInitialExpirationIso(ordenEstado?: string | null): string {
  const now = new Date();
  const days =
    ordenEstado === "Entregado" ? 30 : ordenEstado === "Cancelado" ? 7 : 120;
  now.setUTCDate(now.getUTCDate() + days);
  return now.toISOString();
}

export const InspeccionVisualService = {
  async listarFotosOrden(
    ordenId: string
  ): Promise<{ data: FotoInspeccionItem[]; error: string | null }> {
    try {
      const { data: rows, error } = await supabase
        .from("orden_fotos_inspeccion")
        .select("*")
        .eq("orden_servicio_id", ordenId)
        .order("created_at", { ascending: true });

      if (error) throw error;

      const sorted = sortInspectionPhotos((rows || []) as Array<Omit<FotoInspeccionItem, "signedUrl">>);
      const activeByBucket = new Map<string, string[]>();

      for (const row of sorted) {
        if (!row.purgado_at && row.storage_path) {
          const bucket = row.storage_bucket || INSPECTION_STORAGE_BUCKET;
          const list = activeByBucket.get(bucket) || [];
          list.push(row.storage_path);
          activeByBucket.set(bucket, list);
        }
      }

      const signedUrlMap = new Map<string, string | null>();
      for (const [bucket, paths] of activeByBucket.entries()) {
        if (paths.length === 0) continue;
        const { data: signedList, error: signErr } = await supabase.storage
          .from(bucket)
          .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

        if (!signErr && signedList) {
          for (let i = 0; i < paths.length; i++) {
            signedUrlMap.set(`${bucket}:${paths[i]}`, signedList[i]?.signedUrl ?? null);
          }
        }
      }

      const hydrated: FotoInspeccionItem[] = sorted.map((row) => {
        const bucket = row.storage_bucket || INSPECTION_STORAGE_BUCKET;
        const signedUrl = row.purgado_at
          ? null
          : signedUrlMap.get(`${bucket}:${row.storage_path}`) ?? null;
        return {
          ...(row as Omit<FotoInspeccionItem, "signedUrl">),
          tipo_foto: row.tipo_foto as TipoFotoInspeccion,
          signedUrl,
        };
      });

      return { data: hydrated, error: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error al cargar fotos de inspección";
      return { data: [], error: msg };
    }
  },

  async subirFotoInspeccion(params: {
    empresaId: string;
    sucursalId?: string | null;
    ordenId: string;
    ordenEstado?: string | null;
    tipoFoto: TipoFotoInspeccion;
    file: File;
    etiqueta?: string | null;
    existingFoto?: FotoInspeccionItem | null;
  }): Promise<{ data: FotoInspeccionItem | null; error: string | null }> {
    try {
      const compressed = await compressInspectionImage(params.file);
      const storagePath = buildInspectionStoragePath({
        empresaId: params.empresaId,
        ordenId: params.ordenId,
        tipoFoto: params.tipoFoto,
        extension: compressed.extension,
      });

      const { error: uploadErr } = await supabase.storage
        .from(INSPECTION_STORAGE_BUCKET)
        .upload(storagePath, compressed.file, {
          contentType: compressed.mimeType,
          cacheControl: "3600",
          upsert: false,
        });

      if (uploadErr) {
        throw new Error(uploadErr.message);
      }

      const expiraEnIso = computeInitialExpirationIso(params.ordenEstado);
      let savedRow: Omit<FotoInspeccionItem, "signedUrl"> | null = null;

      if (params.tipoFoto !== "adicional" && params.existingFoto) {
        const previousBucket = params.existingFoto.storage_bucket || INSPECTION_STORAGE_BUCKET;
        const previousPath = params.existingFoto.storage_path;

        const { data: updated, error: updateErr } = await supabase
          .from("orden_fotos_inspeccion")
          .update({
            storage_bucket: INSPECTION_STORAGE_BUCKET,
            storage_path: storagePath,
            tamano_bytes: compressed.compressedBytes,
            ancho_px: compressed.width,
            alto_px: compressed.height,
            etiqueta: params.etiqueta?.trim() || params.existingFoto.etiqueta || null,
            purgado_at: null,
            expira_en: expiraEnIso,
          })
          .eq("id", params.existingFoto.id)
          .select("*")
          .single();

        if (updateErr || !updated) {
          await supabase.storage.from(INSPECTION_STORAGE_BUCKET).remove([storagePath]).catch(() => {});
          throw new Error(updateErr?.message || "No se pudo actualizar la fotografía.");
        }

        savedRow = updated as Omit<FotoInspeccionItem, "signedUrl">;

        if (previousPath && previousPath !== storagePath) {
          await supabase.storage.from(previousBucket).remove([previousPath]).catch(() => {});
        }
      } else {
        const { data: inserted, error: insertErr } = await supabase
          .from("orden_fotos_inspeccion")
          .insert({
            empresa_id: params.empresaId,
            sucursal_id: params.sucursalId || null,
            orden_servicio_id: params.ordenId,
            tipo_foto: params.tipoFoto,
            etiqueta: params.etiqueta?.trim() || null,
            storage_bucket: INSPECTION_STORAGE_BUCKET,
            storage_path: storagePath,
            tamano_bytes: compressed.compressedBytes,
            ancho_px: compressed.width,
            alto_px: compressed.height,
            expira_en: expiraEnIso,
          })
          .select("*")
          .single();

        if (insertErr || !inserted) {
          await supabase.storage.from(INSPECTION_STORAGE_BUCKET).remove([storagePath]).catch(() => {});
          throw new Error(insertErr?.message || "No se pudo guardar el registro de la foto.");
        }

        savedRow = inserted as Omit<FotoInspeccionItem, "signedUrl">;
      }

      const { data: signedRes } = await supabase.storage
        .from(INSPECTION_STORAGE_BUCKET)
        .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

      return {
        data: {
          ...savedRow,
          tipo_foto: savedRow.tipo_foto as TipoFotoInspeccion,
          signedUrl: signedRes?.signedUrl ?? null,
        },
        error: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error al subir la fotografía";
      return { data: null, error: msg };
    }
  },

  async actualizarEtiqueta(
    fotoId: string,
    etiqueta: string
  ): Promise<{ error: string | null }> {
    try {
      const { error } = await supabase
        .from("orden_fotos_inspeccion")
        .update({ etiqueta: etiqueta.trim() || null })
        .eq("id", fotoId);
      if (error) throw error;
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Error al guardar nota" };
    }
  },

  async toggleRetenerIndefinidamente(
    fotoId: string,
    retener: boolean
  ): Promise<{ error: string | null }> {
    try {
      const { error } = await supabase
        .from("orden_fotos_inspeccion")
        .update({ retener_indefinidamente: retener })
        .eq("id", fotoId);
      if (error) throw error;
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Error al actualizar protección" };
    }
  },

  async eliminarFoto(
    fotoId: string,
    storagePath: string,
    options?: { bucket?: string; alreadyPurged?: boolean }
  ): Promise<{ error: string | null }> {
    try {
      if (!options?.alreadyPurged && storagePath) {
        const bucket = options?.bucket || INSPECTION_STORAGE_BUCKET;
        await supabase.storage.from(bucket).remove([storagePath]).catch(() => {});
      }

      const { error } = await supabase
        .from("orden_fotos_inspeccion")
        .delete()
        .eq("id", fotoId);

      if (error) throw error;
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Error al eliminar fotografía" };
    }
  },
};
