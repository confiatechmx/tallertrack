'use client';

import React, { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useTenant } from '@/context/TenantContext';
import { X, UserPlus, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface ModalAltaExpressProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (clientId: string, vehicleId: string) => void;
}

export default function ModalAltaExpress({ isOpen, onClose, onSuccess }: ModalAltaExpressProps) {
  const { empresa } = useTenant();
  const [loading, setLoading] = useState(false);

  // Form states
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');

  const [placas, setPlacas] = useState('');
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('');
  const [anio, setAnio] = useState<number | string>('');
  const [kilometraje, setKilometraje] = useState<number | string>(50000);

  if (!isOpen) return null;

  // Phone number sanitation matching Culiacan/Mexico requirements
  const sanitizePhone = (phoneStr: string) => {
    const numbersOnly = phoneStr.replace(/[^\d]/g, '');
    
    // If it's a standard 10-digit mobile number, prepend Mexican country code +52
    if (numbersOnly.length === 10) {
      return `+52${numbersOnly}`;
    }
    // If it already contains country code (12 digits starting with 52)
    if (numbersOnly.startsWith('52') && numbersOnly.length === 12) {
      return `+${numbersOnly}`;
    }
    // For other cases, return with leading +
    return numbersOnly ? `+${numbersOnly}` : '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const cleanPhone = sanitizePhone(telefono);
      if (!cleanPhone) {
        toast.error('Por favor introduce un teléfono válido.');
        setLoading(false);
        return;
      }

      const supabase = createClient();

      const clientPayload: Record<string, any> = {
        nombre: nombre.trim(),
        telefono: cleanPhone,
        correo: correo.trim() || null,
      };
      if (empresa?.id) {
        clientPayload.empresa_id = empresa.id;
      }

      // 1. Create client in Supabase
      const { data: client, error: cErr } = await supabase
        .from('clientes')
        .insert(clientPayload)
        .select()
        .single();

      if (cErr) throw cErr;

      const cleanPlacas = placas.toUpperCase().trim();
      const vehiclePayload: Record<string, any> = {
        cliente_id: client.id,
        marca: marca.trim(),
        modelo: modelo.trim(),
        anio: anio ? Number(anio) : null,
        placas: cleanPlacas && cleanPlacas !== 'MOSTRADOR' ? cleanPlacas : null,
        kilometraje_actual: Number(kilometraje) || 0,
        presion_delantera_psi: 32,
        presion_trasera_psi: 32,
        medida_oem: '205/55 R16',
      };
      if (empresa?.id) {
        vehiclePayload.empresa_id = empresa.id;
      }

      // 2. Create vehicle linked to client
      const { data: vehicle, error: vErr } = await supabase
        .from('vehiculos')
        .insert(vehiclePayload)
        .select()
        .single();

      if (vErr) throw vErr;

      // 3. Trigger success and pass IDs back
      onSuccess(client.id, vehicle.id);
      onClose();
    } catch (err: any) {
      console.error('Error in ModalAltaExpress:', err);
      toast.error(`Error al registrar cliente y vehículo: ${err.message || 'Error desconocido'}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl relative animate-in fade-in zoom-in-95 duration-200 flex flex-col gap-5 font-sans text-sm text-slate-900 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar modal"
          className="absolute right-3 top-3 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3 pr-10">
          <UserPlus className="w-5 h-5 text-primary shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider font-mono">
            Alta Express: Cliente y Vehículo
          </h3>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          {/* Seccion Cliente */}
          <div className="flex flex-col gap-3">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-widest font-mono">
              Datos del Cliente
            </span>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                Nombre Completo *
              </label>
              <input
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Juan Francisco Pérez"
                className="w-full min-h-[48px] bg-white border border-slate-200 rounded-lg px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  Teléfono (WhatsApp) *
                </label>
                <input
                  type="tel"
                  required
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="Ej. 6671234567"
                  className="w-full min-h-[48px] bg-white border border-slate-200 rounded-lg px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  Correo (Opcional)
                </label>
                <input
                  type="email"
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  placeholder="juan@email.com"
                  className="w-full min-h-[48px] bg-white border border-slate-200 rounded-lg px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>
            </div>
          </div>

          {/* Seccion Vehiculo */}
          <div className="flex flex-col gap-3 pt-3 border-t border-dashed border-slate-200">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-widest font-mono">
              Datos del Vehículo
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  Placas (MX) *
                </label>
                <input
                  type="text"
                  required
                  value={placas}
                  onChange={(e) => setPlacas(e.target.value)}
                  placeholder="Ej. VJS-456-A"
                  className="w-full min-h-[48px] bg-white border border-slate-200 rounded-lg px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono uppercase"
                />
              </div>

              <div className="flex flex-col gap-1 sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  Marca *
                </label>
                <input
                  type="text"
                  required
                  value={marca}
                  onChange={(e) => setMarca(e.target.value)}
                  placeholder="Ej. Toyota"
                  className="w-full min-h-[48px] bg-white border border-slate-200 rounded-lg px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1 sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  Modelo *
                </label>
                <input
                  type="text"
                  required
                  value={modelo}
                  onChange={(e) => setModelo(e.target.value)}
                  placeholder="Ej. Hilux"
                  className="w-full min-h-[48px] bg-white border border-slate-200 rounded-lg px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  Año
                </label>
                <input
                  type="number"
                  value={anio}
                  onChange={(e) => setAnio(e.target.value === "" ? "" : parseInt(e.target.value) || "")}
                  placeholder="Ej. 2020"
                  className="w-full min-h-[48px] bg-white border border-slate-200 rounded-lg px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                Kilometraje de Ingreso *
              </label>
              <input
                type="number"
                required
                min={0}
                value={kilometraje}
                onChange={(e) => setKilometraje(e.target.value === "" ? "" : parseInt(e.target.value) || 0)}
                className="w-full min-h-[48px] bg-white border border-slate-200 rounded-lg px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
              />
            </div>
          </div>

          {/* Acciones */}
          <div className="flex items-center gap-3 pt-4 border-t border-slate-200 mt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[48px] px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 min-h-[48px] px-4 text-sm font-semibold text-white bg-primary border border-primary hover:opacity-95 disabled:opacity-60 rounded-lg cursor-pointer flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4 text-white" />
              )}
              <span>Guardar y Asignar</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
