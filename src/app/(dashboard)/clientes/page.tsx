"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Plus,
  Phone,
  Mail,
  Car,
  Building2,
  AlertTriangle,
  MessageCircle,
  Wrench,
  Edit3,
  Crown,
  Users,
  ChevronRight,
  UserCheck,
  Trash2
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useTenant } from "@/context/TenantContext";
import { Modal } from "@/components/ui/Modal";
import { ClientForm, ClientFormData } from "@/components/clientes/ClientForm";
import { VehicleForm } from "@/components/clientes/VehicleForm";
import { DeleteEntityModal } from "@/components/common/DeleteEntityModal";
import { BulkImportModal } from "@/components/onboarding/BulkImportModal";
import { ClienteService } from "@/services/clienteService";

interface Vehicle {
  id: string;
  marca: string;
  modelo: string;
  placas: string | null;
  anio: number;
  vin: string | null;
  color?: string | null;
  kilometraje_actual: number;
  medida_oem?: string | null;
  presion_delantera_psi?: number | null;
  presion_trasera_psi?: number | null;
}

interface DeferredItem {
  id: string;
  vehiculo_id: string;
  cliente_id: string | null;
  concepto: string;
  severidad: "amarillo" | "rojo" | string;
  costo_estimado: number;
  resuelto: boolean;
}

interface Client {
  id: string;
  nombre: string;
  telefono: string;
  correo: string;
  empresa: string | null;
  rfc: string | null;
  fuente_adquisicion: string | null;
  notas_internas: string | null;
  fechaRegistro: string;
  tags: string[];
  vehiculos: Vehicle[];
  diferidosPendientes: DeferredItem[];
}

type FilterMode = "ALL" | "FLEET" | "DEFERRED" | "VIP";

function cleanWhatsAppPhone(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("52") ? digits : `52${digits}`;
}

const AVATAR_COLORS = [
  "from-blue-600 to-indigo-600",
  "from-emerald-600 to-teal-600",
  "from-violet-600 to-purple-600",
  "from-amber-600 to-orange-600",
  "from-cyan-600 to-blue-600",
  "from-rose-600 to-pink-600"
];

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function SkeletonRow() {
  return (
    <tr className="border-b border-slate-100 last:border-0 animate-pulse">
      <td className="px-5 py-3.5 align-middle">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-200 shrink-0" />
          <div className="flex flex-col gap-1.5 flex-1">
            <div className="h-4 bg-slate-200 rounded w-36" />
            <div className="h-3 bg-slate-100 rounded w-24" />
          </div>
        </div>
      </td>
      <td className="px-5 py-3.5 align-middle">
        <div className="flex flex-col gap-1.5">
          <div className="h-3.5 bg-slate-200 rounded w-28" />
          <div className="h-3 bg-slate-100 rounded w-32" />
        </div>
      </td>
      <td className="px-5 py-3.5 align-middle">
        <div className="h-7 bg-slate-200 rounded-xl w-48" />
      </td>
      <td className="px-5 py-3.5 align-middle text-right">
        <div className="h-8 bg-slate-200 rounded-xl w-24 ml-auto" />
      </td>
    </tr>
  );
}

export default function ClientesPage() {
  const { empresa } = useTenant();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [isImportClientsOpen, setIsImportClientsOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientFormData | null>(null);
  const [isVehicleModalOpen, setIsVehicleModalOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [clientToDelete, setClientToDelete] = useState<Client | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("ALL");
  const router = useRouter();

  const fetchClients = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();

    let clientQuery = supabase
      .from("clientes")
      .select(
        `
          id,
          nombre,
          telefono,
          correo,
          empresa,
          rfc,
          fuente_adquisicion,
          notas_internas,
          fecha_registro,
          tags,
          vehiculos (
            id,
            marca,
            modelo,
            placas,
            anio,
            vin,
            color,
            kilometraje_actual,
            medida_oem,
            presion_delantera_psi,
            presion_trasera_psi
          )
        `
      )
      .order("fecha_registro", { ascending: false });

    let deferredQuery = supabase
      .from("trabajos_diferidos")
      .select("id, vehiculo_id, cliente_id, concepto, severidad, costo_estimado, resuelto")
      .eq("resuelto", false);

    if (empresa?.id) {
      clientQuery = clientQuery.eq("empresa_id", empresa.id);
      deferredQuery = deferredQuery.eq("empresa_id", empresa.id);
    }

    const [{ data: clientData, error: clientError }, { data: deferredData }] = await Promise.all([
      clientQuery,
      deferredQuery,
    ]);

    if (clientError) {
      console.error("Error fetching clients:", clientError);
    } else if (clientData) {
      const unresolvedList = (deferredData || []) as DeferredItem[];

      const formatted: Client[] = clientData.map((d: any) => {
        const vehs: Vehicle[] = d.vehiculos || [];
        const vehIds = new Set(vehs.map((v) => v.id));
        const clientDeferred = unresolvedList.filter(
          (df) => df.cliente_id === d.id || vehIds.has(df.vehiculo_id)
        );

        return {
          id: d.id,
          nombre: d.nombre,
          telefono: d.telefono || "Sin teléfono",
          correo: d.correo || "Sin correo",
          empresa: d.empresa || null,
          rfc: d.rfc || null,
          fuente_adquisicion: d.fuente_adquisicion || null,
          notas_internas: d.notas_internas || null,
          fechaRegistro: d.fecha_registro
            ? new Date(d.fecha_registro).toLocaleDateString("es-MX", {
                year: "numeric",
                month: "short",
                day: "numeric",
              })
            : "Reciente",
          tags: Array.isArray(d.tags) ? d.tags : [],
          vehiculos: vehs,
          diferidosPendientes: clientDeferred,
        };
      });
      setClients(formatted);
    }
    setLoading(false);
  }, [empresa?.id]);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const filteredClients = clients.filter((client) => {
    // Pill filter
    if (filterMode === "FLEET") {
      const isFleet =
        Boolean(client.empresa) ||
        client.vehiculos.length >= 2 ||
        client.tags.some((t) => t.toLowerCase().includes("flotilla"));
      if (!isFleet) return false;
    } else if (filterMode === "DEFERRED") {
      if (client.diferidosPendientes.length === 0) return false;
    } else if (filterMode === "VIP") {
      const isVip = client.tags.some((t) =>
        ["vip", "frecuente", "corporativo"].includes(t.toLowerCase())
      );
      if (!isVip) return false;
    }

    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    const matchName = client.nombre.toLowerCase().includes(query);
    const matchCompany = client.empresa?.toLowerCase().includes(query) || false;
    const matchRfc = client.rfc?.toLowerCase().includes(query) || false;
    const matchPhone = client.telefono.toLowerCase().includes(query);
    const matchVehicle = client.vehiculos.some(
      (v) =>
        v.placas?.toLowerCase().includes(query) ||
        v.marca.toLowerCase().includes(query) ||
        v.modelo.toLowerCase().includes(query) ||
        v.vin?.toLowerCase().includes(query) ||
        v.medida_oem?.toLowerCase().includes(query)
    );
    return matchName || matchCompany || matchRfc || matchPhone || matchVehicle;
  });

  const totalVehicles = clients.reduce((acc, c) => acc + c.vehiculos.length, 0);
  const totalDeferredCount = clients.reduce((acc, c) => acc + c.diferidosPendientes.length, 0);
  const totalDeferredValue = clients.reduce(
    (acc, c) =>
      acc +
      c.diferidosPendientes.reduce((sum, df) => sum + Number(df.costo_estimado || 0), 0),
    0
  );

  return (
    <div className="h-full flex flex-col space-y-4">
      {/* Top Header & Metrics */}
      <div className="bg-white p-4 lg:p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row justify-between sm:items-center gap-3 shrink-0">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Directorio de Clientes
            </h1>
            <span className="bg-slate-100 text-slate-700 border border-slate-200/80 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold">
              {clients.length} clientes · {totalVehicles} unidades
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Expedientes 360, historial clínico por auto y seguimiento de trabajos diferidos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {totalDeferredCount > 0 && (
            <button
              onClick={() =>
                setFilterMode(filterMode === "DEFERRED" ? "ALL" : "DEFERRED")
              }
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                filterMode === "DEFERRED"
                  ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                  : "bg-amber-50 text-amber-900 border-amber-200/80 hover:bg-amber-100"
              }`}
              title="Filtrar clientes con trabajos diferidos pendientes"
            >
              <AlertTriangle size={13} className="shrink-0" />
              <span>
                {totalDeferredCount} Diferidos ($
                {totalDeferredValue.toLocaleString("es-MX", {
                  maximumFractionDigits: 0,
                })}
                )
              </span>
            </button>
          )}

          <button
            onClick={() => setIsImportClientsOpen(true)}
            className="flex items-center justify-center gap-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            Importar Excel/CSV
          </button>

          <button
            onClick={() => {
              setEditingClient(null);
              setIsClientModalOpen(true);
            }}
            className="flex items-center justify-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <Plus size={14} strokeWidth={2.5} />
            + Nuevo Cliente
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 shrink-0">
        {/* Search Input */}
        <div className="relative flex-1 max-w-xl">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
            <Search size={14} className="text-slate-400" />
          </div>
          <input
            type="text"
            placeholder="Buscar por cliente, empresa, RFC, teléfono, placas, VIN o medida OEM..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="block w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl bg-slate-50/70 text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-slate-400 text-xs transition-all"
          />
        </div>

        {/* Quick Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto dense-scrollbar pb-1 lg:pb-0">
          {[
            { id: "ALL" as FilterMode, label: "Todos", icon: Users },
            { id: "FLEET" as FilterMode, label: "Flotillas / Empresas", icon: Building2 },
            {
              id: "DEFERRED" as FilterMode,
              label: "Con Diferidos",
              icon: AlertTriangle,
            },
            { id: "VIP" as FilterMode, label: "VIP", icon: Crown },
          ].map((pill) => {
            const Icon = pill.icon;
            const active = filterMode === pill.id;
            return (
              <button
                key={pill.id}
                onClick={() => setFilterMode(pill.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? "bg-slate-900 text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Icon size={12} />
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Modern Data Container */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex-1 flex flex-col">
        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto flex-1 dense-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50/95 backdrop-blur-xs z-10 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 text-[11px] tracking-wider text-slate-500 font-bold uppercase min-w-[260px]">
                  Cliente / Razón Social
                </th>
                <th className="px-5 py-3 text-[11px] tracking-wider text-slate-500 font-bold uppercase min-w-[200px]">
                  Contacto Directo
                </th>
                <th className="px-5 py-3 text-[11px] tracking-wider text-slate-500 font-bold uppercase min-w-[340px]">
                  Garaje / Flotilla Asociada
                </th>
                <th className="px-5 py-3 text-[11px] tracking-wider text-slate-500 font-bold uppercase text-right min-w-[150px]">
                  Acciones Rápidas
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <>
                  <SkeletonRow />
                  <SkeletonRow />
                  <SkeletonRow />
                  <SkeletonRow />
                  <SkeletonRow />
                </>
              ) : filteredClients.length > 0 ? (
                filteredClients.map((client) => {
                  const waPhone = cleanWhatsAppPhone(client.telefono);
                  const hasRedDeferred = client.diferidosPendientes.some(
                    (d) => d.severidad === "rojo"
                  );
                  const avatarColor = getAvatarColor(client.nombre);
                  const initial = client.nombre ? client.nombre.charAt(0).toUpperCase() : "C";

                  return (
                    <tr
                      key={client.id}
                      onClick={() => router.push(`/clientes/${client.id}`)}
                      className="border-b border-slate-100 last:border-0 hover:bg-slate-50/90 transition-colors group cursor-pointer"
                    >
                      {/* Cliente / Empresa */}
                      <td className="px-5 py-3.5 align-middle">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${avatarColor} text-white flex items-center justify-center font-bold text-sm shadow-xs shrink-0`}>
                            {initial}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-slate-900 text-sm tracking-tight group-hover:text-blue-600 transition-colors">
                                {client.nombre}
                              </span>
                              {client.diferidosPendientes.length > 0 && (
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                                    hasRedDeferred
                                      ? "bg-red-50 text-red-700 border-red-200"
                                      : "bg-amber-50 text-amber-800 border-amber-200"
                                  }`}
                                  title="Trabajos diferidos pendientes de atender"
                                >
                                  ⚠️ {client.diferidosPendientes.length} diferido
                                  {client.diferidosPendientes.length > 1 ? "s" : ""}
                                </span>
                              )}
                            </div>

                            {client.empresa && (
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 mt-0.5">
                                <Building2 size={12} className="text-blue-500 shrink-0" />
                                <span className="truncate">{client.empresa}</span>
                                {client.rfc && (
                                  <span className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                                    {client.rfc}
                                  </span>
                                )}
                              </div>
                            )}

                            {client.tags.length > 0 && (
                              <div className="flex items-center gap-1 flex-wrap mt-1">
                                {client.tags.map((tag, idx) => (
                                  <span
                                    key={idx}
                                    className="bg-slate-100 text-slate-600 border border-slate-200/80 px-1.5 py-0.2 rounded-md text-[9px] font-bold uppercase tracking-wider"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Contacto Directo */}
                      <td className="px-5 py-3.5 align-middle">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-slate-800">
                              <Phone size={12} className="text-slate-400" />
                              {client.telefono}
                            </span>
                            {waPhone && (
                              <a
                                href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                                  `Hola ${client.nombre}, te contactamos de ${empresa?.nombre_comercial || "nuestro taller"}.`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200 transition-colors text-[11px] font-bold"
                                title="Enviar mensaje de WhatsApp directo"
                              >
                                <MessageCircle size={11} /> WhatsApp
                              </a>
                            )}
                          </div>
                          {client.correo && client.correo !== "Sin correo" && (
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate max-w-[200px]">
                              <Mail size={12} className="text-slate-400 shrink-0" />
                              <span className="truncate">{client.correo}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Vehículos Registrados */}
                      <td className="px-5 py-3.5 align-middle">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {client.vehiculos.length > 0 ? (
                            client.vehiculos.map((v) => {
                              const vehDeferredCount = client.diferidosPendientes.filter(
                                (d) => d.vehiculo_id === v.id
                              ).length;

                              return (
                                <div
                                  key={v.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    router.push(
                                      `/clientes/${client.id}?vehiculoId=${v.id}`
                                    );
                                  }}
                                  className="inline-flex items-center gap-1.5 bg-slate-50 hover:bg-blue-50 text-slate-800 hover:text-blue-800 px-2.5 py-1 rounded-xl border border-slate-200 hover:border-blue-300 transition-colors cursor-pointer"
                                  title="Ver ficha de este vehículo"
                                >
                                  <Car size={12} className="text-slate-400 shrink-0" />
                                  <span className="text-xs font-bold tracking-tight">
                                    {v.marca} {v.modelo}
                                  </span>
                                  {v.placas && (
                                    <span className="font-mono text-[10px] bg-white px-1.5 py-0.2 rounded border border-slate-200 font-bold text-slate-700">
                                      {v.placas}
                                    </span>
                                  )}
                                  {vehDeferredCount > 0 && (
                                    <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1 rounded">
                                      ⚠️{vehDeferredCount}
                                    </span>
                                  )}
                                </div>
                              );
                            })
                          ) : (
                            <span className="text-xs text-slate-400 italic">
                              Sin vehículos registrados
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedClientId(client.id);
                              setSelectedVehicle(null);
                              setIsVehicleModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-500 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50 transition-colors cursor-pointer"
                            title="Añadir vehículo a este cliente"
                          >
                            <Plus size={12} /> Auto
                          </button>
                        </div>
                      </td>

                      {/* Acciones Rápidas */}
                      <td className="px-5 py-3.5 align-middle text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const firstVehId = client.vehiculos[0]?.id || "";
                              const url = firstVehId
                                ? `/tablero?nuevaOrden=1&clienteId=${client.id}&vehiculoId=${firstVehId}`
                                : `/tablero?nuevaOrden=1&clienteId=${client.id}`;
                              router.push(url);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 hover:border-blue-600 text-xs font-bold transition-all cursor-pointer shadow-2xs"
                            title="Crear orden de servicio en Tablero"
                          >
                            <Wrench size={12} />+ Orden
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingClient({
                                id: client.id,
                                nombre: client.nombre,
                                telefono:
                                  client.telefono === "Sin teléfono"
                                    ? ""
                                    : client.telefono,
                                correo:
                                  client.correo === "Sin correo" ? "" : client.correo,
                                empresa: client.empresa,
                                rfc: client.rfc,
                                fuente_adquisicion: client.fuente_adquisicion,
                                notas_internas: client.notas_internas,
                                tags: client.tags,
                              });
                              setIsClientModalOpen(true);
                            }}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                            title="Editar cliente"
                          >
                            <Edit3 size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setClientToDelete(client);
                            }}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Eliminar cliente"
                            aria-label={`Eliminar cliente ${client.nombre}`}
                          >
                            <Trash2 size={14} />
                          </button>

                          <ChevronRight size={15} className="text-slate-300 group-hover:text-slate-600 transition-colors" />
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={4} className="px-5 py-12 text-center text-slate-500 text-xs">
                    No se encontraron clientes con los filtros aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Scannable Cards View */}
        <div className="md:hidden flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50/70">
          {loading ? (
            <div className="p-6 text-center text-slate-400 text-xs font-medium">
              Cargando directorio...
            </div>
          ) : filteredClients.length > 0 ? (
            filteredClients.map((client) => {
              const waPhone = cleanWhatsAppPhone(client.telefono);
              const avatarColor = getAvatarColor(client.nombre);
              const initial = client.nombre ? client.nombre.charAt(0).toUpperCase() : "C";

              return (
                <div
                  key={client.id}
                  onClick={() => router.push(`/clientes/${client.id}`)}
                  className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col gap-3 cursor-pointer"
                >
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${avatarColor} text-white flex items-center justify-center font-bold text-sm shrink-0`}>
                        {initial}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">
                            {client.nombre}
                          </span>
                          {client.diferidosPendientes.length > 0 && (
                            <span className="bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded-md text-[10px] font-bold">
                              ⚠️ {client.diferidosPendientes.length}
                            </span>
                          )}
                        </div>
                        {client.empresa && (
                          <span className="text-xs font-semibold text-blue-700 block">
                            {client.empresa}
                          </span>
                        )}
                        <div className="flex items-center gap-2 text-xs text-slate-600 font-mono mt-0.5">
                          <Phone size={11} className="text-slate-400" />
                          {client.telefono}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {waPhone && (
                        <a
                          href={`https://wa.me/${waPhone}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200"
                          title="WhatsApp"
                        >
                          <MessageCircle size={14} />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setClientToDelete(client);
                        }}
                        className="p-2 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
                        title="Eliminar cliente"
                        aria-label={`Eliminar cliente ${client.nombre}`}
                      >
                        <Trash2 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const firstVehId = client.vehiculos[0]?.id || "";
                          router.push(
                            `/tablero?nuevaOrden=1&clienteId=${client.id}${
                              firstVehId ? `&vehiculoId=${firstVehId}` : ""
                            }`
                          );
                        }}
                        className="bg-slate-900 text-white font-bold text-xs px-3 py-1.5 rounded-xl shadow-xs shrink-0"
                      >
                        + Orden
                      </button>
                    </div>
                  </div>

                  {/* Vehiculos (Mobile) */}
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                    {client.vehiculos.map((v) => (
                      <span
                        key={v.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          router.push(`/clientes/${client.id}?vehiculoId=${v.id}`);
                        }}
                        className="bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold px-2 py-1 rounded-xl"
                      >
                        {v.marca} {v.modelo} {v.placas ? `• ${v.placas}` : ""}
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedClientId(client.id);
                        setSelectedVehicle(null);
                        setIsVehicleModalOpen(true);
                      }}
                      className="flex items-center gap-1 bg-slate-50 border border-dashed border-slate-300 text-slate-600 px-2 py-1 rounded-xl text-xs font-semibold"
                    >
                      <Plus size={11} /> Auto
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-6 text-center text-slate-400 text-xs">
              No se encontraron clientes.
            </div>
          )}
        </div>
      </div>

      {/* Modal for New/Edit Client */}
      <Modal
        isOpen={isClientModalOpen}
        onClose={() => {
          setIsClientModalOpen(false);
          setEditingClient(null);
        }}
        title={editingClient ? "Editar Cliente / Flotilla" : "Registrar Nuevo Cliente"}
        description="Gestiona los datos de contacto, RFC, flotilla y etiquetas CRM."
      >
        <ClientForm
          initialData={editingClient}
          onSuccess={() => {
            setIsClientModalOpen(false);
            setEditingClient(null);
            fetchClients();
          }}
          onCancel={() => {
            setIsClientModalOpen(false);
            setEditingClient(null);
          }}
        />
      </Modal>

      <BulkImportModal
        isOpen={isImportClientsOpen}
        entity="clientes"
        onClose={() => setIsImportClientsOpen(false)}
        onSuccess={fetchClients}
      />

      {/* Modal for New/Edit Vehicle */}
      <Modal
        isOpen={isVehicleModalOpen}
        onClose={() => {
          setIsVehicleModalOpen(false);
          setSelectedClientId(null);
          setSelectedVehicle(null);
        }}
        title={selectedVehicle ? "Ficha Técnica del Vehículo" : "Registrar Vehículo"}
        description="Especificaciones OEM de llantas, presión PSI, VIN y kilometraje."
      >
        {selectedClientId && (
          <VehicleForm
            clientId={selectedClientId}
            initialData={selectedVehicle}
            onSuccess={() => {
              setIsVehicleModalOpen(false);
              setSelectedClientId(null);
              setSelectedVehicle(null);
              fetchClients();
            }}
            onCancel={() => {
              setIsVehicleModalOpen(false);
              setSelectedClientId(null);
              setSelectedVehicle(null);
            }}
          />
        )}
      </Modal>

      {/* Modal de Verificación y Confirmación para Eliminar Cliente */}
      {clientToDelete && (
        <DeleteEntityModal
          isOpen={Boolean(clientToDelete)}
          onClose={() => setClientToDelete(null)}
          entityType="cliente"
          entityName={clientToDelete.nombre}
          entitySubtitle={[
            clientToDelete.empresa,
            clientToDelete.telefono !== "Sin teléfono" ? clientToDelete.telefono : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          entityKey={clientToDelete.id}
          onCheck={() =>
            ClienteService.verificarEliminacionCliente(
              clientToDelete.id,
              empresa?.id
            )
          }
          onConfirmDelete={() =>
            ClienteService.eliminarCliente({
              clienteId: clientToDelete.id,
              empresaId: empresa?.id,
              nombre: clientToDelete.nombre,
            })
          }
          onDeleted={() => {
            toast.success(
              `Cliente "${clientToDelete.nombre}" eliminado correctamente`
            );
            setClientToDelete(null);
            fetchClients();
          }}
        />
      )}
    </div>
  );
}
