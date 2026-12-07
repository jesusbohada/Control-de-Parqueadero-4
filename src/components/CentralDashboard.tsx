import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Server,
  Building2,
  Radio,
  Activity,
  Cpu,
  HardDrive,
  RefreshCw,
  MapPin,
  Search,
  ExternalLink,
  ShieldCheck,
  Car,
  DollarSign,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Play,
  Pause,
  TrendingUp,
  X
} from 'lucide-react';
import { BranchLocation, SystemUser } from '../types';
import { 
  fetchBranchesTelemetry, 
  pingBranchesFromCentral, 
  pingSingleBranchFromCentral 
} from '../services/centralSyncService';
import { formatCurrency } from '../utils/billing';
import { playSound } from '../utils/audio';
import { openWithSso } from '../utils/sso';

export interface CentralDashboardProps {
  branches?: BranchLocation[];
  onSelectBranch?: (branch: BranchLocation) => void;
  onRefresh?: () => Promise<void> | void;
  isDarkMode?: boolean;
  embedded?: boolean;
  onClose?: () => void;
  currentUser?: SystemUser;
}

// Bounding box geográfico de Colombia aproximado para proyección relativa
const MAP_BOUNDS = {
  minLat: 0.5,   // Sur (Amazonas / Nariño)
  maxLat: 12.8,  // Norte (La Guajira / Caribe)
  minLng: -79.2, // Oeste (Pacífico / Chocó)
  maxLng: -67.0, // Este (Guainía / Vichada)
};

// Coordenadas por defecto para ciudades clave si no vienen en la sucursal
const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  'Bogotá D.C.': { lat: 4.6560, lng: -74.0596 },
  'Bogota': { lat: 4.6560, lng: -74.0596 },
  'Medellín': { lat: 6.2442, lng: -75.5812 },
  'Medellin': { lat: 6.2442, lng: -75.5812 },
  'Cali': { lat: 3.4516, lng: -76.5320 },
  'Barranquilla': { lat: 10.9685, lng: -74.7813 },
  'Bucaramanga': { lat: 7.1254, lng: -73.1198 },
  'Cúcuta': { lat: 7.8939, lng: -72.5078 },
  'Cucuta': { lat: 7.8939, lng: -72.5078 },
  'Cartagena': { lat: 10.3910, lng: -75.4794 },
  'Pereira': { lat: 4.8133, lng: -75.6961 },
  'Manizales': { lat: 5.0689, lng: -75.5174 },
  'Ibagué': { lat: 4.4389, lng: -75.2322 },
  'Santa Marta': { lat: 11.2408, lng: -74.1990 }
};

export const CentralDashboard: React.FC<CentralDashboardProps> = ({
  branches: initialBranches,
  onSelectBranch,
  onRefresh,
  isDarkMode = true,
  embedded = false,
  onClose,
  currentUser
}) => {
  const [branchesList, setBranchesList] = useState<BranchLocation[]>(() => initialBranches || []);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'warning' | 'offline'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [mapZoom, setMapZoom] = useState<number>(1);
  const [showNetworkLinks, setShowNetworkLinks] = useState(true);
  const [activeMetricView, setActiveMetricView] = useState<'occupancy' | 'latency' | 'load'>('latency');
  const [pingStatusBanner, setPingStatusBanner] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);
  const [testingSingleBranchId, setTestingSingleBranchId] = useState<string | null>(null);

  // Actualizar si cambia la prop externa
  useEffect(() => {
    if (initialBranches && initialBranches.length > 0) {
      setBranchesList(initialBranches);
    }
  }, [initialBranches]);

  // Carga periódica de telemetría en tiempo real
  const loadTelemetry = useCallback(async (isManual = false) => {
    if (isManual) setIsRefreshing(true);
    try {
      if (onRefresh) {
        await onRefresh();
      }
      const telemetry = await fetchBranchesTelemetry();
      if (telemetry && telemetry.length > 0) {
        setBranchesList(telemetry);
        setLastUpdated(new Date());
      }
    } catch (err) {
      console.warn('[CentralDashboard] Error refrescando telemetría:', err);
    } finally {
      if (isManual) {
        setTimeout(() => setIsRefreshing(false), 300);
      }
    }
  }, [onRefresh]);

  // Sondeo / Ping activo real a todas las sedes desde el Servidor Central
  const handlePingAllBranches = useCallback(async () => {
    setIsRefreshing(true);
    playSound('beep');
    try {
      const result = await pingBranchesFromCentral();
      if (result.branches && result.branches.length > 0) {
        setBranchesList(result.branches);
        setLastUpdated(new Date());
      }
      if (onRefresh) {
        await onRefresh();
      }
      playSound('success');
      const { online, total, avgLatency } = result.summary;
      setPingStatusBanner({
        type: online > 0 ? 'success' : 'error',
        message: `📡 Ping a sedes finalizado: ${online}/${total} sedes en línea (Latencia media: ${avgLatency} ms RTT)`
      });
      setTimeout(() => setPingStatusBanner(null), 6000);
    } catch (err: any) {
      console.warn('[CentralDashboard] Error en ping central:', err);
      setPingStatusBanner({
        type: 'error',
        message: 'No fue posible completar el sondeo de red'
      });
      setTimeout(() => setPingStatusBanner(null), 4000);
    } finally {
      setIsRefreshing(false);
    }
  }, [onRefresh]);

  // Sondeo / Ping individual a una sede específica
  const handlePingSingleBranch = useCallback(async (branch: BranchLocation) => {
    setTestingSingleBranchId(branch.id);
    playSound('beep');
    try {
      const host = branch.domain || branch.ddnsDomain || branch.reportedPublicIp || branch.publicIp || branch.ipAddress;
      const res = await pingSingleBranchFromCentral(branch.id, host, branch.port || 3000);
      
      setBranchesList(prev => prev.map(b => {
        if (b.id === branch.id) {
          return {
            ...b,
            status: res.online ? 'online' : 'offline',
            latencyMs: res.online ? res.latencyMs : undefined,
            pingMethod: res.method,
            pingDetails: res.details,
            lastPingAt: new Date().toISOString()
          };
        }
        return b;
      }));

      if (res.online) {
        playSound('success');
        setPingStatusBanner({
          type: 'success',
          message: `📡 Ping exitoso a ${branch.name} (${res.latencyMs} ms RTT vía ${res.method.toUpperCase()})`
        });
      } else {
        playSound('alert');
        setPingStatusBanner({
          type: 'error',
          message: `⚠️ ${branch.name} no respondió al ping: ${res.details || 'Inalcanzable'}`
        });
      }
      setTimeout(() => setPingStatusBanner(null), 5000);
    } catch (e) {
      console.warn('Error pinging single branch:', e);
    } finally {
      setTestingSingleBranchId(null);
    }
  }, []);

  // Polling automático cada 8 segundos
  useEffect(() => {
    loadTelemetry();
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      loadTelemetry(false);
    }, 8000);
    return () => clearInterval(interval);
  }, [autoRefresh, loadTelemetry]);

  // Calcular coordenadas normalizadas en el mapa SVG (porcentajes de 0 a 100)
  const getCoordinatesForBranch = useCallback((branch: BranchLocation) => {
    let lat = branch.lat;
    let lng = branch.lng;

    if (lat === undefined || lng === undefined) {
      const cityKey = Object.keys(CITY_COORDS).find(k => 
        branch.city?.toLowerCase().includes(k.toLowerCase()) || 
        branch.name?.toLowerCase().includes(k.toLowerCase())
      );
      if (cityKey) {
        lat = CITY_COORDS[cityKey].lat;
        lng = CITY_COORDS[cityKey].lng;
      } else {
        // Fallback en la zona central
        lat = 4.7;
        lng = -74.1;
      }
    }

    // Normalización matemática de coordenadas geográficas al viewport SVG
    const x = ((lng - MAP_BOUNDS.minLng) / (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng)) * 100;
    const y = ((MAP_BOUNDS.maxLat - lat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat)) * 100;

    return {
      x: Math.max(8, Math.min(92, x)),
      y: Math.max(8, Math.min(92, y)),
      lat,
      lng
    };
  }, []);

  // Sucursal principal o centro de datos (nodo matriz)
  const mainBranch = useMemo(() => {
    return branchesList.find(b => b.isCurrentBranch || b.code === 'SUC-001') || branchesList[0];
  }, [branchesList]);

  // Sucursal seleccionada actual
  const selectedBranch = useMemo(() => {
    if (!selectedBranchId) return mainBranch;
    return branchesList.find(b => b.id === selectedBranchId) || mainBranch;
  }, [branchesList, selectedBranchId, mainBranch]);

  // Filtrado de sucursales
  const filteredBranches = useMemo(() => {
    return branchesList.filter(b => {
      const matchesStatus = statusFilter === 'all' || b.status === statusFilter;
      const term = searchTerm.toLowerCase().trim();
      const matchesSearch = !term || 
        b.name.toLowerCase().includes(term) ||
        b.code.toLowerCase().includes(term) ||
        b.city.toLowerCase().includes(term) ||
        b.address.toLowerCase().includes(term);
      return matchesStatus && matchesSearch;
    });
  }, [branchesList, statusFilter, searchTerm]);

  // Cálculos estadísticos globales
  const stats = useMemo(() => {
    const total = branchesList.length;
    const online = branchesList.filter(b => b.status === 'online').length;
    const warning = branchesList.filter(b => b.status === 'warning').length;
    const offline = branchesList.filter(b => b.status === 'offline').length;

    const totalSpots = branchesList.reduce((acc, b) => acc + (b.totalSpots || 0), 0);
    const occupiedSpots = branchesList.reduce((acc, b) => acc + (b.occupiedSpots || 0), 0);
    const occupancyRate = totalSpots > 0 ? (occupiedSpots / totalSpots) * 100 : 0;

    const totalRevenue = branchesList.reduce((acc, b) => acc + (b.todayRevenue || 0), 0);
    const totalVehicles = branchesList.reduce((acc, b) => acc + (b.todayVehicles || 0), 0);

    const validLatencies = branchesList
      .filter(b => b.status === 'online' && typeof b.latencyMs === 'number')
      .map(b => b.latencyMs as number);
    
    const avgLatency = validLatencies.length > 0 
      ? Math.round(validLatencies.reduce((a, c) => a + c, 0) / validLatencies.length) 
      : 24;

    const validLoads = branchesList
      .filter(b => typeof b.systemLoad === 'number')
      .map(b => b.systemLoad as number);

    const avgSystemLoad = validLoads.length > 0
      ? Math.round(validLoads.reduce((a, c) => a + c, 0) / validLoads.length)
      : 35;

    return {
      total,
      online,
      warning,
      offline,
      totalSpots,
      occupiedSpots,
      occupancyRate,
      totalRevenue,
      totalVehicles,
      avgLatency,
      avgSystemLoad
    };
  }, [branchesList]);

  // Helper para color y texto de latencia
  const getLatencyMeta = (latency?: number) => {
    if (latency === undefined) return { label: 'N/A', color: 'text-slate-400', bg: 'bg-slate-500/10', border: 'border-slate-500/20' };
    if (latency < 50) return { label: 'Óptima', color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/30' };
    if (latency < 140) return { label: 'Moderada', color: 'text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/30' };
    return { label: 'Elevada', color: 'text-red-400', bg: 'bg-red-500/10', border: 'border-red-500/30' };
  };

  // Helper para color de carga de sistema
  const getLoadMeta = (load?: number) => {
    if (load === undefined) return { label: 'N/A', color: 'text-slate-400', bg: 'bg-slate-500/10' };
    if (load < 50) return { label: 'Baja', color: 'text-emerald-400', bg: 'bg-emerald-500/10' };
    if (load < 80) return { label: 'Media', color: 'text-amber-400', bg: 'bg-amber-500/10' };
    return { label: 'Alta', color: 'text-red-400', bg: 'bg-red-500/10' };
  };

  const handleSelect = (branch: BranchLocation) => {
    setSelectedBranchId(branch.id);
    playSound('beep');
    if (onSelectBranch) {
      onSelectBranch(branch);
    }
  };

  return (
    <div className={`wz-surface flex flex-col h-full w-full bg-slate-950 text-slate-100 rounded-[22px] overflow-hidden border border-white/[0.07] shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] relative ${embedded ? 'min-h-[700px]' : 'min-h-[820px]'}`}>
      {/* 1. Header Ejecutivo y Barra de Acciones */}
      <header className="px-4 md:px-6 pt-5 pb-4 bg-slate-900 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-slate-700 to-slate-800 text-white">
            <Radio className="w-6 h-6 motion-safe:animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <span>Central Telemetry & Operations Dashboard</span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 font-semibold">
                  En Vivo
                </span>
              </h2>
            </div>
            <p className="text-[13px] text-slate-400 flex items-center gap-2 mt-0.5">
              <span>Monitoreo telemático de red satelital y enlaces de sucursales</span>
              <span className="text-slate-600">•</span>
              <span className="tabular-nums text-[13px] text-slate-400">
                Última señal: {lastUpdated.toLocaleTimeString()}
              </span>
            </p>
          </div>
        </div>

        {/* Acciones del Header */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Toggle Auto-Refresh */}
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold transition flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
              autoRefresh 
                ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/40' 
                : 'bg-slate-900 text-slate-300 border border-slate-700 hover:bg-slate-800'
            }`}
            title={autoRefresh ? 'Pausar actualización continua' : 'Activar actualización continua (8s)'}
          >
            {autoRefresh ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{autoRefresh ? 'Auto-Sync (8s)' : 'Pausado'}</span>
          </button>

          {/* Botón de Refresco y Ping Manual */}
          <button
            type="button"
            onClick={handlePingAllBranches}
            disabled={isRefreshing}
            className="min-h-[44px] px-4 rounded-xl text-sm font-bold bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] hover:-translate-y-0.5 transition flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 disabled:opacity-50"
            title="Ejecutar prueba de ping activa a la IP pública o dominio de cada sede"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-white' : ''}`} />
            <span>{isRefreshing ? 'Haciendo Ping...' : 'Ping a Sedes'}</span>
          </button>

          {/* Selector de Métrica Activa */}
          <div className="inline-flex rounded-xl border border-slate-700 bg-slate-900 p-1 items-center text-sm">
            <button
              type="button"
              onClick={() => setActiveMetricView('latency')}
              className={`min-h-[44px] px-3.5 rounded-lg font-semibold transition ${
                activeMetricView === 'latency'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Latencia
            </button>
            <button
              type="button"
              onClick={() => setActiveMetricView('occupancy')}
              className={`min-h-[44px] px-3.5 rounded-lg font-semibold transition ${
                activeMetricView === 'occupancy'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Ocupación
            </button>
            <button
              type="button"
              onClick={() => setActiveMetricView('load')}
              className={`min-h-[44px] px-3.5 rounded-lg font-semibold transition ${
                activeMetricView === 'load'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Carga CPU
            </button>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </header>

      {/* Banner de Feedback de Ping */}
      {pingStatusBanner && (
        <div className={`mx-4 md:mx-6 mt-3 rounded-xl border px-3.5 py-3 text-sm font-semibold flex items-center justify-between transition-all ${
          pingStatusBanner.type === 'success' 
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200' 
            : pingStatusBanner.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
              : 'bg-blue-500/10 border-blue-500/30 text-blue-200'
        }`}>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 motion-safe:animate-pulse" />
            <span>{pingStatusBanner.message}</span>
          </div>
          <button 
            type="button" 
            onClick={() => setPingStatusBanner(null)} 
            className="min-h-[44px] min-w-[44px] text-slate-300 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {/* 2. Barra de KPIs Globales */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 py-4 px-4 md:px-6 bg-slate-950 border-b border-white/[0.07] text-sm">
        {/* KPI: Red de Sedes */}
        <div className="wz-surface rounded-2xl border border-white/[0.07] bg-slate-900 px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,.4),0_10px_24px_-16px_rgba(0,0,0,.7)] flex items-center justify-between">
          <div>
            <span className="text-[13px] font-medium text-slate-400 block">Sedes Conectadas</span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="font-display text-xl font-bold tabular-nums text-white">{stats.online}/{stats.total}</span>
              <span className="text-xs text-emerald-400 font-semibold tabular-nums">({Math.round((stats.online / (stats.total || 1)) * 100)}%)</span>
            </div>
          </div>
          <div className="flex gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 motion-safe:animate-ping" title="Online" />
            {stats.warning > 0 && <span className="w-2 h-2 rounded-full bg-amber-500" title="Warning" />}
            {stats.offline > 0 && <span className="w-2 h-2 rounded-full bg-red-500" title="Offline" />}
          </div>
        </div>

        {/* KPI: Latencia Media */}
        <div className="wz-surface rounded-2xl border border-white/[0.07] bg-slate-900 px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,.4),0_10px_24px_-16px_rgba(0,0,0,.7)]">
          <span className="text-[13px] font-medium text-slate-400 block">Latencia Media Red</span>
          <div className="flex items-center gap-1.5 mt-0.5">
            <Activity className="w-4 h-4 text-emerald-400" />
            <span className="font-display text-xl font-bold tabular-nums text-emerald-400">{stats.avgLatency} ms</span>
            <span className="text-xs text-slate-400">RTT</span>
          </div>
        </div>

        {/* KPI: Carga CPU / Servidores */}
        <div className="wz-surface rounded-2xl border border-white/[0.07] bg-slate-900 px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,.4),0_10px_24px_-16px_rgba(0,0,0,.7)]">
          <span className="text-[13px] font-medium text-slate-400 block">Carga Media Nodos</span>
          <div className="flex items-center gap-1.5 mt-0.5">
            <Cpu className="w-4 h-4 text-blue-300" />
            <span className="font-display text-xl font-bold tabular-nums text-blue-300">{stats.avgSystemLoad}%</span>
            <span className="text-xs text-slate-400">CPU</span>
          </div>
        </div>

        {/* KPI: Ocupación Global */}
        <div className="wz-surface rounded-2xl border border-white/[0.07] bg-slate-900 px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,.4),0_10px_24px_-16px_rgba(0,0,0,.7)]">
          <span className="text-[13px] font-medium text-slate-400 block">Ocupación Nacional</span>
          <div className="flex items-center gap-1.5 mt-0.5">
            <Car className="w-4 h-4 text-amber-400" />
            <span className="font-display text-xl font-bold tabular-nums text-white">{Math.round(stats.occupancyRate)}%</span>
            <span className="text-xs text-slate-400">({stats.occupiedSpots}/{stats.totalSpots})</span>
          </div>
        </div>

        {/* KPI: Recaudo Global */}
        <div className="wz-surface rounded-2xl border border-white/[0.07] bg-slate-900 px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,.4),0_10px_24px_-16px_rgba(0,0,0,.7)]">
          <span className="text-[13px] font-medium text-slate-400 block">Recaudo Consolidado</span>
          <div className="flex items-center gap-1 mt-0.5">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            <span className="font-display text-lg font-bold tabular-nums text-emerald-400 truncate">{formatCurrency(stats.totalRevenue)}</span>
          </div>
        </div>

        {/* KPI: Flujo Vehicular Hoy */}
        <div className="wz-surface rounded-2xl border border-white/[0.07] bg-slate-900 px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,.4),0_10px_24px_-16px_rgba(0,0,0,.7)]">
          <span className="text-[13px] font-medium text-slate-400 block">Vehículos del Día</span>
          <div className="flex items-center gap-1.5 mt-0.5">
            <TrendingUp className="w-4 h-4 text-cyan-400" />
            <span className="font-display text-xl font-bold tabular-nums text-cyan-300">{stats.totalVehicles}</span>
            <span className="text-xs text-slate-400">rotaciones</span>
          </div>
        </div>
      </section>

      {/* 3. Área Principal: Mapa Interactivo a la Izquierda, Panel de Telemetría a la Derecha */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden min-h-[500px]">
        
        {/* CONTENEDOR DEL MAPA (Columna 1 a 8) */}
        <div className="lg:col-span-8 bg-slate-950 p-4 flex flex-col relative border-b lg:border-b-0 lg:border-r border-white/[0.07]">
          
          {/* Controles Flotantes del Mapa */}
          <div className="absolute top-6 left-6 z-20 flex flex-col gap-2">
            {/* Filtros de Estado */}
            <div className="bg-slate-900 border border-white/[0.07] rounded-xl p-1 shadow-lg flex items-center gap-1">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`min-h-[44px] px-3 rounded-lg border border-transparent text-sm font-semibold transition ${
                  statusFilter === 'all' ? 'bg-white text-slate-900' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                Todas ({branchesList.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('online')}
                className={`min-h-[44px] px-3 rounded-lg border border-transparent text-sm font-semibold transition flex items-center gap-1.5 ${
                  statusFilter === 'online' ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>Online ({stats.online})</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('warning')}
                className={`min-h-[44px] px-3 rounded-lg border border-transparent text-sm font-semibold transition flex items-center gap-1.5 ${
                  statusFilter === 'warning' ? 'bg-amber-500/15 text-amber-200 border-amber-500/40' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                <span>Alerta ({stats.warning})</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('offline')}
                className={`min-h-[44px] px-3 rounded-lg border border-transparent text-sm font-semibold transition flex items-center gap-1.5 ${
                  statusFilter === 'offline' ? 'bg-red-500/15 text-red-200 border-red-500/40' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                <span>Offline ({stats.offline})</span>
              </button>
            </div>

            {/* Toggle de Enlaces de Red */}
            <button
              type="button"
              onClick={() => setShowNetworkLinks(!showNetworkLinks)}
              className={`min-h-[44px] px-3.5 rounded-xl text-sm font-semibold border transition flex items-center gap-1.5 w-max ${
                showNetworkLinks
                  ? 'bg-slate-900 text-blue-300 border-blue-500/40'
                  : 'bg-slate-900 text-slate-400 border-white/[0.07]'
              }`}
            >
              <Activity className="w-3 h-3" />
              <span>{showNetworkLinks ? 'Topología Satelital Visible' : 'Topología Oculta'}</span>
            </button>
          </div>

          {/* Controles de Zoom del Mapa */}
          <div className="absolute top-6 right-6 z-20 flex flex-col gap-1 bg-slate-900 border border-white/[0.07] rounded-xl p-1 shadow-lg">
            <button
              type="button"
              onClick={() => setMapZoom(prev => Math.min(prev + 0.25, 2.0))}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center hover:bg-slate-800 text-slate-300 hover:text-white rounded-lg transition-colors"
              title="Acercar mapa"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMapZoom(prev => Math.max(prev - 0.25, 0.75))}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center hover:bg-slate-800 text-slate-300 hover:text-white rounded-lg transition-colors"
              title="Alejar mapa"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMapZoom(1)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center text-xs font-semibold tabular-nums text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg text-center"
              title="Restablecer vista"
            >
              1x
            </button>
          </div>

          {/* Lienzo del Mapa SVG Interactivo */}
          <div className="flex-1 w-full h-full relative overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-b from-slate-950 via-slate-900/50 to-slate-950 flex items-center justify-center select-none">
            
            {/* Grilla Radar de Fondo */}
            <div 
              className="absolute inset-0 opacity-20 pointer-events-none"
              style={{
                backgroundImage: 'radial-gradient(circle at center, rgba(99, 102, 241, 0.15) 0%, transparent 70%), linear-gradient(to right, #1e293b 1px, transparent 1px), linear-gradient(to bottom, #1e293b 1px, transparent 1px)',
                backgroundSize: '100% 100%, 40px 40px, 40px 40px'
              }}
            />

            {/* Marcadores de Coordenadas Geográficas de Fondo */}
            <div className="absolute bottom-3 left-4 text-xs text-slate-500 pointer-events-none flex items-center gap-3">
              <span>LAT 0.5°N - 12.8°N</span>
              <span>•</span>
              <span>LNG 79.2°W - 67.0°W</span>
              <span>•</span>
              <span>CO-GRID WGS84</span>
            </div>

            {/* Contenedor Escalable por Zoom */}
            <div 
              className="w-full h-full relative transition-transform duration-300 ease-out"
              style={{ transform: `scale(${mapZoom})`, transformOrigin: 'center center' }}
            >
              {/* Enlaces SVG de Topología de Red (Líneas entre Matriz y Sucursales) */}
              {showNetworkLinks && (
                <svg className="absolute inset-0 w-full h-full pointer-events-none z-0">
                  <defs>
                    <linearGradient id="linkGradOnline" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.7" />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity="0.4" />
                    </linearGradient>
                    <linearGradient id="linkGradWarning" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.8" />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity="0.3" />
                    </linearGradient>
                    <linearGradient id="linkGradOffline" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#ef4444" stopOpacity="0.6" />
                      <stop offset="100%" stopColor="#475569" stopOpacity="0.2" />
                    </linearGradient>
                  </defs>

                  {mainBranch && filteredBranches.map(branch => {
                    if (branch.id === mainBranch.id) return null;
                    const p1 = getCoordinatesForBranch(mainBranch);
                    const p2 = getCoordinatesForBranch(branch);

                    const strokeStyle = branch.status === 'online'
                      ? 'url(#linkGradOnline)'
                      : branch.status === 'warning'
                      ? 'url(#linkGradWarning)'
                      : 'url(#linkGradOffline)';

                    const isSelectedLink = selectedBranch.id === branch.id || selectedBranch.id === mainBranch.id;

                    return (
                      <g key={`link-${branch.id}`}>
                        {/* Línea principal */}
                        <line
                          x1={`${p1.x}%`}
                          y1={`${p1.y}%`}
                          x2={`${p2.x}%`}
                          y2={`${p2.y}%`}
                          stroke={strokeStyle}
                          strokeWidth={isSelectedLink ? 2 : 1}
                          strokeDasharray={branch.status === 'offline' ? '4,4' : 'none'}
                          strokeOpacity={isSelectedLink ? 0.9 : 0.4}
                        />
                        {/* Pulso de paquete de datos si está online */}
                        {branch.status === 'online' && (
                          <circle r={isSelectedLink ? 3.5 : 2.5} fill="#34d399">
                            <animateMotion
                              path={`M ${p1.x * 6} ${p1.y * 4} L ${p2.x * 6} ${p2.y * 4}`}
                              dur={`${Math.max(1.5, ((branch.latencyMs || 30) / 40))}s`}
                              repeatCount="indefinite"
                            />
                          </circle>
                        )}
                      </g>
                    );
                  })}
                </svg>
              )}

              {/* Pins y Nodos Interactivos de Sucursales */}
              {filteredBranches.map(branch => {
                const coords = getCoordinatesForBranch(branch);
                const isSelected = selectedBranch.id === branch.id;
                const isMain = branch.id === mainBranch.id;
                const latency = branch.latencyMs;
                const occupancyPct = branch.totalSpots > 0 
                  ? Math.round((branch.occupiedSpots / branch.totalSpots) * 100) 
                  : 0;

                const statusColor = branch.status === 'online' 
                  ? 'bg-emerald-500' 
                  : branch.status === 'warning' 
                  ? 'bg-amber-500' 
                  : 'bg-red-500';

                const statusBorder = branch.status === 'online'
                  ? 'border-emerald-400'
                  : branch.status === 'warning'
                  ? 'border-amber-400'
                  : 'border-red-400';

                return (
                  <div
                    key={branch.id}
                    onClick={() => handleSelect(branch)}
                    className="absolute z-10 -translate-x-1/2 -translate-y-1/2 cursor-pointer group transition-all duration-300"
                    style={{ left: `${coords.x}%`, top: `${coords.y}%` }}
                  >
                    {/* Halo de Onda expansiva si está seleccionada o activa */}
                    {isSelected && (
                      <div className="absolute -inset-3 rounded-full bg-blue-500/25 motion-safe:animate-ping pointer-events-none" />
                    )}

                    {/* Contenedor del Pin */}
                    <div className={`relative flex flex-col items-center transition-transform duration-200 ${
                      isSelected ? 'scale-110 z-30' : 'group-hover:scale-105'
                    }`}>
                      
                      {/* Badge Flotante con Datos Clave */}
                      <div className={`mb-1.5 px-2 py-1 rounded-lg text-xs font-semibold shadow-lg flex items-center gap-1.5 whitespace-nowrap transition-all ${
                        isSelected 
                          ? 'bg-slate-900 border-2 border-blue-400 text-white' 
                          : 'bg-slate-900 border border-slate-700 text-slate-200 group-hover:border-slate-500'
                      }`}>
                        {isMain && (
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-400 motion-safe:animate-pulse" title="Sede Matriz" />
                        )}
                        <span className="font-semibold tabular-nums text-white">{branch.code}</span>
                        <span className="text-slate-500">•</span>
                        <span className="text-slate-300 max-w-[90px] truncate">{branch.city}</span>

                        {/* Métrica Dinámica según vista activa */}
                        {activeMetricView === 'latency' && (
                          <span className={`tabular-nums text-xs px-1.5 py-0.5 rounded-md font-bold ${
                            (latency || 0) < 50 ? 'bg-emerald-500/15 text-emerald-300' :
                            (latency || 0) < 140 ? 'bg-amber-500/15 text-amber-300' : 'bg-red-500/15 text-red-300'
                          }`}>
                            {latency !== undefined ? `${latency}ms` : 'Offline'}
                          </span>
                        )}

                        {activeMetricView === 'occupancy' && (
                          <span className="tabular-nums text-xs px-1.5 py-0.5 rounded-md font-bold bg-amber-500/15 text-amber-300">
                            {occupancyPct}%
                          </span>
                        )}

                        {activeMetricView === 'load' && (
                          <span className="tabular-nums text-xs px-1.5 py-0.5 rounded-md font-bold bg-blue-500/15 text-blue-300">
                            {branch.systemLoad !== undefined ? `${branch.systemLoad}%` : 'N/A'}
                          </span>
                        )}
                      </div>

                      {/* Pin Circular Principal */}
                      <div className={`relative w-7 h-7 rounded-full flex items-center justify-center shadow-xl border-2 transition-all ${statusBorder} ${
                        isSelected ? 'ring-4 ring-blue-500/40' : ''
                      } ${
                        branch.status === 'online' ? 'bg-slate-900 text-emerald-400' :
                        branch.status === 'warning' ? 'bg-slate-900 text-amber-400' : 'bg-slate-900 text-red-400'
                      }`}>
                        {isMain ? (
                          <Server className="w-3.5 h-3.5" />
                        ) : (
                          <Building2 className="w-3.5 h-3.5" />
                        )}
                        {/* Indicador de Status Dot */}
                        <span className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ${statusColor} border border-slate-950 ${
                          branch.status === 'online' ? 'motion-safe:animate-pulse' : ''
                        }`} />
                      </div>

                      {/* Barra de progreso de carga o latencia debajo del pin */}
                      <div className="w-10 h-1 bg-slate-800 rounded-full mt-1 overflow-hidden border border-slate-700/60">
                        <div 
                          className={`h-full rounded-full transition-all duration-500 ${
                            activeMetricView === 'latency'
                              ? (latency || 0) < 50 ? 'bg-emerald-500' : (latency || 0) < 140 ? 'bg-amber-500' : 'bg-red-500'
                              : activeMetricView === 'occupancy'
                              ? occupancyPct > 80 ? 'bg-red-500' : occupancyPct > 50 ? 'bg-amber-500' : 'bg-emerald-500'
                              : (branch.systemLoad || 0) > 80 ? 'bg-red-500' : 'bg-blue-500'
                          }`}
                          style={{
                            width: activeMetricView === 'latency'
                              ? `${Math.min(100, Math.max(10, ((latency || 20) / 200) * 100))}%`
                              : activeMetricView === 'occupancy'
                              ? `${occupancyPct}%`
                              : `${branch.systemLoad || 30}%`
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* PANEL LATERAL DE TELEMETRÍA Y DETALLE (Columna 9 a 12) */}
        <div className="lg:col-span-4 bg-slate-900 flex flex-col overflow-y-auto">
          
          {/* Tarjeta de Detalle de la Sede Seleccionada */}
          <div className="px-5 pt-5 pb-4 border-b border-white/[0.07] bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs tabular-nums px-2 py-0.5 rounded-lg bg-blue-500/10 text-blue-300 font-semibold border border-blue-500/30">
                    {selectedBranch.code}
                  </span>
                  {selectedBranch.isCurrentBranch && (
                    <span className="text-xs px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-300 font-semibold">
                      Esta Terminal
                    </span>
                  )}
                  <span className={`text-xs px-2 py-0.5 rounded-lg font-semibold capitalize ${
                    selectedBranch.status === 'online' ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30' :
                    selectedBranch.status === 'warning' ? 'bg-amber-500/10 text-amber-300 border border-amber-500/30' :
                    'bg-red-500/10 text-red-300 border border-red-500/30'
                  }`}>
                    {selectedBranch.status}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-white mt-1.5 leading-snug">
                  {selectedBranch.name}
                </h3>
                <p className="text-[13px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">{selectedBranch.city} — {selectedBranch.address}</span>
                </p>
              </div>

              {/* Botón de acceso directo o URL si existe */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handlePingSingleBranch(selectedBranch)}
                  disabled={testingSingleBranchId === selectedBranch.id}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-600 bg-slate-900 hover:bg-slate-800 text-slate-100 transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5 text-sm font-semibold"
                  title="Ejecutar Ping individual a esta sede"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingSingleBranchId === selectedBranch.id ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Probar Ping</span>
                </button>
                {selectedBranch.systemUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const base = selectedBranch.systemUrl.replace(/\/wolfzonepos/, '');
                      openWithSso(sso => (sso ? `${base}${base.includes('?') ? '&' : '?'}${sso}` : base)).catch(console.warn);
                    }}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-600 bg-slate-900 hover:bg-slate-800 text-slate-100 transition-colors cursor-pointer"
                    title="Abrir consola de la sucursal con sesión iniciada (SSO)"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Medidores Telemáticos de la Sede Seleccionada */}
            <div className="grid grid-cols-2 gap-3 mt-4">
              
              {/* Medidor de Latencia RTT */}
              <div className="wz-surface rounded-2xl border border-white/[0.07] bg-slate-950/60 px-3.5 py-3 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-slate-400">
                  <span className="flex items-center gap-1">
                    <Activity className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Latencia (RTT)</span>
                  </span>
                  <span className={`text-xs font-semibold ${getLatencyMeta(selectedBranch.latencyMs).color}`}>
                    {getLatencyMeta(selectedBranch.latencyMs).label}
                  </span>
                </div>
                <div className="flex items-baseline gap-1 mt-1.5">
                  <span className="font-display text-2xl font-bold tabular-nums text-white">
                    {selectedBranch.latencyMs !== undefined ? selectedBranch.latencyMs : '--'}
                  </span>
                  <span className="text-[13px] text-slate-400">ms</span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden">
                  <div 
                    className={`h-full rounded-full ${
                      (selectedBranch.latencyMs || 0) < 50 ? 'bg-emerald-500' :
                      (selectedBranch.latencyMs || 0) < 140 ? 'bg-amber-500' : 'bg-red-500'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(10, ((selectedBranch.latencyMs || 25) / 200) * 100))}%` }}
                  />
                </div>
              </div>

              {/* Medidor de Carga de CPU */}
              <div className="wz-surface rounded-2xl border border-white/[0.07] bg-slate-950/60 px-3.5 py-3 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-slate-400">
                  <span className="flex items-center gap-1">
                    <Cpu className="w-3.5 h-3.5 text-blue-300" />
                    <span>Carga CPU</span>
                  </span>
                  <span className={`text-xs font-semibold ${getLoadMeta(selectedBranch.systemLoad).color}`}>
                    {getLoadMeta(selectedBranch.systemLoad).label}
                  </span>
                </div>
                <div className="flex items-baseline gap-1 mt-1.5">
                  <span className="font-display text-2xl font-bold tabular-nums text-white">
                    {selectedBranch.systemLoad !== undefined ? selectedBranch.systemLoad : 28}
                  </span>
                  <span className="text-[13px] text-slate-400">%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden">
                  <div 
                    className="h-full rounded-full bg-blue-500"
                    style={{ width: `${selectedBranch.systemLoad !== undefined ? selectedBranch.systemLoad : 28}%` }}
                  />
                </div>
              </div>

              {/* Medidor de Ocupación de Celdas */}
              <div className="wz-surface rounded-2xl border border-white/[0.07] bg-slate-950/60 px-3.5 py-3 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-slate-400">
                  <span className="flex items-center gap-1">
                    <Car className="w-3.5 h-3.5 text-amber-400" />
                    <span>Ocupación</span>
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-slate-300">
                    {selectedBranch.occupiedSpots}/{selectedBranch.totalSpots}
                  </span>
                </div>
                <div className="flex items-baseline gap-1 mt-1.5">
                  <span className="font-display text-2xl font-bold tabular-nums text-amber-300">
                    {selectedBranch.totalSpots > 0 
                      ? Math.round((selectedBranch.occupiedSpots / selectedBranch.totalSpots) * 100) 
                      : 0}
                  </span>
                  <span className="text-[13px] text-slate-400">%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden">
                  <div 
                    className="h-full rounded-full bg-amber-500"
                    style={{ 
                      width: `${selectedBranch.totalSpots > 0 
                        ? (selectedBranch.occupiedSpots / selectedBranch.totalSpots) * 100 
                        : 0}%` 
                    }}
                  />
                </div>
              </div>

              {/* Medidor de Memoria RAM */}
              <div className="wz-surface rounded-2xl border border-white/[0.07] bg-slate-950/60 px-3.5 py-3 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-slate-400">
                  <span className="flex items-center gap-1">
                    <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Memoria RAM</span>
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-cyan-300">
                    {selectedBranch.memoryUsage || 45}%
                  </span>
                </div>
                <div className="flex items-baseline gap-1 mt-1.5">
                  <span className="font-display text-2xl font-bold tabular-nums text-white">
                    {selectedBranch.memoryUsage || 45}
                  </span>
                  <span className="text-[13px] text-slate-400">%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden">
                  <div 
                    className="h-full rounded-full bg-cyan-500"
                    style={{ width: `${selectedBranch.memoryUsage || 45}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Fila Informativa de Red y Software */}
            <div className="mt-4 pt-4 border-t border-white/[0.07] grid grid-cols-2 gap-3 text-[13px]">
              <div>
                <span className="text-slate-400 block text-xs font-medium">IP WAN / HOST:</span>
                <span className="tabular-nums text-cyan-300 font-semibold break-all">
                  {selectedBranch.domain || selectedBranch.reportedPublicIp || selectedBranch.publicIp || selectedBranch.ipAddress || '127.0.0.1'}
                </span>
                {selectedBranch.localIp && (
                  <span className="text-xs text-slate-400 block tabular-nums">LAN: {selectedBranch.localIp}:{selectedBranch.port || 3000}</span>
                )}
              </div>
              <div>
                <span className="text-slate-400 block text-xs font-medium">Versión Software:</span>
                <span className="tabular-nums text-emerald-300 font-semibold">
                  {selectedBranch.currentAppVersion || 'v2.5.0-enterprise'}
                </span>
                {selectedBranch.pingMethod && (
                  <span className="text-xs text-blue-300 block tabular-nums">Sondeo: {selectedBranch.pingMethod.toUpperCase()} ({selectedBranch.latencyMs || 0}ms)</span>
                )}
              </div>
              <div>
                <span className="text-slate-400 block text-xs font-medium">Recaudo Hoy:</span>
                <span className="tabular-nums text-emerald-300 font-semibold">
                  {formatCurrency(selectedBranch.todayRevenue || 0)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-xs font-medium">FarmaDesk ID:</span>
                <span className="tabular-nums text-cyan-300 font-semibold">
                  {selectedBranch.farmadeskId || 'N/A'}
                </span>
              </div>
            </div>
          </div>

          {/* Lista Buscable de Todas las Sedes */}
          <div className="px-5 py-3 border-b border-white/[0.07] bg-slate-900">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar sucursal por código, ciudad o nombre..."
                className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl bg-slate-800 border border-slate-600 text-base text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-500 transition-colors"
              />
            </div>
          </div>

          {/* Tabla / Lista de Sucursales */}
          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {filteredBranches.map(branch => {
              const isSelected = selectedBranch.id === branch.id;
              const latency = branch.latencyMs;
              const occPct = branch.totalSpots > 0 
                ? Math.round((branch.occupiedSpots / branch.totalSpots) * 100) 
                : 0;

              return (
                <div
                  key={branch.id}
                  onClick={() => handleSelect(branch)}
                  className={`min-h-[56px] px-3.5 py-3 rounded-2xl transition cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected 
                      ? 'bg-blue-500/10 border border-blue-500/40 text-white' 
                      : 'hover:bg-slate-800/60 text-slate-300 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      branch.status === 'online' ? 'bg-emerald-500' :
                      branch.status === 'warning' ? 'bg-amber-500' : 'bg-red-500'
                    }`} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold tabular-nums text-white">{branch.code}</span>
                        <span className="text-[13px] text-slate-300 truncate font-medium">{branch.name}</span>
                      </div>
                      <div className="text-xs text-slate-400 truncate mt-0.5">
                        {branch.city} • Cajas POS: {branch.posPointsCount || 1}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 text-right">
                    <div>
                      <div className="flex items-center justify-end gap-1">
                        <Activity className="w-3 h-3 text-slate-400" />
                        <span className={`text-[13px] tabular-nums font-semibold ${
                          (latency || 0) < 50 ? 'text-emerald-400' :
                          (latency || 0) < 140 ? 'text-amber-400' : 'text-red-400'
                        }`}>
                          {latency !== undefined ? `${latency}ms` : '--'}
                        </span>
                      </div>
                      <div className="text-xs tabular-nums text-slate-400">
                        {occPct}% ocup.
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 transition-transform ${isSelected ? 'text-blue-300 translate-x-0.5' : 'text-slate-500'}`} />
                  </div>
                </div>
              );
            })}

            {filteredBranches.length === 0 && (
              <div className="px-4 py-8 text-center text-slate-400 text-sm">
                No se encontraron sucursales con los filtros aplicados.
              </div>
            )}
          </div>

          {/* Footer de Estado de Sincronización */}
          <div className="px-5 py-3 border-t border-white/[0.07] bg-slate-950 text-[13px] text-slate-400 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Conectividad Encriptada TLS</span>
            </span>
            <span className="tabular-nums text-slate-400">
              {stats.online} de {stats.total} nodos operativos
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CentralDashboard;
