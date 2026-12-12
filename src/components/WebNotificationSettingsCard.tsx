import React, { useState, useEffect } from 'react';
import { 
  Bell, 
  BellOff, 
  AlertTriangle, 
  Volume2, 
  Package, 
  Building2, 
  Sparkles,
} from 'lucide-react';
import { 
  webNotificationService, 
  WebNotificationConfig 
} from '../services/webNotificationService';

interface WebNotificationSettingsCardProps {
  onTestNotificationSuccess?: () => void;
  className?: string;
}

export const WebNotificationSettingsCard: React.FC<WebNotificationSettingsCardProps> = ({
  onTestNotificationSuccess,
  className = ''
}) => {
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    webNotificationService.getPermission()
  );
  const [config, setConfig] = useState<WebNotificationConfig>(
    webNotificationService.getConfig()
  );
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    const unsub = webNotificationService.subscribe((newConfig, newPermission) => {
      setConfig(newConfig);
      setPermission(newPermission);
    });
    return () => unsub();
  }, []);

  const handleRequestPermission = async () => {
    const result = await webNotificationService.requestPermission();
    setPermission(result);
  };

  const handleToggle = (key: keyof WebNotificationConfig) => {
    webNotificationService.updateConfig({
      [key]: !config[key]
    });
  };

  const handleTest = async () => {
    setIsTesting(true);
    const success = await webNotificationService.testNotification();
    setIsTesting(false);
    if (success && onTestNotificationSuccess) {
      onTestNotificationSuccess();
    }
  };

  const isGranted = permission === 'granted';
  const isDenied = permission === 'denied';
  const isDefault = permission === 'default';
  const isUnsupported = permission === 'unsupported';

  return (
    <div className={`wz-surface p-5 rounded-[22px] bg-gradient-to-b from-white to-slate-50/60 dark:from-slate-900 dark:to-slate-900/80 border border-slate-900/[0.06] dark:border-white/[0.07] shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] space-y-4 ${className}`}>
      {/* Header with Permission Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 ${
            isGranted 
              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800' 
              : isDenied 
              ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800' 
              : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800'
          }`}>
            {isGranted ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Notificaciones Web (HTML5 Notification API)
              </h4>
              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                isGranted
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : isDenied
                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  : isUnsupported
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
              }`}>
                {isGranted ? 'ACTIVO (PERMITIDO)' : isDenied ? 'BLOQUEADO' : isUnsupported ? 'NO SOPORTADO' : 'PENDIENTE'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Alertas nativas de escritorio para cambios en sucursales y paquetes recibidos desde la Central.
            </p>
          </div>
        </div>

        {/* Action Button */}
        <div className="flex items-center gap-2 shrink-0">
          {isDefault && (
            <button
              type="button"
              onClick={handleRequestPermission}
              className="min-h-[44px] px-4 rounded-xl text-sm font-semibold bg-gradient-to-b from-blue-600 to-blue-700 hover:-translate-y-0.5 dark:from-blue-500 dark:to-blue-600 text-white flex items-center gap-1.5 shadow-[0_10px_20px_-10px_rgba(29,78,216,.8)] transition cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Habilitar Permiso</span>
            </button>
          )}

          {isGranted && (
            <button
              type="button"
              onClick={handleTest}
              disabled={isTesting}
              className="min-h-[44px] px-4 rounded-xl text-sm font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{isTesting ? 'Enviando...' : 'Probar Notificación'}</span>
            </button>
          )}

          {isDenied && (
            <span className="min-h-[44px] text-sm font-medium text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-500/10 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-500/30 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Permiso bloqueado en navegador</span>
            </span>
          )}
        </div>
      </div>

      {/* Granular Notification Switches */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-200/70 dark:border-slate-800">
        {/* Switch 1: Sucursales Críticas */}
        <label className={`wz-tile p-3.5 rounded-2xl border flex items-start gap-3 cursor-pointer transition ${
          config.alertOnBranchOffline 
            ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30 text-slate-900 dark:text-slate-100' 
            : 'bg-white border-slate-200 dark:bg-slate-800/60 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:-translate-y-px'
        }`}>
          <input
            type="checkbox"
            checked={config.alertOnBranchOffline}
            onChange={() => handleToggle('alertOnBranchOffline')}
            className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
          />
          <div className="text-sm">
            <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
              <Building2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Estado de Sucursales</span>
            </div>
            <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
              Alertar inmediatamente si una sede pasa a desconectada u offline.
            </p>
          </div>
        </label>

        {/* Switch 2: Paquetes Centrales */}
        <label className={`wz-tile p-3.5 rounded-2xl border flex items-start gap-3 cursor-pointer transition ${
          config.alertOnPendingPackages 
            ? 'bg-blue-50 border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/30 text-slate-900 dark:text-slate-100' 
            : 'bg-white border-slate-200 dark:bg-slate-800/60 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:-translate-y-px'
        }`}>
          <input
            type="checkbox"
            checked={config.alertOnPendingPackages}
            onChange={() => handleToggle('alertOnPendingPackages')}
            className="mt-0.5 w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300"
          />
          <div className="text-sm">
            <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
              <Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Paquetes de la Central</span>
            </div>
            <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
              Avisar cuando se reciban nuevas versiones, tarifas o parches pendientes.
            </p>
          </div>
        </label>

        {/* Switch 3: Audio de Notificación */}
        <label className={`wz-tile p-3.5 rounded-2xl border flex items-start gap-3 cursor-pointer transition ${
          config.playSound 
            ? 'bg-amber-50 border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 text-slate-900 dark:text-slate-100' 
            : 'bg-white border-slate-200 dark:bg-slate-800/60 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:-translate-y-px'
        }`}>
          <input
            type="checkbox"
            checked={config.playSound}
            onChange={() => handleToggle('playSound')}
            className="mt-0.5 w-4 h-4 rounded text-amber-600 focus:ring-amber-500 border-slate-300"
          />
          <div className="text-sm">
            <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
              <Volume2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Sonido de Alerta</span>
            </div>
            <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
              Reproducir tono audible al desplegar la notificación en pantalla.
            </p>
          </div>
        </label>
      </div>
    </div>
  );
};
