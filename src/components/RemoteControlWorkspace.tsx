import React, { useState } from 'react';
import {
  Monitor,
  Radio,
  Zap,
  CheckCircle2,
  Building2,
  MapPin,
  Send,
  Terminal,
  BookOpen
} from 'lucide-react';
import { BranchLocation, SystemUser, RemoteExecutionOrder, RemoteCommandType } from '../types';
import { playSound } from '../utils/audio';
import { testRemoteBranch, RemoteTestResult } from '../services/remoteControlService';

interface ActiveRemoteSession {
  branchId: string;
  branchName: string;
  city: string;
  ipAddress: string;
  connectedAt: string;
  pingMs: number;
  mode: 'system' | 'desktop';
}

interface RemoteControlWorkspaceProps {
  branches: BranchLocation[];
  activeRemoteSession: ActiveRemoteSession | null;
  onConnectRemoteBranch: (branch: BranchLocation, mode: 'system' | 'desktop') => void;
  onExitRemoteSession: () => void;
  onExecuteRemoteOrder: (order: Omit<RemoteExecutionOrder, 'id' | 'commandNumber' | 'issuedAt' | 'status'>) => void;
  remoteOrders: RemoteExecutionOrder[];
  currentUser: SystemUser;
  onOpenDocsModal?: () => void;
}

export const RemoteControlWorkspace: React.FC<RemoteControlWorkspaceProps> = ({
  branches,
  activeRemoteSession,
  onConnectRemoteBranch,
  onExitRemoteSession,
  onExecuteRemoteOrder,
  remoteOrders,
  currentUser,
  onOpenDocsModal
}) => {
  const [testingBranchId, setTestingBranchId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, RemoteTestResult>>({});
  const [connectingBranchId, setConnectingBranchId] = useState<string | null>(null);

  // Estados del despachador de órdenes
  const [targetBranchId, setTargetBranchId] = useState<string>(branches[0]?.id || 'all');
  const [commandType, setCommandType] = useState<RemoteCommandType>('ping_telemetry');
  const [customMsg, setCustomMsg] = useState('Notificación de Control Central: Operación nominal y sin novedades.');
  const [isExecuting, setIsExecuting] = useState(false);

  const handleTestIp = async (branch: BranchLocation) => {
    setTestingBranchId(branch.id);
    playSound('beep');
    try {
      const res = await testRemoteBranch(branch);
      setTestResults(prev => ({ ...prev, [branch.id]: res }));
      playSound('success');
    } catch {
      // fallback
    } finally {
      setTestingBranchId(null);
    }
  };

  const handleConnect = (branch: BranchLocation, mode: 'system' | 'desktop') => {
    setConnectingBranchId(`${branch.id}-${mode}`);
    playSound('beep');
    setTimeout(() => {
      onConnectRemoteBranch(branch, mode);
      setConnectingBranchId(null);
    }, 900);
  };

  const handleDispatchOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setIsExecuting(true);
    playSound('beep');

    const targetB = branches.find(b => b.id === targetBranchId);
    const targetBranchName = targetBranchId === 'all' ? 'Todas las Sedes' : (targetB?.name || 'Sucursal');

    setTimeout(() => {
      onExecuteRemoteOrder({
        branchId: targetBranchId,
        branchName: targetBranchName,
        commandType: commandType,
        title: `Orden Remota: ${commandType}`,
        description: customMsg,
        parameters: { message: customMsg },
        issuedBy: currentUser.name || 'Administrador Central'
      });
      setIsExecuting(false);
      playSound('success');
    }, 600);
  };

  return (
    <div className="space-y-6">
      {/* Encabezado Principal del Módulo */}
      <div className="wz-surface bg-gradient-to-b from-white to-slate-50/60 dark:from-slate-900 dark:to-slate-900/80 border border-slate-900/[0.06] dark:border-white/[0.07] rounded-[22px] p-5 shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-200 dark:border-blue-500/30">
              Módulo de Asistencia & Control Central
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
              Protocolo RFB/VNC & Tunnel TLS
            </span>
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Monitor className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            Consola de Control Remoto & Escritorio VNC de Sedes
          </h2>
          <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
            Acceda en tiempo real a las sucursales para asistencia de pantalla completa VNC o concurrencia transparente sobre el sistema POS sin interferir con la caja.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {onOpenDocsModal && (
            <button
              type="button"
              onClick={onOpenDocsModal}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-100 text-sm font-semibold transition cursor-pointer flex items-center gap-2"
              title="Ver Guía de Scripts .BAT y Orden de Ejecución"
            >
              <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>📚 Guía & Documentación .BAT</span>
            </button>
          )}

          {activeRemoteSession && (
            <div className="bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/15 dark:border-emerald-500/30 p-3 rounded-xl flex items-center gap-3">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 motion-safe:animate-pulse shrink-0" />
              <div>
                <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">SESIÓN ACTIVA: {activeRemoteSession.branchName}</div>
                <div className="text-xs font-mono text-emerald-800 dark:text-emerald-300">
                  IP: {activeRemoteSession.ipAddress} • {activeRemoteSession.mode === 'system' ? 'Sistema POS' : 'Escritorio VNC'}
                </div>
              </div>
              <button
                type="button"
                onClick={onExitRemoteSession}
                className="min-h-[44px] px-3.5 rounded-xl text-sm font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer transition"
              >
                Desconectar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Grid de Sucursales Registradas con Estado y Controles Remotos */}
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            Directorio de Sedes ({branches.length}) & Acceso Remoto
          </h3>
          <span className="text-xs text-slate-600 dark:text-slate-400">Verificando en red local y nube</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {branches.map(branch => {
            const result = testResults[branch.id];
            const isTesting = testingBranchId === branch.id;
            const isConnectingSystem = connectingBranchId === `${branch.id}-system`;
            const isConnectingDesktop = connectingBranchId === `${branch.id}-desktop`;
            const isCurrentActive = activeRemoteSession?.branchId === branch.id;

            return (
              <div
                key={branch.id}
                className={`wz-surface rounded-2xl p-4 transition space-y-3 flex flex-col justify-between shadow-[0_1px_2px_rgba(15,23,42,.05),0_10px_24px_-16px_rgba(15,23,42,.3)] border ${
                  isCurrentActive
                    ? 'bg-emerald-50/40 dark:bg-emerald-500/5 border-emerald-400 dark:border-emerald-500/50'
                    : 'bg-white dark:bg-slate-900 border-slate-900/[0.06] dark:border-white/[0.07]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-mono font-semibold bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-blue-200 px-2 py-0.5 rounded-lg border border-blue-200 dark:border-blue-500/30 shrink-0">
                        {branch.code}
                      </span>
                      <h4 className="font-bold text-slate-900 dark:text-white text-sm truncate">{branch.name}</h4>
                    </div>
                    <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                      branch.status === 'online' || isCurrentActive
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/30'
                        : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30'
                    }`}>
                      {branch.status === 'online' || isCurrentActive ? '🟢 En Línea' : '🟠 Esperando'}
                    </span>
                  </div>

                  <p className="text-[13px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5 mb-2.5">
                    <MapPin className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{branch.city} — {branch.address}</span>
                  </p>

                  <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">Host / Puerto:</span>
                      <span className="font-mono font-semibold text-sky-800 dark:text-sky-300 tabular-nums">{branch.ipAddress || '192.168.1.100'}:{branch.port || 3000}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">ID FarmaDesk Pro:</span>
                      <span className="font-mono font-semibold text-blue-800 dark:text-blue-300 tabular-nums">{branch.farmadeskId || branch.rustdeskId || branch.anydeskId || 'N/A'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">Bodega:</span>
                      <span className="text-slate-800 dark:text-slate-200 font-medium truncate max-w-[140px]">{branch.warehouseName || 'General'}</span>
                    </div>
                  </div>

                  {/* Resultado del Test IP */}
                  {result && (
                    <div className="mt-2.5 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200 text-xs flex items-center justify-between gap-2">
                      <span>{result.message}</span>
                      <span className="font-semibold tabular-nums bg-emerald-100 dark:bg-emerald-500/20 px-2 py-0.5 rounded-lg text-xs shrink-0">{result.latencyMs}ms</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                  <button
                    type="button"
                    onClick={() => handleTestIp(branch)}
                    disabled={isTesting}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <Zap className={`w-4 h-4 text-amber-600 dark:text-amber-400 ${isTesting ? 'animate-spin' : ''}`} />
                    <span>{isTesting ? 'Probando IP...' : 'Probar Latencia IP & Puertos'}</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleConnect(branch, 'system')}
                      disabled={isConnectingSystem}
                      className="min-h-[44px] rounded-xl text-sm font-semibold bg-gradient-to-b from-emerald-600 to-emerald-700 hover:-translate-y-0.5 dark:from-emerald-500 dark:to-emerald-600 text-white shadow-[0_10px_20px_-10px_rgba(5,150,105,.8)] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
                      title="Ingresar concurrentemente al sistema de taquilla y cobro de esta sede"
                    >
                      <Radio className="w-4 h-4" />
                      <span>{isConnectingSystem ? 'Conectando...' : 'Sistema POS'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleConnect(branch, 'desktop')}
                      disabled={isConnectingDesktop}
                      className="min-h-[44px] rounded-xl text-sm font-semibold bg-gradient-to-b from-blue-600 to-blue-700 hover:-translate-y-0.5 dark:from-blue-500 dark:to-blue-600 text-white shadow-[0_10px_20px_-10px_rgba(29,78,216,.8)] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
                      title="Abrir escritorio remoto FarmaDesk Pro con control interactivo de pantalla y comandos"
                    >
                      <Monitor className="w-4 h-4" />
                      <span>{isConnectingDesktop ? 'Abriendo...' : '🖥️ FarmaDesk Pro'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Panel Despachador de Comandos y Órdenes Remotas */}
      <div className="wz-surface bg-gradient-to-b from-white to-slate-50/60 dark:from-slate-900 dark:to-slate-900/80 border border-slate-900/[0.06] dark:border-white/[0.07] rounded-[22px] p-5 shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] space-y-4">
        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Terminal className="w-5 h-5 text-blue-700 dark:text-blue-400" />
          Despachador de Comandos Remotos & Difusión Central
        </h3>

        <form onSubmit={handleDispatchOrder} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div>
            <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">Sede Destino:</label>
            <select
              value={targetBranchId}
              onChange={(e) => setTargetBranchId(e.target.value)}
              className="w-full min-h-[48px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl px-3.5 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 cursor-pointer"
            >
              <option value="all">🌐 Todas las Sedes ({branches.length})</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.code} - {b.name} ({b.city})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">Tipo de Orden Remota:</label>
            <select
              value={commandType}
              onChange={(e) => setCommandType(e.target.value as RemoteCommandType)}
              className="w-full min-h-[48px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl px-3.5 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 cursor-pointer"
            >
              <option value="ping_telemetry">📡 Telemetría y Latencia</option>
              <option value="force_full_sync">🔄 Forzar Sincronización Inmediata</option>
              <option value="restart_pos_app">⚡ Reiniciar Servicio POS</option>
              <option value="backup_db_now">💾 Copia de Seguridad Instantánea</option>
              <option value="broadcast_message">📢 Enviar Notificación a Pantalla Cajero</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={isExecuting}
              className="w-full min-h-[48px] rounded-2xl text-sm font-bold bg-gradient-to-b from-blue-600 to-blue-700 hover:-translate-y-0.5 dark:from-blue-500 dark:to-blue-600 text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition"
            >
              <Send className={`w-4 h-4 ${isExecuting ? 'animate-pulse' : ''}`} />
              <span>{isExecuting ? 'Transmitiendo...' : 'Despachar Orden Remota'}</span>
            </button>
          </div>
        </form>

        {/* Historial de Comandos Recientes */}
        {remoteOrders.length > 0 && (
          <div className="space-y-2.5 pt-4 border-t border-slate-200/70 dark:border-slate-800">
            <h4 className="text-[13px] font-medium text-slate-600 dark:text-slate-400">Últimas Órdenes Despachadas:</h4>
            <div className="space-y-1.5 max-h-48 overflow-y-auto no-scrollbar text-sm">
              {remoteOrders.slice(0, 5).map(ord => (
                <div key={ord.id} className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-slate-800 dark:text-slate-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="font-mono font-semibold text-blue-800 dark:text-blue-300 shrink-0">{ord.commandNumber}</span>
                    <span>→ {ord.branchName}</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 shrink-0">
                    <span>{ord.resultMessage || 'OK'}</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">{ord.executionTimeMs}ms</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
