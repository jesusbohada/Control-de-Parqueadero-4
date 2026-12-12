import React, { useEffect, useState } from 'react';
import { 
  Barcode, 
  AlertTriangle, 
  XCircle, 
  Sparkles, 
  X,
  HelpCircle,
  AlertOctagon,
  Search
} from 'lucide-react';
import { BarcodeScanEventData, barcodeScannerService } from '../services/barcodeScannerService';
import { formatCurrency } from '../utils/billing';

interface BarcodeScanToastProps {
  onDismiss?: () => void;
  className?: string;
}

export const BarcodeScanToast: React.FC<BarcodeScanToastProps> = ({
  onDismiss,
  className = ''
}) => {
  const [currentEvent, setCurrentEvent] = useState<BarcodeScanEventData | null>(null);
  const [progress, setProgress] = useState<number>(100);
  const [isVisible, setIsVisible] = useState<boolean>(false);

  useEffect(() => {
    const unsub = barcodeScannerService.subscribeScanEvents((event) => {
      const cfg = barcodeScannerService.getConfig();
      if (!cfg.showToastNotification) return;

      setCurrentEvent(event);
      setIsVisible(true);
      setProgress(100);
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (!isVisible || !currentEvent) return;

    // Duración de visualización: 6s para errores (para que el cajero pueda leer el diagnóstico) y 4.5s para éxitos
    const isError = currentEvent.status === 'not_found' || currentEvent.status === 'read_error';
    const duration = isError ? 6500 : 4500;
    const step = 50;

    const interval = setInterval(() => {
      setProgress(prev => {
        const next = prev - (step / duration) * 100;
        if (next <= 0) {
          setIsVisible(false);
          if (onDismiss) onDismiss();
          return 0;
        }
        return next;
      });
    }, step);

    return () => clearInterval(interval);
  }, [isVisible, currentEvent, onDismiss]);

  if (!isVisible || !currentEvent) return null;

  const isSuccess = currentEvent.status === 'active_found';
  const isFastExit = currentEvent.status === 'fast_exit_executed';
  const isPaid = currentEvent.status === 'already_paid';
  const isNotFound = currentEvent.status === 'not_found';
  const isReadError = currentEvent.status === 'read_error';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-4 sm:top-5 right-4 sm:right-6 z-[9999] max-w-lg w-full animate-in slide-in-from-top-4 fade-in duration-300 pointer-events-auto ${className}`}
    >
      <div className={`wz-surface relative overflow-hidden rounded-[22px] p-4 shadow-[0_1px_2px_rgba(15,23,42,.08),0_24px_48px_-20px_rgba(15,23,42,.45)] dark:shadow-[0_24px_48px_-20px_rgba(0,0,0,.85)] border transition ${
        isSuccess
          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-emerald-200 dark:border-emerald-500/40'
          : isFastExit
          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-sky-200 dark:border-sky-500/40'
          : isPaid
          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-amber-200 dark:border-amber-500/40'
          : isReadError
          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-rose-300 dark:border-rose-500/50'
          : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-rose-300 dark:border-rose-500/50'
      }`}>
        
        {/* Laser Sweep Effect Animation */}
        <div className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent ${
          isSuccess ? 'via-emerald-500' : isFastExit ? 'via-sky-500' : isPaid ? 'via-amber-500' : isReadError ? 'via-rose-500' : 'via-rose-500'
        } to-transparent opacity-80`} />

        <div className="flex items-start gap-3.5">
          {/* Status Icon */}
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
            isSuccess
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
              : isFastExit
              ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30'
              : isPaid
              ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
              : isReadError
              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
              : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
          }`}>
            {isSuccess && <Barcode className="w-5 h-5" />}
            {isFastExit && <Sparkles className="w-5 h-5" />}
            {isPaid && <AlertTriangle className="w-5 h-5" />}
            {isReadError && <AlertOctagon className="w-5 h-5" />}
            {isNotFound && <XCircle className="w-5 h-5" />}
          </div>

          {/* Details Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                isSuccess
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/30'
                  : isFastExit
                  ? 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:border-sky-500/30'
                  : isPaid
                  ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30'
                  : isReadError
                  ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-500/30'
                  : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-500/30'
              }`}>
                {isSuccess && 'Lector USB: Ticket Encontrado'}
                {isFastExit && 'Lector USB: Salida Rápida'}
                {isPaid && 'Lector USB: Ticket Ya Liquidado'}
                {isReadError && 'Lector USB: Error de Formato'}
                {isNotFound && 'Lector USB: Ticket No Encontrado'}
              </span>

              <button
                type="button"
                onClick={() => setIsVisible(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                title="Cerrar notificación"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* ========================================================= */}
            {/* CASO 1: ÉXITO - TICKET ACTIVO ENCONTRADO */}
            {/* ========================================================= */}
            {(isSuccess || isFastExit) && (
              <>
                <div className="mt-1.5 flex items-center gap-2">
                  {currentEvent.ticketNumber && (
                    <span className="font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                      #{currentEvent.ticketNumber}
                    </span>
                  )}
                  {currentEvent.plate && (
                    <span className="pk-mini-plate font-plate font-bold text-xs px-2 py-0.5 rounded-lg tracking-wider">
                      {currentEvent.plate}
                    </span>
                  )}
                  {currentEvent.spotCode && (
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      Plaza {currentEvent.spotCode}
                    </span>
                  )}
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 leading-snug">
                  {currentEvent.message}
                </p>

                {currentEvent.totalAmount !== undefined && (
                  <div className="mt-2.5 flex items-center justify-between text-sm pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <span className="text-[13px] font-medium text-slate-600 dark:text-slate-400">Total a Liquidar:</span>
                    <span className="font-display font-bold tabular-nums text-emerald-700 dark:text-emerald-400 text-base">
                      {formatCurrency(currentEvent.totalAmount, currentEvent.currencySymbol || '$')}
                    </span>
                  </div>
                )}
              </>
            )}

            {/* ========================================================= */}
            {/* CASO 2: TICKET YA PAGADO / LIQUIDADO PREVIAMENTE */}
            {/* ========================================================= */}
            {isPaid && (
              <>
                <div className="mt-1.5 flex items-center gap-2">
                  {currentEvent.ticketNumber && (
                    <span className="font-mono font-bold text-sm text-amber-800 dark:text-amber-300 tabular-nums">
                      #{currentEvent.ticketNumber}
                    </span>
                  )}
                  {currentEvent.plate && (
                    <span className="pk-mini-plate font-plate font-bold text-xs px-2 py-0.5 rounded-lg tracking-wider">
                      {currentEvent.plate}
                    </span>
                  )}
                </div>

                <p className="text-sm text-amber-900 dark:text-amber-200 mt-1 leading-snug">
                  {currentEvent.message}
                </p>

                {currentEvent.errorDetails && (
                  <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[13px] text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200 leading-relaxed">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                      <HelpCircle className="w-4 h-4 shrink-0" />
                      <span>{currentEvent.errorDetails.diagnosticHint}</span>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* ========================================================= */}
            {/* CASO 3 & 4: ERROR / NO ENCONTRADO EN PATIO ACTIVO (DISTINTIVO) */}
            {/* ========================================================= */}
            {(isNotFound || isReadError) && (
              <div className="mt-2 space-y-2">
                {/* Código escaneado con formato monospaciado destacado */}
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-rose-50 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/30">
                  <div className="flex items-center gap-2 min-w-0">
                    <Barcode className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
                    <span className="font-mono font-bold text-sm text-rose-900 dark:text-rose-200 tracking-wide truncate">
                      "{currentEvent.rawCode}"
                    </span>
                  </div>
                  <span className="text-xs font-semibold tabular-nums text-rose-800 dark:text-rose-200 bg-rose-100 dark:bg-rose-500/20 px-2 py-0.5 rounded-lg shrink-0 border border-rose-200 dark:border-rose-500/30">
                    {currentEvent.rawCode.length} caracteres
                  </span>
                </div>

                {/* Mensaje de Error & Diagnóstico Visual Claro */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 dark:bg-slate-800/60 dark:border-slate-700 space-y-1 text-sm">
                  <div className="font-semibold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                    <AlertOctagon className="w-4 h-4 shrink-0" />
                    <span>{isReadError ? 'Error en Lectura de Código de Barras' : 'Código No Registrado en Patio'}</span>
                  </div>
                  
                  <p className="text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                    {currentEvent.errorDetails?.diagnosticHint || currentEvent.message}
                  </p>

                  {currentEvent.errorDetails?.actionSuggestion && (
                    <div className="pt-2 mt-1 border-t border-slate-200 dark:border-slate-700 text-xs text-rose-800 dark:text-rose-300 font-medium flex items-center gap-1.5">
                      <Search className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                      <span>Sugerencia: {currentEvent.errorDetails.actionSuggestion}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

          </div>
        </div>

        {/* Progress Bar */}
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-200 dark:bg-slate-800">
          <div 
            className={`h-full transition-all ease-linear ${
              isSuccess ? 'bg-emerald-500' : isFastExit ? 'bg-sky-500' : isPaid ? 'bg-amber-500' : isReadError ? 'bg-fuchsia-500' : 'bg-rose-500'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
};
