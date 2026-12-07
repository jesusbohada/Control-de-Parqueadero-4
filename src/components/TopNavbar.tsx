import React, { useState, useEffect } from 'react';
import { 
  Clock, 
  DollarSign, 
  Volume2, 
  VolumeX, 
  Radio, 
  RefreshCw, 
  Lock, 
  Sun, 
  Moon, 
  Menu,
  MapPin,
  Calendar,
  Sliders,
  Sparkles,
  Car,
  HardDrive,
  Laptop,
  Printer,
  Users,
  Server
} from 'lucide-react';
import { 
  ParkingBusinessInfo, 
  ParkingSpot, 
  ParkingTicket, 
  CashShift, 
  TerminalConfig, 
  SystemUser, 
  OperationalDay, 
  BranchLocation, 
  SystemNodeConfig 
} from '../types';
import { formatCurrency } from '../utils/billing';
import { WorkspaceCategory, ActiveWorkspaceView } from '../types/routes';
import { ContrastLevel, ThemeManager, ThemeMode } from '../utils/themeManager';

export interface DiskSpaceInfo {
  freeMB: number;
  totalMB: number;
  freeGB: number;
  totalGB: number;
  isCritical: boolean;
  isWarning: boolean;
}

interface TopNavbarProps {
  businessInfo: ParkingBusinessInfo;
  activeCategory: WorkspaceCategory;
  activeView: ActiveWorkspaceView;
  setActiveView: (view: ActiveWorkspaceView, cat?: WorkspaceCategory) => void;
  spots: ParkingSpot[];
  activeTickets: ParkingTicket[];
  todayPaidTickets: ParkingTicket[];
  currentShift: CashShift;
  operationalDay?: OperationalDay;
  soundEnabled: boolean;
  setSoundEnabled: (val: boolean) => void;
  terminalConfig: TerminalConfig;
  onLockTerminal?: () => void;
  currentUser: SystemUser;
  onLogout: () => void;
  currentBranch?: BranchLocation;
  systemNodeConfig?: SystemNodeConfig;
  onManualSync?: () => Promise<void>;
  isSyncingGlobal?: boolean;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  contrastLevel?: ContrastLevel;
  onSelectContrastLevel?: (level: ContrastLevel) => void;
  onOpenSyncModal?: () => void;
  isSidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  diskSpaceInfo?: DiskSpaceInfo | null;
  pendingCentralUpdatesCount?: number;
  softwareUpdateAvailable?: boolean;
  onOpenPrinterModal?: () => void;
  onOpenCashDrawer?: () => void;
  onOpenSubscribersModal?: () => void;
}

export const ThemeToggleDropdown: React.FC<{ isDarkMode?: boolean }> = ({ isDarkMode }) => {
  const [theme, setTheme] = useState<ThemeMode>(() => ThemeManager.getTheme());

  useEffect(() => {
    if (isDarkMode !== undefined) {
      setTheme(isDarkMode ? 'dark' : 'light');
    }
  }, [isDarkMode]);

  useEffect(() => {
    const unsub = ThemeManager.subscribeTheme((mode) => {
      setTheme(mode);
    });
    return unsub;
  }, []);

  const handleQuickToggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    ThemeManager.applyTheme(next, 'global_project');
    setTheme(next);
  };

  return (
    <button
      type="button"
      onClick={handleQuickToggle}
      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 p-2 rounded-xl border border-slate-900/[0.08] bg-white text-slate-700 hover:bg-slate-50 dark:border-white/[0.09] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 sm:px-3 group"
      title={theme === 'dark' ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
      aria-label="Alternar Tema Claro / Oscuro"
    >
      {theme === 'dark' ? (
        <Moon className="w-4 h-4 text-amber-400 motion-safe:group-hover:scale-110 transition-transform" />
      ) : (
        <Sun className="w-4 h-4 text-amber-500 motion-safe:group-hover:scale-110 transition-transform" />
      )}
      <span className="text-[11px] font-bold hidden md:inline">
        {theme === 'dark' ? 'Oscuro' : 'Claro'}
      </span>
    </button>
  );
};

export const TopNavbar: React.FC<TopNavbarProps> = ({
  activeCategory,
  activeView,
  setActiveView,
  spots,
  todayPaidTickets,
  currentShift,
  operationalDay,
  soundEnabled,
  setSoundEnabled,
  onLockTerminal,
  currentUser,
  currentBranch,
  systemNodeConfig,
  onManualSync,
  isSyncingGlobal = false,
  isDarkMode,
  onToggleTheme,
  contrastLevel = 'medium',
  onSelectContrastLevel,
  onOpenSyncModal,
  isSidebarCollapsed,
  onToggleSidebar,
  diskSpaceInfo,
  pendingCentralUpdatesCount = 0,
  softwareUpdateAvailable = false,
  onOpenPrinterModal,
  onOpenCashDrawer,
  onOpenSubscribersModal
}) => {
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const totalSpots = spots.length;
  const occupiedSpots = spots.filter(s => s.status === 'occupied').length;
  const availableSpots = spots.filter(s => s.status === 'available').length;
  const occupancyRate = totalSpots > 0 ? Math.round((occupiedSpots / totalSpots) * 100) : 0;
  const totalCollectedToday = todayPaidTickets.reduce((acc, curr) => acc + (curr.totalAmount || 0), 0);

  // Métricas y porcentajes de almacenamiento de disco (usado vs libre)
  const diskTotalMB = diskSpaceInfo?.totalMB || (diskSpaceInfo?.totalGB ? Math.round(diskSpaceInfo.totalGB * 1024) : 20480);
  const diskFreeMB = diskSpaceInfo?.freeMB ?? (diskSpaceInfo?.freeGB ? Math.round(diskSpaceInfo.freeGB * 1024) : 5120);
  const diskUsedMB = Math.max(0, diskTotalMB - diskFreeMB);
  const diskUsedPercent = diskTotalMB > 0 ? Math.min(100, Math.max(0, Math.round((diskUsedMB / diskTotalMB) * 100))) : 0;
  const isDiskCritical = Boolean(diskSpaceInfo?.isCritical || (diskSpaceInfo && diskFreeMB < 500));
  const isDiskWarning = Boolean(diskSpaceInfo?.isWarning || (diskSpaceInfo && diskFreeMB < 1024));

  const formattedTime = currentTime.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  const getCategoryLabel = (cat: WorkspaceCategory): string => {
    switch (cat) {
      case 'operations': return 'Operaciones';
      case 'finance': return 'Finanzas';
      case 'reports': return 'Informes';
      case 'central': return 'Red';
      case 'updates': return 'Actualizaciones';
      case 'config': return 'Configuración';
      default: return cat;
    }
  };

  const getViewLabel = (view: ActiveWorkspaceView): string => {
    switch (view) {
      case 'operations': return 'Patio POS';
      case 'map': return 'Mapa de Plazas';
      case 'spots': return 'Gestión Plazas';
      case 'anpr_camera': return 'Cámaras LPR';
      case 'cash': return 'Turno & Caja';
      case 'expense_concepts': return 'Conceptos Gasto';
      case 'reports': return 'Reportes';
      case 'branches': return 'Sedes';
      case 'central_hub': return 'Matriz Central';
      case 'central_dashboard': return 'Telemetría';
      case 'branch_sync': return 'Sincronización';
      case 'vnc_remote': return 'Acceso Remoto';
      case 'rates': return 'Tarifas';
      case 'agreements': return 'Convenios';
      case 'vehicle_categories': return 'Categorías';
      case 'users': return 'Usuarios';
      case 'database': return 'Base de Datos';
      case 'software_updater': return 'Actualizaciones';
      case 'work_mode': return 'Modo de Red';
      default: return view;
    }
  };

  const handleSwitchView = (view: ActiveWorkspaceView) => {
    setActiveView(view, view === 'operations' ? 'operations' : activeCategory);
  };

  const operationalDateStr = operationalDay?.formattedDate || currentTime.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const shiftNum = currentShift?.shiftNumber || 1;

  return (
    <header className="sticky top-2 sm:top-3 z-30 mx-2 sm:mx-6 mb-3 sm:mb-4 select-none">
      <div className="uupm-floating-navbar rounded-2xl border border-slate-900/[0.06] bg-white/90 px-3 sm:px-5 py-2 flex items-center justify-between gap-3 transition-colors shadow-[0_1px_2px_rgba(15,23,42,.05),0_10px_24px_-16px_rgba(15,23,42,.3)] dark:border-white/[0.07] dark:bg-slate-900/90">
        
        {/* Zone 1: Brand & Breadcrumb */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            aria-label="Alternar barra lateral"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Quick Home action */}
          {((currentUser.permissions?.canRegisterEntry || currentUser.permissions?.canRegisterExit) && currentUser.permissions?.uiVisibility?.showTabOperations !== false) && (
            <button
              type="button"
              onClick={() => handleSwitchView('operations')}
              className={`min-h-[44px] flex items-center gap-2 px-3.5 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                activeView === 'operations'
                  ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                  : 'bg-white text-slate-800 border border-slate-900/[0.08] hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200 dark:border-white/[0.09] dark:hover:bg-slate-700'
              }`}
              title="Ir a Taquilla Patio POS"
            >
              <Car className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Patio POS</span>
            </button>
          )}

          {/* Unboxed Breadcrumb Trail */}
          <div className="flex items-center gap-1.5 text-[13px] text-slate-600 dark:text-slate-400 font-medium truncate">
            <span className="hidden lg:inline">{getCategoryLabel(activeCategory)}</span>
            <span className="hidden lg:inline opacity-60">·</span>
            <span className="font-bold text-slate-900 dark:text-white truncate">
              {getViewLabel(activeView)}
            </span>
          </div>

          {/* Sede & Turno context */}
          <div className="hidden xl:flex items-center gap-2 pl-3 border-l border-slate-900/[0.08] dark:border-white/[0.09] text-xs font-mono text-slate-700 dark:text-slate-300">
            {currentBranch && currentUser.permissions?.uiVisibility?.showBranchIdentifierBadge !== false && (
              <>
                <span className="flex items-center gap-1 font-semibold truncate max-w-[130px]">
                  <MapPin className="w-3 h-3 text-sky-500 shrink-0" />
                  <span className="truncate">{currentBranch.name}</span>
                </span>
                <span className="text-slate-400 dark:text-slate-600">·</span>
              </>
            )}
            {currentUser.permissions?.uiVisibility?.showOperationalDayBadge !== false && (
              <>
                {currentUser.permissions?.canManageCashShift !== false && currentUser.permissions?.uiVisibility?.showTabCash !== false ? (
                  <button
                    type="button"
                    onClick={() => setActiveView('cash', 'finance')}
                    className="min-h-[44px] flex items-center gap-1 font-semibold hover:text-amber-600 dark:hover:text-amber-300 transition-colors cursor-pointer rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                    title="Ver turno en caja"
                  >
                    <Calendar className="w-3 h-3 text-amber-500 shrink-0" />
                    <span>{operationalDateStr}</span>
                    <span className="font-mono font-bold text-amber-700 dark:text-amber-300">(T{shiftNum})</span>
                  </button>
                ) : (
                  <span className="flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-400">
                    <Calendar className="w-3 h-3 text-amber-500/70 shrink-0" />
                    <span>{operationalDateStr}</span>
                    <span className="font-mono font-bold text-amber-700/70 dark:text-amber-300/70">(T{shiftNum})</span>
                  </span>
                )}
              </>
            )}
            {currentUser.permissions?.uiVisibility?.showWorkModeBadge !== false && (
              <>
                <span className="text-slate-400 dark:text-slate-600">·</span>
                {(currentUser.permissions?.canConfigureTechnicalTerminalProps ?? (currentUser.role === 'master')) ? (
                  <button
                    type="button"
                    onClick={() => handleSwitchView('work_mode')}
                    className={`min-h-[44px] flex items-center gap-1 font-semibold px-2.5 rounded-full border text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                      systemNodeConfig?.workMode === 'server'
                        ? 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30 dark:hover:bg-sky-500/20'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30 dark:hover:bg-emerald-500/20'
                    }`}
                    title="Configurar Modo de Trabajo & Enlace Central de este equipo"
                  >
                    <Server className="w-3 h-3" />
                    <span>
                      {systemNodeConfig?.workMode === 'server'
                        ? 'Servidor'
                        : 'Punto POS'}
                    </span>
                  </button>
                ) : (
                  <span
                    className={`flex items-center gap-1 font-semibold px-2.5 py-1 rounded-full border text-xs ${
                      systemNodeConfig?.workMode === 'server'
                        ? 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                    }`}
                    title="Modo de red asignado a este equipo"
                  >
                    <Server className="w-3 h-3" />
                    <span>
                      {systemNodeConfig?.workMode === 'server'
                        ? 'Servidor'
                        : 'Punto POS'}
                    </span>
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {/* Zone 2: Live Operational Metrics Strip */}
        <div className="hidden lg:flex items-center gap-3">
          {/* Plazas Libres / Ocupadas */}
          {currentUser.permissions?.uiVisibility?.showOccupancyWidget !== false && currentUser.permissions?.canViewMap !== false && (
            <button
              type="button"
              onClick={() => setActiveView('map', 'operations')}
              className="min-h-[44px] flex items-center gap-2 px-3.5 rounded-xl border border-slate-900/[0.08] bg-white hover:bg-slate-50 dark:border-white/[0.09] dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors cursor-pointer text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              title="Ver mapa de plazas"
            >
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Plazas</span>
              <span className="font-extrabold font-mono tabular-nums text-slate-950 dark:text-white">
                {occupiedSpots}/{totalSpots}
              </span>
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                occupancyRate > 85
                  ? 'bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
              }`}>
                {availableSpots} libres
              </span>
            </button>
          )}

          {/* Recaudo del Turno */}
          {currentUser.permissions?.uiVisibility?.showTopRevenueMetrics !== false && currentUser.permissions?.canViewLiveFinancialBreakdown !== false && (
            <button
              type="button"
              onClick={() => setActiveView('cash', 'finance')}
              className="min-h-[44px] flex items-center gap-2 px-3.5 rounded-xl border border-slate-900/[0.08] bg-white hover:bg-slate-50 dark:border-white/[0.09] dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors cursor-pointer text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              title="Ver arqueo de caja"
            >
              <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Recaudo</span>
              <span className="font-mono font-black tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatCurrency(totalCollectedToday)}
              </span>
            </button>
          )}
        </div>

        {/* Zone 3: Quick Action Command Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Widget Visual de Almacenamiento */}
          {diskSpaceInfo && (
            <div
              className={`hidden md:flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl text-xs font-mono font-semibold border transition-colors select-none ${
                isDiskCritical
                  ? 'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/40 motion-safe:animate-pulse'
                  : isDiskWarning
                  ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30'
                  : 'bg-white text-slate-700 border-slate-900/[0.08] dark:bg-slate-800 dark:text-slate-300 dark:border-white/[0.09]'
              }`}
              title={`Almacenamiento: ${diskUsedPercent}% usado (${(diskUsedMB / 1024).toFixed(1)} GB usados de ${(diskTotalMB / 1024).toFixed(1)} GB totales). Espacio libre: ${diskSpaceInfo.freeGB >= 1 ? `${diskSpaceInfo.freeGB} GB` : `${diskSpaceInfo.freeMB} MB`}`}
            >
              <HardDrive className={`w-3.5 h-3.5 shrink-0 ${isDiskCritical ? 'text-rose-600 motion-safe:animate-bounce' : isDiskWarning ? 'text-amber-500' : 'text-slate-500 dark:text-slate-400'}`} />
              
              {isDiskCritical || isDiskWarning ? (
                /* Alerta de espacio bajo con barra de progreso */
                <div className="flex flex-col gap-0.5 min-w-[58px]">
                  <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700/80 rounded-full overflow-hidden flex shadow-inner">
                    <div
                      style={{ width: `${diskUsedPercent}%` }}
                      className={`h-full transition-all duration-500 rounded-full ${isDiskCritical ? 'bg-rose-500' : 'bg-amber-500'}`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[9px] font-mono leading-none tracking-tight">
                    <span className="font-extrabold">{diskUsedPercent}%</span>
                    <span>{diskSpaceInfo.freeGB >= 1 ? `${diskSpaceInfo.freeGB}GB` : `${diskSpaceInfo.freeMB}MB`}</span>
                  </div>
                </div>
              ) : (
                /* Estado normal limpio y compacto */
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  {diskSpaceInfo.freeGB >= 1 ? `${diskSpaceInfo.freeGB} GB` : `${diskSpaceInfo.freeMB} MB`}
                </span>
              )}
            </div>
          )}

          {/* Clock */}
          {currentUser.permissions?.uiVisibility?.showLiveClockWidget !== false && (
            <div className="hidden sm:flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-white border border-slate-900/[0.08] dark:bg-slate-800 dark:border-white/[0.09] text-[13px] font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
              <Clock className="w-3.5 h-3.5 text-indigo-500" />
              <span>{formattedTime}</span>
            </div>
          )}

          {/* Active alerts icon */}
          {onOpenSyncModal && currentUser.permissions?.canSyncWithCentralServer !== false && currentUser.permissions?.uiVisibility?.showBranchSyncButton !== false && (
            <button
              type="button"
              onClick={onOpenSyncModal}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 p-2 rounded-xl border border-slate-900/[0.08] bg-white text-slate-700 hover:bg-slate-50 dark:border-white/[0.09] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 relative"
              title="Alertas & Sincronización de Red"
              aria-label="Alertas de Red"
            >
              <Radio className="w-3.5 h-3.5 text-emerald-500" />
              <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-emerald-500 motion-safe:animate-ping" />
            </button>
          )}

          {/* Acceso Directo a Configuración de Impresora y Papel Térmico */}
          {onOpenPrinterModal && (currentUser.permissions?.canConfigurePrinters ?? currentUser.permissions?.canEditBusinessInfo ?? (currentUser.role === 'master')) && currentUser.permissions?.uiVisibility?.showPrinterConfigModule !== false && (
            <button
              type="button"
              onClick={onOpenPrinterModal}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 p-2 rounded-xl border border-slate-900/[0.08] bg-white text-slate-700 hover:bg-slate-50 dark:border-white/[0.09] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 relative"
              title="Configuración de Impresora Térmica (80mm/58mm)"
              aria-label="Configuración de Impresora"
            >
              <Printer className="w-3.5 h-3.5 text-amber-500" />
            </button>
          )}

          {/* Acceso Directo a Apertura de Cajón Monedero / Gaveta */}
          {onOpenCashDrawer && currentUser.permissions?.canOpenCashDrawerWithoutSale !== false && currentUser.permissions?.uiVisibility?.showOpenCashDrawerButton !== false && (
            <button
              type="button"
              onClick={onOpenCashDrawer}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 p-2 rounded-xl border border-slate-900/[0.08] bg-white text-slate-700 hover:bg-slate-50 dark:border-white/[0.09] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 relative hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
              title="Abrir Cajón Monedero / Gaveta (Pulso directo a impresora)"
              aria-label="Abrir Cajón Monedero"
            >
              <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
            </button>
          )}

          {/* Acceso Directo a Mensualidades y Abonados */}
          {onOpenSubscribersModal && (currentUser.permissions?.canViewSubscribers ?? (currentUser.role === 'master' || currentUser.role === 'supervisor')) && currentUser.permissions?.uiVisibility?.showSubscribersTopButton !== false && (
            <button
              type="button"
              onClick={onOpenSubscribersModal}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 p-2 rounded-xl border border-slate-900/[0.08] bg-white text-slate-700 hover:bg-slate-50 dark:border-white/[0.09] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 relative hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
              title="Gestión de Mensualidades y Abonados"
              aria-label="Mensualidades y Abonados"
            >
              <Users className="w-3.5 h-3.5 text-emerald-500" />
            </button>
          )}

          {/* Acceso Directo a Paquetes de Sincronización si hay cambios pendientes */}
          {pendingCentralUpdatesCount > 0 && currentUser.permissions?.canSyncWithCentralServer !== false && currentUser.permissions?.uiVisibility?.showBranchSyncButton !== false && (
            <button
              type="button"
              onClick={() => setActiveView('branch_sync', 'central')}
              className="min-h-[44px] px-3.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 dark:border-amber-500/30 dark:text-amber-300 transition-colors cursor-pointer text-xs flex items-center gap-1.5 motion-safe:animate-pulse focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              title={`${pendingCentralUpdatesCount} paquete(s) de cambios y parámetros listos para aplicar en esta sucursal`}
            >
              <RefreshCw className="w-3.5 h-3.5 text-amber-500" />
              <span className="font-mono text-[11px] font-extrabold">{pendingCentralUpdatesCount} cambios</span>
            </button>
          )}

          {/* Acceso Directo a Actualización de Software si hay versión nueva */}
          {softwareUpdateAvailable && currentUser.permissions?.canPerformAppUpdates !== false && currentUser.permissions?.uiVisibility?.showAppUpdaterButton !== false && (
            <button
              type="button"
              onClick={() => setActiveView('software_updater', 'updates')}
              className="min-h-[44px] min-w-[44px] justify-center px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer text-xs flex items-center gap-1.5 motion-safe:animate-pulse font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              title="Nueva versión de software disponible. Clic para actualizar."
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden xl:inline text-[11px]">Actualizar Sistema</span>
            </button>
          )}

          {/* Acceso Directo a FarmaDesk / Escritorio Remoto */}
          {currentUser.permissions?.canViewVncRemoteDesktop !== false && currentUser.permissions?.uiVisibility?.showVncRemoteDesktopButton !== false && (
            <button
              type="button"
              onClick={() => handleSwitchView('vnc_remote')}
              className={`min-h-[44px] min-w-[44px] justify-center px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                activeView === 'vnc_remote'
                  ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-500'
                  : 'bg-white hover:bg-indigo-50 border-slate-900/[0.08] text-slate-800 dark:bg-slate-800 dark:hover:bg-indigo-500/10 dark:border-white/[0.09] dark:text-slate-200'
              }`}
              title="Consola de Escritorio Remoto FarmaDesk Pro"
              aria-label="FarmaDesk Remoto"
            >
              <Laptop className="w-3.5 h-3.5 text-indigo-500" />
              <span className="hidden xl:inline text-[11px]">FarmaDesk</span>
            </button>
          )}

          {/* Theme Mode & Scope Dropdown (Ventana Activa vs. Todo el Proyecto) */}
          <ThemeToggleDropdown isDarkMode={isDarkMode} />

          {/* Contrast Selector */}
          {onSelectContrastLevel && (
            <button
              type="button"
              onClick={() => {
                const levels: ContrastLevel[] = ['low', 'medium', 'high'];
                const nextIdx = (levels.indexOf(contrastLevel) + 1) % levels.length;
                onSelectContrastLevel(levels[nextIdx]);
              }}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 p-2 rounded-xl border border-slate-900/[0.08] bg-white text-slate-700 hover:bg-slate-50 dark:border-white/[0.09] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 px-3"
              title={`Contraste: ${contrastLevel.toUpperCase()}`}
            >
              <Sliders className="w-3.5 h-3.5 text-indigo-500" />
              <span className="text-[10px] font-mono font-bold uppercase">
                {contrastLevel === 'high' ? 'AAA' : contrastLevel === 'medium' ? 'AA' : 'A'}
              </span>
            </button>
          )}

          {/* Sound Toggle */}
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
              soundEnabled
                ? 'bg-white hover:bg-slate-50 text-slate-700 border-slate-900/[0.08] dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-white/[0.09]'
                : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-300'
            }`}
            title={soundEnabled ? 'Sonido activado' : 'Sonido silenciado'}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {/* Lock Terminal */}
          {onLockTerminal && (
            <button
              type="button"
              onClick={onLockTerminal}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 p-2 rounded-xl border border-slate-900/[0.08] bg-white text-slate-700 hover:bg-slate-50 dark:border-white/[0.09] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
              title="Bloquear Terminal"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
