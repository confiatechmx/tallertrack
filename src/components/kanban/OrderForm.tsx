"use client";

import React, { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { useTenant } from "@/context/TenantContext";
import { TenantEstacionesService } from "@/services/tenantEstacionesService";
import { generateOfflineFolio } from "@/lib/offline/terminalConfig";
import { offlineSyncService } from "@/services/offlineSyncService";
import { localDB } from "@/lib/offline/db";
import { CustomSelect } from "@/components/ui/Select";
import { Combobox } from "@/components/ui/Combobox";
import {
  Loader2,
  Car,
  User,
  Wrench,
  AlertTriangle,
  Building2,
  Gauge,
  CheckSquare,
  Sparkles,
  Zap,
  Plus,
  X,
} from "lucide-react";

interface Vehicle {
  id: string;
  marca: string;
  modelo: string;
  anio?: number;
  placas: string | null;
  vin?: string | null;
  kilometraje_actual?: number;
}

interface Client {
  id: string;
  nombre: string;
  telefono?: string | null;
  empresa?: string | null;
  rfc?: string | null;
  vehiculos: Vehicle[];
}

export interface OrderFormProps {
  onSuccess: (createdOrderId?: string, tipoRecepcion?: "express" | "inspeccion") => void;
  onCancel: () => void;
  initialClientId?: string | null;
  initialVehicleId?: string | null;
  initialDiferidoId?: string | null;
}

const DEFAULT_COVA_ESTACIONES = [
  "Fosa de diagnóstico",
  "Rampa frenera 1",
  "Rampa frenera 2",
  "Portería",
  "Comodín 1",
  "Comodín 2",
];

export function OrderForm({
  onSuccess,
  onCancel,
  initialClientId,
  initialVehicleId,
  initialDiferidoId,
}: OrderFormProps) {
  const { sucursales, sucursalActiva, empresa } = useTenant();
  const [loading, setLoading] = useState(false);
  const [fetchingData, setFetchingData] = useState(true);
  const [error, setError] = useState("");

  const [clients, setClients] = useState<Client[]>([]);
  const [mechanics, setMechanics] = useState<any[]>([]);
  const [vehicleDeferredWorks, setVehicleDeferredWorks] = useState<any[]>([]);
  const [selectedDeferredIds, setSelectedDeferredIds] = useState<string[]>(
    initialDiferidoId ? [initialDiferidoId] : []
  );

  // Mode: Express vs Inspección Completa (DVI)
  const [tipoRecepcion, setTipoRecepcion] = useState<"express" | "inspeccion">("express");

  // Mode: Express New Ingestion vs Registered Selection
  const [isExpressMode, setIsExpressMode] = useState(false);
  const [expressClientName, setExpressClientName] = useState("");
  const [expressClientPhone, setExpressClientPhone] = useState("");
  const [expressVehicleMarca, setExpressVehicleMarca] = useState("");
  const [expressVehicleModelo, setExpressVehicleModelo] = useState("");
  const [expressVehiclePlacas, setExpressVehiclePlacas] = useState("");
  const [expressVehicleAnio, setExpressVehicleAnio] = useState(String(new Date().getFullYear()));

  const [selectedClientId, setSelectedClientId] = useState(initialClientId || "");
  const [selectedVehicleId, setSelectedVehicleId] = useState(initialVehicleId || "");
  const [estaciones, setEstaciones] = useState<string[]>(DEFAULT_COVA_ESTACIONES);

  // Quick inline creation for Cliente & Vehículo (cero modales anidados)
  const [showQuickCreateClient, setShowQuickCreateClient] = useState(false);
  const [quickClientSaving, setQuickClientSaving] = useState(false);
  const [quickClientError, setQuickClientError] = useState("");
  const [quickClientForm, setQuickClientForm] = useState({
    nombre: "",
    telefono: "",
    empresa: "",
  });

  const [showQuickCreateVehicle, setShowQuickCreateVehicle] = useState(false);
  const [quickVehicleSaving, setQuickVehicleSaving] = useState(false);
  const [quickVehicleError, setQuickVehicleError] = useState("");
  const [quickVehicleForm, setQuickVehicleForm] = useState({
    marca: "",
    modelo: "",
    anio: String(new Date().getFullYear()),
    placas: "",
    kilometraje_actual: "",
  });

  const [formData, setFormData] = useState({
    sucursal_id: sucursalActiva?.id || "",
    mecanico_id: "",
    bahia_rampa: DEFAULT_COVA_ESTACIONES[0] || "",
    prioridad: "normal",
    kilometraje_ingreso: "",
    nivel_gasolina: "1/2",
    problema_reportado: "",
    notas_recepcion: "",
  });

  const handleSelectTipoRecepcion = (tipo: "express" | "inspeccion") => {
    setTipoRecepcion(tipo);
    setFormData((prev) => ({
      ...prev,
      bahia_rampa: tipo === "express" ? (estaciones[1] || estaciones[0] || "") : (estaciones[0] || ""),
    }));
  };

  useEffect(() => {
    if (sucursalActiva?.id && !formData.sucursal_id) {
      setFormData((prev) => ({ ...prev, sucursal_id: sucursalActiva.id }));
    } else if (!formData.sucursal_id && sucursales.length > 0) {
      setFormData((prev) => ({ ...prev, sucursal_id: sucursales[0].id }));
    }
  }, [sucursalActiva, sucursales]);

  useEffect(() => {
    async function loadInitialData() {
      setFetchingData(true);

      const targetEmpresaId = empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294";
      const targetSucId = formData.sucursal_id || sucursalActiva?.id || sucursales[0]?.id;

      let clientsQuery = supabase
        .from("clientes")
        .select(
          `
            id,
            nombre,
            telefono,
            empresa,
            rfc,
            vehiculos (id, marca, modelo, anio, placas, vin, kilometraje_actual)
          `
        )
        .order("nombre", { ascending: true });

      let mechQuery = supabase
        .from("empleados")
        .select("id, nombre, especialidad, rol")
        .eq("rol", "Mecánico")
        .eq("activo", true)
        .order("nombre");

      if (empresa?.id) {
        clientsQuery = clientsQuery.eq("empresa_id", empresa.id);
        mechQuery = mechQuery.eq("empresa_id", empresa.id);
      }

      const [{ data: clientsData }, { data: mechData }, estacionesRes] = await Promise.all([
        clientsQuery,
        mechQuery,
        TenantEstacionesService.obtenerEstaciones(targetEmpresaId, targetSucId),
      ]);

      if (estacionesRes?.data && estacionesRes.data.length > 0) {
        const loadedNombres = estacionesRes.data.map((e) => e.nombre);
        setEstaciones(loadedNombres);
        setFormData((prev) => ({
          ...prev,
          bahia_rampa: loadedNombres.includes(prev.bahia_rampa)
            ? prev.bahia_rampa
            : (tipoRecepcion === "express" ? (loadedNombres[1] || loadedNombres[0] || "") : (loadedNombres[0] || "")),
        }));
      }

      let finalClients: Client[] = [];
      if (clientsData) {
        finalClients = clientsData as Client[];
        setClients(finalClients);
      } else {
        // Fallback contingencia local
        try {
          const cachedClients = await localDB.clientes.toArray();
          if (cachedClients && cachedClients.length > 0) {
            finalClients = cachedClients.map((c) => ({
              id: c.id,
              nombre: c.nombre,
              telefono: c.telefono,
              vehiculos: [],
            }));
            setClients(finalClients);
          }
        } catch {}
      }

      if (finalClients.length > 0) {
        if (initialVehicleId && !initialClientId) {
          const owner = finalClients.find((c) =>
            c.vehiculos?.some((v) => v.id === initialVehicleId)
          );
          if (owner) {
            setSelectedClientId(owner.id);
            const veh = owner.vehiculos.find((v) => v.id === initialVehicleId);
            if (veh?.kilometraje_actual) {
              setFormData((prev) => ({
                ...prev,
                kilometraje_ingreso: String(veh.kilometraje_actual),
              }));
            }
          }
        } else if (initialClientId) {
          setSelectedClientId(initialClientId);
          const owner = finalClients.find((c) => c.id === initialClientId);
          if (initialVehicleId) {
            setSelectedVehicleId(initialVehicleId);
            const veh = owner?.vehiculos?.find((v) => v.id === initialVehicleId);
            if (veh?.kilometraje_actual) {
              setFormData((prev) => ({
                ...prev,
                kilometraje_ingreso: String(veh.kilometraje_actual),
              }));
            }
          } else if (owner?.vehiculos?.length === 1) {
            const singleVeh = owner.vehiculos[0];
            setSelectedVehicleId(singleVeh.id);
            if (singleVeh.kilometraje_actual) {
              setFormData((prev) => ({
                ...prev,
                kilometraje_ingreso: String(singleVeh.kilometraje_actual),
              }));
            }
          }
        }
      }

      if (mechData) setMechanics(mechData);
      setFetchingData(false);
    }
    loadInitialData();
  }, [initialClientId, initialVehicleId, empresa?.id]);

  // Load unresolved trabajos_diferidos whenever selectedVehicleId changes
  useEffect(() => {
    async function loadVehicleDeferred() {
      if (!selectedVehicleId) {
        setVehicleDeferredWorks([]);
        return;
      }
      const { data } = await supabase
        .from("trabajos_diferidos")
        .select("*")
        .eq("vehiculo_id", selectedVehicleId)
        .eq("resuelto", false)
        .order("created_at", { ascending: false });

      if (data) {
        setVehicleDeferredWorks(data);
        if (initialDiferidoId && data.some((d) => d.id === initialDiferidoId)) {
          setSelectedDeferredIds((prev) =>
            prev.includes(initialDiferidoId) ? prev : [...prev, initialDiferidoId]
          );
        }
      }
    }
    loadVehicleDeferred();
  }, [selectedVehicleId, initialDiferidoId]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));

    if (name === "sucursal_id") {
      const targetEmpresaId = empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294";
      TenantEstacionesService.obtenerEstaciones(targetEmpresaId, value).then((res) => {
        if (!res.error && res.data && res.data.length > 0) {
          const loaded = res.data.map((item) => item.nombre);
          setEstaciones(loaded);
          setFormData((prev) => ({
            ...prev,
            bahia_rampa: loaded.includes(prev.bahia_rampa)
              ? prev.bahia_rampa
              : (tipoRecepcion === "express" ? (loaded[1] || loaded[0] || "") : (loaded[0] || "")),
          }));
        }
      });
    }
  };

  const toggleDeferredSelection = (id: string) => {
    setSelectedDeferredIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleQuickCreateClient = async () => {
    if (!quickClientForm.nombre.trim()) {
      setQuickClientError("El nombre del cliente es obligatorio.");
      return;
    }
    if (!quickClientForm.telefono.trim()) {
      setQuickClientError("El teléfono del cliente es obligatorio.");
      return;
    }

    setQuickClientSaving(true);
    setQuickClientError("");

    const payload: Record<string, any> = {
      nombre: quickClientForm.nombre.trim(),
      telefono: quickClientForm.telefono.trim(),
      empresa: quickClientForm.empresa.trim() || null,
    };
    if (empresa?.id) {
      payload.empresa_id = empresa.id;
    }

    const { data, error: insErr } = await supabase
      .from("clientes")
      .insert(payload)
      .select("id, nombre, telefono, empresa, rfc")
      .single();

    setQuickClientSaving(false);

    if (insErr || !data) {
      setQuickClientError(insErr?.message || "No se pudo crear el cliente.");
      return;
    }

    const createdClient: Client = {
      id: data.id,
      nombre: data.nombre,
      telefono: data.telefono,
      empresa: data.empresa,
      rfc: data.rfc,
      vehiculos: [],
    };

    setClients((prev) =>
      [...prev, createdClient].sort((a, b) => a.nombre.localeCompare(b.nombre))
    );
    setSelectedClientId(createdClient.id);
    setSelectedVehicleId("");
    setShowQuickCreateClient(false);
    setQuickClientForm({ nombre: "", telefono: "", empresa: "" });
    setShowQuickCreateVehicle(true);
    setError("");
  };

  const handleQuickCreateVehicle = async () => {
    if (!selectedClientId) return;
    if (!quickVehicleForm.marca.trim() || !quickVehicleForm.modelo.trim()) {
      setQuickVehicleError("Marca y modelo son obligatorios.");
      return;
    }

    setQuickVehicleSaving(true);
    setQuickVehicleError("");

    const cleanPlacas = quickVehicleForm.placas
      ? quickVehicleForm.placas.trim().replace(/\s+/g, "-").toUpperCase()
      : null;
    const km = parseInt(quickVehicleForm.kilometraje_actual) || 0;

    const payload: Record<string, any> = {
      cliente_id: selectedClientId,
      marca: quickVehicleForm.marca.trim().toUpperCase(),
      modelo: quickVehicleForm.modelo.trim().toUpperCase(),
      anio: parseInt(quickVehicleForm.anio) || new Date().getFullYear(),
      placas: cleanPlacas && cleanPlacas !== "MOSTRADOR" ? cleanPlacas : null,
      kilometraje_actual: km,
    };
    if (empresa?.id) {
      payload.empresa_id = empresa.id;
    }

    const { data, error: insErr } = await supabase
      .from("vehiculos")
      .insert(payload)
      .select("id, marca, modelo, anio, placas, vin, kilometraje_actual")
      .single();

    setQuickVehicleSaving(false);

    if (insErr || !data) {
      setQuickVehicleError(insErr?.message || "No se pudo registrar el vehículo.");
      return;
    }

    const createdVeh: Vehicle = {
      id: data.id,
      marca: data.marca,
      modelo: data.modelo,
      anio: data.anio,
      placas: data.placas,
      vin: data.vin,
      kilometraje_actual: data.kilometraje_actual ?? undefined,
    };

    setClients((prev) =>
      prev.map((c) =>
        c.id === selectedClientId
          ? { ...c, vehiculos: [...(c.vehiculos || []), createdVeh] }
          : c
      )
    );
    setSelectedVehicleId(createdVeh.id);
    if (km > 0) {
      setFormData((prev) => ({ ...prev, kilometraje_ingreso: String(km) }));
    }
    setShowQuickCreateVehicle(false);
    setQuickVehicleForm({
      marca: "",
      modelo: "",
      anio: String(new Date().getFullYear()),
      placas: "",
      kilometraje_actual: "",
    });
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    let targetVehicleId = selectedVehicleId;
    const kmIngreso = parseInt(formData.kilometraje_ingreso) || 0;

    const isOffline = typeof navigator !== "undefined" && !navigator.onLine;

    // Express New Ingestion Logic
    if (isExpressMode) {
      if (!expressClientName.trim() || !expressClientPhone.trim()) {
        setError("Por favor ingresa el nombre y teléfono del cliente.");
        setLoading(false);
        return;
      }
      if (!expressVehicleMarca.trim() || !expressVehicleModelo.trim()) {
        setError("Por favor ingresa la marca y modelo del vehículo.");
        setLoading(false);
        return;
      }

      // 1. Create client
      const clientPayload: Record<string, any> = {
        nombre: expressClientName.trim(),
        telefono: expressClientPhone.trim(),
        tags: ["Ingreso Express Mostrador"],
      };
      if (empresa?.id) {
        clientPayload.empresa_id = empresa.id;
      }

      // 2. Create vehicle
      const cleanPlacas = expressVehiclePlacas.trim().toUpperCase();
      const normalizedPlacas =
        cleanPlacas && cleanPlacas !== "MOSTRADOR" ? cleanPlacas : null;

      const vehiclePayload: Record<string, any> = {
        marca: expressVehicleMarca.trim(),
        modelo: expressVehicleModelo.trim(),
        placas: normalizedPlacas,
        anio: parseInt(expressVehicleAnio) || new Date().getFullYear(),
        kilometraje_actual: kmIngreso || null,
      };
      if (empresa?.id) {
        vehiclePayload.empresa_id = empresa.id;
      }

      if (isOffline) {
        const localCliId = crypto.randomUUID();
        const localVehId = crypto.randomUUID();
        clientPayload.id = localCliId;
        vehiclePayload.id = localVehId;
        vehiclePayload.cliente_id = localCliId;

        await localDB.clientes.put({
          id: localCliId,
          empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
          nombre: clientPayload.nombre,
          telefono: clientPayload.telefono,
          updated_at: new Date().toISOString(),
        });

        await localDB.vehiculos.put({
          id: localVehId,
          cliente_id: localCliId,
          empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
          placas: vehiclePayload.placas || "S/P",
          marca: vehiclePayload.marca,
          modelo: vehiclePayload.modelo,
          anio: vehiclePayload.anio,
          updated_at: new Date().toISOString(),
        });

        await offlineSyncService.enqueueMutation({
          empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
          sucursal_id: formData.sucursal_id || sucursalActiva?.id,
          mutation_type: "CREAR_CLIENTE_EXPRESS",
          entity_id: localCliId,
          payload: { cliente: clientPayload, vehiculo: vehiclePayload },
        });

        targetVehicleId = localVehId;
      } else {
        const { data: newClient, error: clientErr } = await supabase
          .from("clientes")
          .insert(clientPayload)
          .select("id")
          .single();

        if (clientErr || !newClient) {
          setError(clientErr?.message || "Error al crear el cliente.");
          setLoading(false);
          return;
        }

        vehiclePayload.cliente_id = newClient.id;

        const { data: newVehicle, error: vehicleErr } = await supabase
          .from("vehiculos")
          .insert(vehiclePayload)
          .select("id")
          .single();

        if (vehicleErr || !newVehicle) {
          setError(vehicleErr?.message || "Error al registrar el vehículo.");
          setLoading(false);
          return;
        }

        targetVehicleId = newVehicle.id;
      }
    } else {
      if (!selectedClientId) {
        setError("Debes seleccionar un cliente registrado para crear la orden.");
        setLoading(false);
        return;
      }
      if (!targetVehicleId) {
        setError("Debes seleccionar un vehículo para crear la orden.");
        setLoading(false);
        return;
      }
    }

    // 3. Create Service Order
    const initialEstado = tipoRecepcion === "express" ? "En Rampa" : "Citas del Día";
    const initialChecklist = {
      tipo_recepcion: tipoRecepcion,
      dvi_omitido: tipoRecepcion === "express",
      fecha_ingreso: new Date().toISOString(),
    };

    const orderPayload: Record<string, any> = {
      vehiculo_id: targetVehicleId,
      sucursal_id: formData.sucursal_id || sucursalActiva?.id || sucursales[0]?.id || null,
      mecanico_id: formData.mecanico_id || null,
      bahia_rampa: formData.bahia_rampa || null,
      prioridad: formData.prioridad || "normal",
      nivel_gasolina: formData.nivel_gasolina,
      kilometraje_ingreso: kmIngreso,
      problema_reportado: formData.problema_reportado || formData.notas_recepcion || null,
      notas_recepcion: formData.notas_recepcion || formData.problema_reportado || null,
      checklist_recepcion: initialChecklist,
      estado: initialEstado,
      sub_estado: "Activa",
    };
    if (empresa?.id) {
      orderPayload.empresa_id = empresa.id;
    }

    if (isOffline) {
      const localOrderId = crypto.randomUUID();
      const offlineFolio = generateOfflineFolio("ORD");

      await localDB.ordenes_activas.put({
        id: localOrderId,
        empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
        sucursal_id: orderPayload.sucursal_id,
        folio: offlineFolio,
        cliente_nombre: isExpressMode ? expressClientName : (selectedClient?.nombre || "Cliente Mostrador"),
        cliente_telefono: isExpressMode ? expressClientPhone : (selectedClient?.telefono || null),
        vehiculo_resumen: isExpressMode ? `${expressVehicleMarca} ${expressVehicleModelo} ${expressVehiclePlacas || ""}`.trim() : "Vehículo en Taller",
        placas: isExpressMode ? expressVehiclePlacas : null,
        estado: initialEstado,
        total: 0,
        saldo_pendiente: 0,
        pagado: 0,
        notas: orderPayload.notas_recepcion,
        updated_at: new Date().toISOString(),
      });

      await offlineSyncService.enqueueMutation({
        empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
        sucursal_id: orderPayload.sucursal_id,
        mutation_type: "CREAR_ORDEN",
        entity_id: localOrderId,
        payload: {
          ...orderPayload,
          id: localOrderId,
        },
      });

      setLoading(false);
      onSuccess(localOrderId, tipoRecepcion);
      return;
    }

    const { data: createdOrder, error: dbError } = await supabase
      .from("ordenes_servicio")
      .insert(orderPayload)
      .select("id")
      .single();

    if (dbError || !createdOrder) {
      // Fallback si la conexión se cortó justo en el click de enviar
      if (dbError?.message?.includes("fetch") || !navigator.onLine) {
        const localOrderId = crypto.randomUUID();
        const offlineFolio = generateOfflineFolio("ORD");

        await localDB.ordenes_activas.put({
          id: localOrderId,
          empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
          sucursal_id: orderPayload.sucursal_id,
          folio: offlineFolio,
          cliente_nombre: isExpressMode ? expressClientName : (selectedClient?.nombre || "Cliente Mostrador"),
          cliente_telefono: isExpressMode ? expressClientPhone : (selectedClient?.telefono || null),
          vehiculo_resumen: isExpressMode ? `${expressVehicleMarca} ${expressVehicleModelo} ${expressVehiclePlacas || ""}`.trim() : "Vehículo en Taller",
          placas: isExpressMode ? expressVehiclePlacas : null,
          estado: initialEstado,
          total: 0,
          saldo_pendiente: 0,
          pagado: 0,
          notas: orderPayload.notas_recepcion,
          updated_at: new Date().toISOString(),
        });

        await offlineSyncService.enqueueMutation({
          empresa_id: empresa?.id || "b2ad09db-0a34-4876-9ca3-d584c40bd294",
          sucursal_id: orderPayload.sucursal_id,
          mutation_type: "CREAR_ORDEN",
          entity_id: localOrderId,
          payload: {
            ...orderPayload,
            id: localOrderId,
          },
        });

        setLoading(false);
        onSuccess(localOrderId, tipoRecepcion);
        return;
      }

      setLoading(false);
      setError(dbError?.message || "No se pudo crear la orden.");
      return;
    }

    // Update vehicle kilometraje_actual if greater
    if (kmIngreso > 0) {
      await supabase
        .from("vehiculos")
        .update({ kilometraje_actual: kmIngreso })
        .eq("id", targetVehicleId);
    }

    // Attach any selected deferred works to the new order
    if (selectedDeferredIds.length > 0) {
      const selectedItems = vehicleDeferredWorks.filter((d) =>
        selectedDeferredIds.includes(d.id)
      );
      const margenDefault = Number(empresa?.margen_refacciones_default ?? 35);

      for (const item of selectedItems) {
        const precioVenta = Number(item.costo_estimado || 1100);
        const costoUnit = Math.round((precioVenta / (1 + margenDefault / 100)) * 100) / 100;

        await supabase.from("orden_servicio_refacciones").insert({
          ...(empresa?.id ? { empresa_id: empresa.id } : {}),
          orden_servicio_id: createdOrder.id,
          nombre: item.concepto,
          numero_parte: "DIF-PEND",
          proveedor: "AutoZone Comercial",
          cantidad: 1,
          costo_unitario: costoUnit,
          precio_unitario: precioVenta,
          subtotal: precioVenta,
          estatus_aprobacion: "Pendiente",
        });

        await supabase
          .from("trabajos_diferidos")
          .update({ resuelto: true })
          .eq("id", item.id);
      }
    }

    setLoading(false);
    onSuccess(createdOrder.id, tipoRecepcion);
  };

  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const availableVehicles = selectedClient?.vehiculos || [];

  const inputClasses =
    "w-full text-xs font-semibold border border-slate-300 rounded-md p-2 bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600 shadow-2xs";
  const labelClasses = "block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1";

  if (fetchingData) {
    return (
      <div className="p-10 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="animate-spin text-blue-600" size={28} />
        <span className="text-xs font-semibold">Cargando catálogo y clientes...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[85vh] overflow-y-auto dense-scrollbar">
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-md font-semibold">
          {error}
        </div>
      )}

      {/* Modalidad de Entrada: Express vs Inspección Completa */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-1.5 bg-slate-100/90 rounded-lg border border-slate-200">
        <div className="inline-flex rounded-md p-0.5 bg-slate-200/80">
          <button
            type="button"
            onClick={() => handleSelectTipoRecepcion("express")}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              tipoRecepcion === "express"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Servicio Express
          </button>
          <button
            type="button"
            onClick={() => handleSelectTipoRecepcion("inspeccion")}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              tipoRecepcion === "inspeccion"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Inspección Completa
          </button>
        </div>
        <span className="text-[11px] text-slate-500 font-medium px-1">
          {tipoRecepcion === "express" ? "Atención directa en rampa sin DVI" : "Recepción formal con DVI"}
        </span>
      </div>

      {/* Selector de Cliente: Registrado vs Nuevo */}
      <div className="flex items-center justify-between px-1 text-xs text-slate-600">
        <span className="font-medium">
          {isExpressMode ? "Registro de cliente nuevo en mostrador" : "Cliente registrado en sistema"}
        </span>
        <button
          type="button"
          onClick={() => {
            setIsExpressMode(!isExpressMode);
            setError("");
          }}
          className="text-slate-700 hover:text-slate-900 underline font-semibold cursor-pointer"
        >
          {isExpressMode ? "Buscar cliente registrado" : "Registrar cliente nuevo"}
        </button>
      </div>

      {/* Branch Selection if multiple */}
      {sucursales.length > 1 && (
        <div>
          <label className={labelClasses}>Sucursal de Atención</label>
          <CustomSelect
            value={formData.sucursal_id}
            onChange={(val) =>
              handleChange({
                target: { name: "sucursal_id", value: val },
              } as any)
            }
            options={sucursales.map((s) => ({
              value: s.id,
              label: `${s.nombre} (${s.codigo})`,
              icon: <Building2 size={13} className="text-blue-600" />,
            }))}
            placeholder="Seleccionar sucursal..."
            variant="default"
            className="w-full"
            triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
          />
        </div>
      )}

      {/* SECTION 1: Client & Vehicle Identification */}
      {isExpressMode ? (
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <User size={14} className="text-slate-600" /> Datos del Nuevo Cliente y Unidad en Patio
            </h3>
            <button
              type="button"
              onClick={() => {
                setExpressClientName("Público General");
                setExpressClientPhone("0000000000");
                setExpressVehicleMarca("Mostrador");
                setExpressVehicleModelo("Venta Rápida");
                setExpressVehiclePlacas("MOSTRADOR");
              }}
              className="text-[10px] text-slate-400 hover:text-slate-600 underline font-normal transition-colors cursor-pointer"
            >
              Llenar como Público General (Venta Mostrador)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClasses}>Nombre Completo del Titular *</label>
              <input
                type="text"
                required={isExpressMode}
                value={expressClientName}
                onChange={(e) => setExpressClientName(e.target.value)}
                placeholder="Ej. Roberto Sánchez Martínez"
                className={inputClasses}
              />
            </div>
            <div>
              <label className={labelClasses}>WhatsApp / Teléfono Celular *</label>
              <input
                type="tel"
                required={isExpressMode}
                value={expressClientPhone}
                onChange={(e) => setExpressClientPhone(e.target.value)}
                placeholder="Ej. 81 1234 5678"
                className={inputClasses}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className={labelClasses}>Marca *</label>
              <input
                type="text"
                required={isExpressMode}
                value={expressVehicleMarca}
                onChange={(e) => setExpressVehicleMarca(e.target.value)}
                placeholder="Ej. Nissan"
                className={inputClasses}
              />
            </div>
            <div>
              <label className={labelClasses}>Modelo *</label>
              <input
                type="text"
                required={isExpressMode}
                value={expressVehicleModelo}
                onChange={(e) => setExpressVehicleModelo(e.target.value)}
                placeholder="Ej. Versa Sense"
                className={inputClasses}
              />
            </div>
            <div>
              <label className={labelClasses}>Placas</label>
              <input
                type="text"
                value={expressVehiclePlacas}
                onChange={(e) => setExpressVehiclePlacas(e.target.value)}
                placeholder="Ej. STN-492-B"
                className={`${inputClasses} font-mono uppercase`}
              />
            </div>
            <div>
              <label className={labelClasses}>Año</label>
              <input
                type="number"
                value={expressVehicleAnio}
                onChange={(e) => setExpressVehicleAnio(e.target.value)}
                placeholder="2022"
                className={inputClasses}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-1.5 flex items-center gap-1.5">
            <User size={14} className="text-blue-600" /> 1. Cliente y Unidad Registrada
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Cliente Titular
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickCreateClient((v) => !v);
                    setShowQuickCreateVehicle(false);
                    setQuickClientError("");
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                >
                  <Plus size={12} /> Nuevo cliente
                </button>
              </div>
              <Combobox
                value={selectedClientId}
                onChange={(cid) => {
                  setSelectedClientId(cid);
                  setShowQuickCreateVehicle(false);
                  setError("");
                  const cl = clients.find((c) => c.id === cid);
                  if (cl?.vehiculos?.length === 1) {
                    setSelectedVehicleId(cl.vehiculos[0].id);
                    if (cl.vehiculos[0].kilometraje_actual) {
                      setFormData((prev) => ({
                        ...prev,
                        kilometraje_ingreso: String(cl.vehiculos[0].kilometraje_actual),
                      }));
                    }
                  } else {
                    setSelectedVehicleId("");
                  }
                }}
                options={clients.map((c) => {
                  const vehText = (c.vehiculos || [])
                    .map((v) => `${v.marca} ${v.modelo} ${v.placas || ""}`)
                    .join(" ");
                  return {
                    value: c.id,
                    label: c.nombre,
                    description: `${c.vehiculos?.length || 0} auto${(c.vehiculos?.length || 0) === 1 ? "" : "s"}${
                      c.telefono ? ` · ${c.telefono}` : ""
                    }${c.empresa ? ` · ${c.empresa}` : ""}`,
                    keywords: `${c.telefono || ""} ${c.empresa || ""} ${c.rfc || ""} ${vehText}`,
                    icon: <User size={13} className="text-blue-600" />,
                  };
                })}
                placeholder="Buscar o seleccionar cliente..."
                searchPlaceholder="Buscar por nombre, teléfono, placas o empresa..."
                emptyMessage="No se encontraron clientes"
                variant="default"
                className="w-full"
                triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
                actionFooter={
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickCreateClient(true);
                      setShowQuickCreateVehicle(false);
                      setQuickClientError("");
                    }}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs transition-colors cursor-pointer"
                  >
                    <Plus size={13} /> Crear cliente nuevo
                  </button>
                }
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Vehículo a Ingresar
                </label>
                {selectedClientId && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickCreateVehicle((v) => !v);
                      setShowQuickCreateClient(false);
                      setQuickVehicleError("");
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                  >
                    <Plus size={12} /> Nuevo auto
                  </button>
                )}
              </div>
              <Combobox
                disabled={!selectedClientId || availableVehicles.length === 0}
                value={selectedVehicleId}
                onChange={(vid) => {
                  setSelectedVehicleId(vid);
                  setError("");
                  const veh = availableVehicles.find((v) => v.id === vid);
                  if (veh?.kilometraje_actual) {
                    setFormData((prev) => ({
                      ...prev,
                      kilometraje_ingreso: String(veh.kilometraje_actual),
                    }));
                  }
                }}
                options={availableVehicles.map((v) => ({
                  value: v.id,
                  label: `${v.marca} ${v.modelo}${v.anio ? ` (${v.anio})` : ""}${
                    v.placas ? ` [${v.placas}]` : ""
                  }`,
                  description: v.vin ? `VIN: ${v.vin}` : v.placas ? `Placas: ${v.placas}` : undefined,
                  keywords: `${v.marca} ${v.modelo} ${v.anio || ""} ${v.placas || ""} ${v.vin || ""}`,
                  icon: <Car size={13} className="text-slate-600" />,
                }))}
                placeholder={
                  !selectedClientId
                    ? "Primero selecciona un cliente"
                    : availableVehicles.length === 0
                    ? "Cliente sin vehículos — usa + Nuevo auto"
                    : "Selecciona un vehículo..."
                }
                searchPlaceholder="Buscar por marca, modelo, año o placas..."
                emptyMessage="Sin vehículos coincidentes"
                variant="default"
                className="w-full"
                triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
                actionFooter={
                  selectedClientId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickCreateVehicle(true);
                        setShowQuickCreateClient(false);
                        setQuickVehicleError("");
                      }}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs transition-colors cursor-pointer"
                    >
                      <Plus size={13} /> Crear auto nuevo para este cliente
                    </button>
                  ) : undefined
                }
              />
            </div>
          </div>

          {/* Panel inline de Alta Rápida de Cliente */}
          {showQuickCreateClient && (
            <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                  <User size={14} className="text-blue-600" /> Alta Rápida de Cliente
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickCreateClient(false)}
                  className="text-slate-500 hover:text-slate-800 p-1 rounded cursor-pointer"
                  aria-label="Cerrar alta de cliente"
                >
                  <X size={14} />
                </button>
              </div>
              {quickClientError && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  {quickClientError}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className={labelClasses}>Nombre completo *</label>
                  <input
                    type="text"
                    value={quickClientForm.nombre}
                    onChange={(e) =>
                      setQuickClientForm((prev) => ({ ...prev, nombre: e.target.value }))
                    }
                    placeholder="Ej. Roberto Sánchez"
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Teléfono *</label>
                  <input
                    type="tel"
                    value={quickClientForm.telefono}
                    onChange={(e) =>
                      setQuickClientForm((prev) => ({ ...prev, telefono: e.target.value }))
                    }
                    placeholder="Ej. 6671234567"
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Empresa / Flotilla (Opc.)</label>
                  <input
                    type="text"
                    value={quickClientForm.empresa}
                    onChange={(e) =>
                      setQuickClientForm((prev) => ({ ...prev, empresa: e.target.value }))
                    }
                    placeholder="Opcional"
                    className={inputClasses}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickCreateClient(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={quickClientSaving}
                  onClick={handleQuickCreateClient}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {quickClientSaving && <Loader2 size={13} className="animate-spin" />}
                  Guardar Cliente
                </button>
              </div>
            </div>
          )}

          {/* Panel inline de Alta Rápida de Vehículo */}
          {showQuickCreateVehicle && selectedClientId && (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                  <Car size={14} className="text-emerald-600" />
                  Nuevo Vehículo para {selectedClient?.nombre}
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickCreateVehicle(false)}
                  className="text-slate-500 hover:text-slate-800 p-1 rounded cursor-pointer"
                  aria-label="Cerrar alta de vehículo"
                >
                  <X size={14} />
                </button>
              </div>
              {quickVehicleError && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  {quickVehicleError}
                </p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <label className={labelClasses}>Marca *</label>
                  <input
                    type="text"
                    value={quickVehicleForm.marca}
                    onChange={(e) =>
                      setQuickVehicleForm((prev) => ({
                        ...prev,
                        marca: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="NISSAN"
                    className={`${inputClasses} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Modelo *</label>
                  <input
                    type="text"
                    value={quickVehicleForm.modelo}
                    onChange={(e) =>
                      setQuickVehicleForm((prev) => ({
                        ...prev,
                        modelo: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="VERSA"
                    className={`${inputClasses} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Año</label>
                  <input
                    type="number"
                    value={quickVehicleForm.anio}
                    onChange={(e) =>
                      setQuickVehicleForm((prev) => ({ ...prev, anio: e.target.value }))
                    }
                    placeholder="2022"
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Placas (Opc.)</label>
                  <input
                    type="text"
                    value={quickVehicleForm.placas}
                    onChange={(e) =>
                      setQuickVehicleForm((prev) => ({
                        ...prev,
                        placas: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="VJS-123"
                    className={`${inputClasses} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Km actual</label>
                  <input
                    type="number"
                    value={quickVehicleForm.kilometraje_actual}
                    onChange={(e) =>
                      setQuickVehicleForm((prev) => ({
                        ...prev,
                        kilometraje_actual: e.target.value,
                      }))
                    }
                    placeholder="45000"
                    className={inputClasses}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickCreateVehicle(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={quickVehicleSaving}
                  onClick={handleQuickCreateVehicle}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {quickVehicleSaving && <Loader2 size={13} className="animate-spin" />}
                  Guardar Auto
                </button>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-0.5">
            <button
              type="button"
              onClick={() => {
                setIsExpressMode(true);
                setExpressClientName("Público General");
                setExpressClientPhone("0000000000");
                setExpressVehicleMarca("Mostrador");
                setExpressVehicleModelo("Venta Rápida");
                setExpressVehiclePlacas("MOSTRADOR");
              }}
              className="text-[11px] text-slate-400 hover:text-slate-600 underline cursor-pointer"
            >
              Venta mostrador a público general
            </button>
          </div>

          {/* Active Deferred Works Alert inside New Order Form */}
          {vehicleDeferredWorks.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-md p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-amber-950 flex items-center gap-1.5">
                  <AlertTriangle size={14} className="text-amber-600" />
                  Este vehículo tiene {vehicleDeferredWorks.length} trabajo(s) diferido(s) de visitas anteriores
                </span>
                <span className="text-[10px] font-semibold text-amber-800">
                  Marca para incluir en la orden
                </span>
              </div>
              <div className="space-y-1.5">
                {vehicleDeferredWorks.map((dif) => {
                  const isChecked = selectedDeferredIds.includes(dif.id);
                  return (
                    <label
                      key={dif.id}
                      className={`flex items-center justify-between p-2 rounded border text-xs cursor-pointer transition-colors ${
                        isChecked
                          ? "bg-white border-amber-500 shadow-2xs"
                          : "bg-white/60 border-amber-200 hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleDeferredSelection(dif.id)}
                          className="w-4 h-4 text-blue-600 rounded border-slate-300"
                        />
                        <span className="font-semibold text-slate-800">{dif.concepto}</span>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums">
                        ${Number(dif.costo_estimado || 0).toLocaleString("es-MX")}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: Operation & Bay Assignment */}
      <div className="space-y-3 pt-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-1.5 flex items-center gap-1.5">
          <Wrench size={14} className="text-blue-600" /> 2. Asignación y Operación
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelClasses}>Bahía / Estación de Trabajo</label>
            <CustomSelect
              value={formData.bahia_rampa}
              onChange={(val) =>
                setFormData((prev) => ({ ...prev, bahia_rampa: val }))
              }
              options={[
                { value: "", label: "Sin Asignar (A definir en piso)" },
                ...estaciones.map((b) => ({
                  value: b,
                  label: b,
                })),
              ]}
              variant="default"
              className="w-full"
              triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
            />
          </div>

          <div>
            <label className={labelClasses}>Técnico Mecánico</label>
            <Combobox
              value={formData.mecanico_id}
              onChange={(val) =>
                setFormData((prev) => ({ ...prev, mecanico_id: val }))
              }
              options={[
                { value: "", label: "(Sin asignar en recepción)" },
                ...mechanics.map((m) => ({
                  value: m.id,
                  label: m.nombre,
                  description: m.especialidad || undefined,
                  keywords: `${m.nombre} ${m.especialidad || ""}`,
                  icon: <Wrench size={12} className="text-blue-600" />,
                })),
              ]}
              placeholder="Asignar técnico..."
              searchPlaceholder="Buscar mecánico..."
              variant="default"
              className="w-full"
              triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
            />
          </div>

          <div>
            <label className={labelClasses}>Prioridad</label>
            <CustomSelect
              value={formData.prioridad}
              onChange={(val) =>
                setFormData((prev) => ({ ...prev, prioridad: val }))
              }
              options={[
                { value: "normal", label: "Normal", dotColor: "bg-slate-400" },
                { value: "urgente", label: "Urgente (Espera en Sala)", dotColor: "bg-rose-500" },
                { value: "flotilla", label: "Flotilla Comercial", dotColor: "bg-blue-600" },
              ]}
              variant="default"
              className="w-full"
              triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClasses}>Kilometraje de Entrada</label>
            <input
              type="number"
              name="kilometraje_ingreso"
              value={formData.kilometraje_ingreso}
              onChange={handleChange}
              placeholder="Ej. 68500"
              className={inputClasses}
            />
          </div>

          <div>
            <label className={labelClasses}>Nivel de Gasolina</label>
            <CustomSelect
              value={formData.nivel_gasolina}
              onChange={(val) =>
                setFormData((prev) => ({ ...prev, nivel_gasolina: val }))
              }
              options={[
                { value: "Reserva", label: "Reserva (E)", dotColor: "bg-rose-500" },
                { value: "1/4", label: "1/4 de Tanque", dotColor: "bg-amber-500" },
                { value: "1/2", label: "1/2 de Tanque", dotColor: "bg-blue-500" },
                { value: "3/4", label: "3/4 de Tanque", dotColor: "bg-emerald-500" },
                { value: "Lleno", label: "Tanque Lleno (F)", dotColor: "bg-emerald-600" },
              ]}
              variant="default"
              className="w-full"
              triggerClassName="h-9 text-xs font-semibold rounded-md border-slate-300"
            />
          </div>
        </div>

        <div>
          <label className={labelClasses}>Motivo de Ingreso / Falla Reportada por el Cliente *</label>
          <textarea
            required
            name="problema_reportado"
            rows={2}
            value={formData.problema_reportado}
            onChange={handleChange}
            placeholder="Ej. Ruido al frenar en frío y testigo de Check Engine encendido..."
            className={`${inputClasses} resize-none`}
          />
        </div>
      </div>

      {/* Buttons */}
      <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="px-4 py-2 rounded-md border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={loading}
          style={{ backgroundColor: empresa?.color_primario || "#0284c7" }}
          className="px-5 py-2 rounded-md text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="animate-spin" size={14} /> Creando Orden...
            </>
          ) : (
            <>
              <Sparkles size={14} /> Crear Orden de Servicio
            </>
          )}
        </button>
      </div>
    </form>
  );
}
