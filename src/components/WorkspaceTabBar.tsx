import React, { useState, useRef, useEffect } from 'react';
import { 
  Car, 
  DollarSign, 
  BarChart3, 
  Users, 
  Map, 
  Camera, 
  Server, 
  Plus, 
  X, 
  Printer, 
  ShieldAlert, 
  CheckCircle2, 
  Pin, 
  Layers, 
  ChevronDown, 
  RotateCcw, 
  Building2,
} from 'lucide-react';
import { ActiveWorkspaceView, WorkspaceCategory } from '../types/routes';

export interface WorkspaceTabItem {
  id: string;
  title: string;
  view: ActiveWorkspaceView;
  category: WorkspaceCategory;
  statusBadge?: string;
  statusVariant?: 'success' | 'warning' | 'info' | 'neutral' | 'danger';
  hasUnsavedChanges?: boolean;
  isPinned?: boolean;
  ticketPlate?: string;
  createdAt: number;
}

interface WorkspaceTabBarProps {
  tabs: WorkspaceTabItem[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: (view: ActiveWorkspaceView, category?: WorkspaceCategory, customTitle?: string) => void;
  isPrinting?: boolean;
  lastPrintedInfo?: {
    ticketNumber?: string;
    plate?: string;
    timestamp: Date;
    success: boolean;
    printerName?: string;
  } | null;
  onReprintLast?: () => void;
  hasLastTicketToReprint?: boolean;
}

export const WorkspaceTabBar: React.FC<WorkspaceTabBarProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
  isPrinting = false,
  lastPrintedInfo = null,
  onReprintLast,
  hasLastTicketToReprint = false,
}) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [tabToConfirmClose, setTabToConfirmClose] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Keyboard shortcut listener: Alt+1..9 to switch tabs, Alt+T for new tab, Alt+W to close active
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Check for Alt+1..9
      if (e.altKey && !e.ctrlKey && !e.shiftKey) {
        const num = parseInt(e.key, 10);
        if (!isNaN(num) && num >= 1 && num <= tabs.length) {
          e.preventDefault();
          onSelectTab(tabs[num - 1].id);
          return;
        }
        if (e.key.toLowerCase() === 't') {
          e.preventDefault();
          onNewTab('operations', 'operations', `Patio POS #${tabs.length + 1}`);
          return;
        }
        if (e.key.toLowerCase() === 'w') {
          e.preventDefault();
          const activeTab = tabs.find(t => t.id === activeTabId);
          if (activeTab && !activeTab.isPinned) {
            handleCloseClick(activeTab.id, activeTab.hasUnsavedChanges);
          }
          return;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tabs, activeTabId, onSelectTab, onNewTab]);

  const handleCloseClick = (tabId: string, hasUnsavedChanges?: boolean) => {
    if (hasUnsavedChanges) {
      setTabToConfirmClose(tabId);
    } else {
      onCloseTab(tabId);
    }
  };

  const getTabIcon = (view: ActiveWorkspaceView) => {
    const iconClass = "w-3.5 h-3.5 shrink-0";
    switch (view) {
      case 'operations':
        return <Car className={iconClass} />;
      case 'map':
      case 'spots':
        return <Map className={iconClass} />;
      case 'cash':
      case 'cash_history':
        return <DollarSign className={iconClass} />;
      case 'reports':
        return <BarChart3 className={iconClass} />;
      case 'subscribers':
      case 'pos_products':
      case 'pos_sale':
      case 'pos_inventory':
      case 'pos_purchases':
        return <Users className={iconClass} />;
      case 'anpr_camera':
        return <Camera className={iconClass} />;
      case 'central_hub':
      case 'branches':
      case 'branch_sync':
        return <Server className={iconClass} />;
      case 'agreements':
        return <Building2 className={iconClass} />;
      default:
        return <Layers className={iconClass} />;
    }
  };

  const getBadgeStyle = (variant?: 'success' | 'warning' | 'info' | 'neutral' | 'danger') => {
    switch (variant) {
      case 'success':
        return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/25';
      case 'warning':
        return 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/25 animate-pulse';
      case 'danger':
        return 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/25';
      case 'info':
        return 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/25';
      default:
        return 'bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';
    }
  };

  return (
    <div className="pk-workspace-tabbar w-full bg-[var(--bg-surface-1)] border-b border-slate-900/[0.06] dark:border-white/[0.07] px-2 sm:px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto select-none backdrop-blur-md sticky top-0 z-20">
      {/* Tabs Container */}
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 max-w-[calc(100vw-280px)]">
        {tabs.map((tab, idx) => {
          const isActive = tab.id === activeTabId;
          const shortcutNum = idx + 1 <= 9 ? idx + 1 : null;

          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`pk-tab-item group relative flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl border text-[13px] font-semibold cursor-pointer transition-colors shrink-0 ${
                isActive
                  ? 'pk-tab-active bg-white text-slate-900 border-slate-900/[0.12] shadow-[0_1px_2px_rgba(15,23,42,.05),0_10px_24px_-16px_rgba(15,23,42,.3)] dark:bg-slate-800 dark:text-white dark:border-white/[0.12]'
                  : 'pk-tab-inactive bg-transparent text-slate-700 border-transparent hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              title={`${tab.title} ${shortcutNum ? `(Alt+${shortcutNum})` : ''}`}
            >
              {/* Active Tab Accent Bar */}
              {isActive && (
                <span className="absolute bottom-1 left-3 right-3 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full" />
              )}

              {/* Hardware LED Station Dot */}
              <span className={`w-2 h-2 rounded-full shrink-0 ${
                isActive
                  ? 'bg-emerald-500 motion-safe:animate-pulse'
                  : tab.hasUnsavedChanges
                  ? 'bg-amber-500'
                  : 'bg-slate-400 dark:bg-slate-500 opacity-60'
              }`} />

              {/* Icon & Title */}
              <div className="flex items-center gap-1.5">
                <span className={`${isActive ? 'text-blue-700 dark:text-blue-300' : 'text-slate-500 dark:text-slate-400'}`}>
                  {getTabIcon(tab.view)}
                </span>
                <span className="truncate max-w-[130px] sm:max-w-[160px] font-bold">
                  {tab.title}
                </span>
              </div>

              {/* Status Badge */}
              {tab.statusBadge && (
                <span className={`text-xs px-2 py-0.5 rounded-full font-semibold border ${getBadgeStyle(tab.statusVariant)}`}>
                  {tab.statusBadge}
                </span>
              )}

              {/* Unsaved Changes Indicator Dot */}
              {tab.hasUnsavedChanges && (
                <span 
                  className="w-2 h-2 rounded-full bg-amber-500 ring-2 ring-amber-500/30 motion-safe:animate-pulse" 
                  title="Esta pestaña contiene datos o un proceso sin finalizar" 
                />
              )}

              {/* Shortcut hint */}
              {shortcutNum && (
                <span className="hidden md:inline-block text-xs font-mono px-1.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-semibold">
                  Alt+{shortcutNum}
                </span>
              )}

              {/* Pin or Close Button */}
              {tab.isPinned ? (
                <Pin className="w-3 h-3 text-slate-500 dark:text-slate-400 opacity-60 ml-0.5" />
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCloseClick(tab.id, tab.hasUnsavedChanges);
                  }}
                  className="min-h-[28px] min-w-[28px] rounded-lg flex items-center justify-center text-slate-500 hover:text-rose-700 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-300 dark:hover:bg-rose-500/10 transition-colors ml-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                  title="Cerrar pestaña (Alt+W)"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        {/* Quick "+" Add Tab Button */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="pk-add-tab-btn flex items-center gap-1.5 min-h-[44px] min-w-[44px] justify-center px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            title="Abrir nueva pestaña independiente (Alt+T)"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Nueva Estación</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>

          {/* Dropdown Menu for New Tab */}
          {isDropdownOpen && (
            <div className="wz-surface absolute left-0 mt-1.5 w-72 bg-white dark:bg-slate-900 border border-slate-900/[0.06] dark:border-white/[0.07] rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] p-1.5 z-50 animate-in fade-in slide-in-from-top-2 text-[13px]">
              <div className="px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                Abrir en Nueva Pestaña
              </div>

              <button
                type="button"
                onClick={() => {
                  onNewTab('operations', 'operations', `Patio POS #${tabs.length + 1}`);
                  setIsDropdownOpen(false);
                }}
                className="min-h-[44px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-slate-800 dark:text-slate-200 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                <div className="w-6 h-6 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
                  <Car className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-bold">Patio POS (Entrada y Salida)</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-normal">Terminal operativa de parqueadero</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onNewTab('subscribers', 'operations', 'Mensualidades y Abonados');
                  setIsDropdownOpen(false);
                }}
                className="min-h-[44px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-slate-800 dark:text-slate-200 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                <div className="w-6 h-6 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                  <Users className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-bold">Abonados / Mensualidades</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-normal">Suscripciones y cobro mensual</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onNewTab('cash', 'finance', 'Arqueo de Turno y Caja');
                  setIsDropdownOpen(false);
                }}
                className="min-h-[44px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-slate-800 dark:text-slate-200 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                <div className="w-6 h-6 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
                  <DollarSign className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-bold">Arqueo y Movimientos de Caja</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-normal">Control de bóveda y cierre de turno</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onNewTab('reports', 'reports', 'Reportes y Cierre Z');
                  setIsDropdownOpen(false);
                }}
                className="min-h-[44px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-slate-800 dark:text-slate-200 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                <div className="w-6 h-6 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold">
                  <BarChart3 className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-bold">Reportes en Tiempo Real</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-normal">Estadísticas, ocupación y ventas</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onNewTab('map', 'operations', 'Mapa de Plazas');
                  setIsDropdownOpen(false);
                }}
                className="min-h-[44px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-slate-800 dark:text-slate-200 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                <div className="w-6 h-6 rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center font-bold">
                  <Map className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-bold">Mapa de Plazas / Celdas</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-normal">Visualización espacial de cupos</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onNewTab('anpr_camera', 'operations', 'Cámaras ANPR LPR');
                  setIsDropdownOpen(false);
                }}
                className="min-h-[44px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-slate-800 dark:text-slate-200 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                <div className="w-6 h-6 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 flex items-center justify-center font-bold">
                  <Camera className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-bold">Cámaras IP / ANPR LPR</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-normal">Reconocimiento automático de placas</div>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right Action Tools: Print Status & Quick Reprint */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Real-time Thermal Print Feedback Badge */}
        {isPrinting ? (
          <div className="pk-print-status-active flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200 text-[13px] font-semibold motion-safe:animate-pulse">
            <Printer className="w-3.5 h-3.5 motion-safe:animate-bounce" />
            <span className="hidden sm:inline">Enviando a impresora...</span>
          </div>
        ) : lastPrintedInfo ? (
          <div className="pk-print-status-success hidden md:flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300 text-[13px] font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span className="truncate max-w-[120px]">
              {lastPrintedInfo.plate ? `Recibo ${lastPrintedInfo.plate}` : 'Recibo impreso'}
            </span>
          </div>
        ) : null}

        {/* Quick Reprint Button (Ctrl+P / F8) */}
        {hasLastTicketToReprint && onReprintLast && (
          <button
            type="button"
            onClick={onReprintLast}
            className="pk-reprint-btn flex items-center gap-1.5 min-h-[44px] min-w-[44px] justify-center px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-600 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            title="Reimprimir el último recibo o ticket generado por atasco de papel (F8)"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
            <span className="hidden lg:inline">Reimprimir Último</span>
            <span className="hidden sm:inline lg:hidden">Reimprimir</span>
          </button>
        )}
      </div>

      {/* Confirmation Modal when Closing Tab with Unsaved Changes */}
      {tabToConfirmClose && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="wz-surface bg-white dark:bg-slate-900 border border-slate-900/[0.06] dark:border-white/[0.07] rounded-[22px] p-5 max-w-sm w-full shadow-2xl space-y-3">
            <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400 font-bold">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h4 className="text-sm">¿Cerrar pestaña en proceso?</h4>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Esta pestaña contiene una operación a medio llenar o datos sin guardar. Si la cierras, los cambios temporales de esta pestaña se descartarán.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTabToConfirmClose(null)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Continuar trabajando
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseTab(tabToConfirmClose);
                  setTabToConfirmClose(null);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold cursor-pointer"
              >
                Cerrar Pestaña
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
