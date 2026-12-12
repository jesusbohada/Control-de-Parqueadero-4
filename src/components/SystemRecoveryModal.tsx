import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Database,
  RefreshCw,
  Upload,
  CheckCircle2,
  HardDrive,
  FileText,
  ShieldAlert,
  RotateCcw,
  Clock,
} from 'lucide-react';

export interface BackupItem {
  fileName: string;
  size: number;
  date: string;
  type: string;
  summary: string;
}

export interface IntegrityCheckResult {
  healthy: boolean;
  corrupted: boolean;
  postgresReady: boolean;
  issues: string[];
  tableStats?: Record<string, number>;
  backups: BackupItem[];
  timestamp: string;
}

interface SystemRecoveryModalProps {
  isOpen: boolean;
  integrityData: IntegrityCheckResult | null;
  onClose: () => void;
  onRestoreSuccess: () => void;
  onContinueOffline: () => void;
}

export const SystemRecoveryModal: React.FC<SystemRecoveryModalProps> = ({
  isOpen,
  integrityData,
  onClose,
  onRestoreSuccess,
  onContinueOffline
}) => {
  const [selectedBackup, setSelectedBackup] = useState<string>('');
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [restoreStatus, setRestoreStatus] = useState<{ success?: boolean; message?: string } | null>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isRechecking, setIsRechecking] = useState<boolean>(false);
  const [localBackups, setLocalBackups] = useState<BackupItem[]>(integrityData?.backups || []);

  useEffect(() => {
    if (integrityData?.backups) {
      setLocalBackups(integrityData.backups);
      if (integrityData.backups.length > 0 && !selectedBackup) {
        setSelectedBackup(integrityData.backups[0].fileName);
      }
    }
  }, [integrityData]);

  if (!isOpen) return null;

  const handleRestoreFromBackups = async (targetFileName?: string) => {
    const fileToRestore = targetFileName || selectedBackup;
    if (!fileToRestore) return;

    setIsRestoring(true);
    setRestoreStatus(null);

    try {
      const res = await fetch('/api/database/restore-backup-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: fileToRestore })
      });
      const data = await res.json();
      if (data.success) {
        setRestoreStatus({
          success: true,
          message: data.message || 'Restauración completada con éxito. Base de datos recuperada.'
        });
        setTimeout(() => {
          onRestoreSuccess();
        }, 1800);
      } else {
        setRestoreStatus({
          success: false,
          message: data.error || 'Error al procesar la restauración del archivo.'
        });
      }
    } catch (err: any) {
      setRestoreStatus({
        success: false,
        message: `Fallo de comunicación: ${err.message}`
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFile(file);

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const content = event.target?.result as string;
        setIsRestoring(true);
        setRestoreStatus(null);

        const res = await fetch('/api/database/restore-backup-file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileContent: content })
        });
        const data = await res.json();
        if (data.success) {
          setRestoreStatus({
            success: true,
            message: data.message || 'Copia de seguridad externa restaurada correctamente.'
          });
          setTimeout(() => {
            onRestoreSuccess();
          }, 1800);
        } else {
          setRestoreStatus({
            success: false,
            message: data.error || 'Error restaurando el archivo subido.'
          });
        }
      } catch (err: any) {
        setRestoreStatus({
          success: false,
          message: `Error al leer archivo: ${err.message}`
        });
      } finally {
        setIsRestoring(false);
      }
    };
    reader.readAsText(file);
  };

  const handleRecheckIntegrity = async () => {
    setIsRechecking(true);
    setRestoreStatus(null);
    try {
      const res = await fetch('/api/database/integrity-check');
      const data: IntegrityCheckResult = await res.json();
      if (data.backups) {
        setLocalBackups(data.backups);
      }
      if (data.healthy && !data.corrupted) {
        setRestoreStatus({
          success: true,
          message: '¡Verificación exitosa! Los archivos de PostgreSQL y las tablas responden correctamente.'
        });
        setTimeout(() => {
          onRestoreSuccess();
        }, 1200);
      } else {
        setRestoreStatus({
          success: false,
          message: `Inconsistencia detectada: ${data.issues?.join(', ') || 'Archivos no legibles en PostgreSQL'}`
        });
      }
    } catch (err: any) {
      setRestoreStatus({
        success: false,
        message: `Error al comprobar integridad: ${err.message}`
      });
    } finally {
      setIsRechecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="wz-surface bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/40 rounded-[22px] shadow-[0_1px_2px_rgba(15,23,42,.08),0_24px_48px_-24px_rgba(15,23,42,.45)] dark:shadow-[0_24px_48px_-24px_rgba(0,0,0,.85)] max-w-3xl w-full overflow-hidden text-slate-900 dark:text-slate-100 flex flex-col max-h-[92vh]">
        {/* Header con alerta roja/ámbar */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Recuperación de Sistema</h2>
                <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-500/30">
                  Inconsistencia en Data
                </span>
              </div>
              <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
                La rutina de integridad detectó archivos dañados o inaccesibles en el motor de base de datos.
              </p>
            </div>
          </div>
        </div>

        {/* Contenido Principal */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1 custom-scrollbar">
          {/* Diagnóstico */}
          <div className="bg-rose-50 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/30 rounded-xl px-3.5 py-3 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 font-semibold text-sm">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>Diagnóstico de Integridad del Motor:</span>
            </div>
            <ul className="text-[13px] text-rose-900 dark:text-rose-200/90 list-disc list-inside space-y-1 pl-1">
              {integrityData?.issues && integrityData.issues.length > 0 ? (
                integrityData.issues.map((issue, idx) => <li key={idx}>{issue}</li>)
              ) : (
                <li>No se pudo leer la estructura de tablas en la carpeta PostgreSQL/data.</li>
              )}
            </ul>
            <div className="text-xs text-slate-700 dark:text-slate-300 mt-1 bg-white dark:bg-slate-800/80 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              💡 <strong>Tip de Reparación Rápida:</strong> Si el fallo se debe a un corte de luz repentino, puedes ejecutar el archivo <code className="text-amber-800 dark:text-amber-300 font-mono bg-amber-50 dark:bg-amber-500/10 px-1.5 py-0.5 rounded-lg border border-amber-200 dark:border-amber-500/30">REPARAR_POSTGRESQL.bat</code> en la carpeta de la app para limpiar bloqueos de <code className="text-amber-800 dark:text-amber-300 font-mono">postmaster.pid</code>.
            </div>
          </div>

          {/* Estado de Restauración / Alertas */}
          {restoreStatus && (
            <div
              className={`px-3.5 py-3 rounded-xl border text-sm flex items-start gap-3 ${
                restoreStatus.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200'
                  : 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200'
              }`}
            >
              {restoreStatus.success ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 font-medium">{restoreStatus.message}</div>
            </div>
          )}

          {/* Sección 1: Selección de Backup existente en /backups/ */}
          <div>
            <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Copias de Seguridad Disponibles en Disco (C:\wolfzonepos\backups\)
              </h3>
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 tabular-nums">
                {localBackups.length} respaldos detectados
              </span>
            </div>

            {localBackups.length > 0 ? (
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {localBackups.map((b) => {
                  const isSelected = selectedBackup === b.fileName;
                  return (
                    <div
                      key={b.fileName}
                      onClick={() => setSelectedBackup(b.fileName)}
                      className={`p-3.5 rounded-2xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10'
                          : 'wz-tile border-slate-200 bg-white hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-blue-700 text-white dark:bg-blue-500'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm truncate">
                              {b.fileName}
                            </span>
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:border-slate-600 shrink-0">
                              {b.type}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2.5 mt-0.5 flex-wrap">
                            <span className="flex items-center gap-1 tabular-nums">
                              <Clock className="w-3.5 h-3.5 text-slate-500" />
                              {new Date(b.date).toLocaleString()}
                            </span>
                            <span>•</span>
                            <span className="text-slate-700 dark:text-slate-300">{b.summary}</span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRestoreFromBackups(b.fileName);
                          }}
                          disabled={isRestoring}
                          className="min-h-[44px] px-4 bg-gradient-to-b from-blue-600 to-blue-700 hover:-translate-y-0.5 dark:from-blue-500 dark:to-blue-600 text-white text-sm font-semibold rounded-xl shadow-[0_10px_20px_-10px_rgba(29,78,216,.8)] transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          {isRestoring && isSelected ? (
                            <>
                              <RefreshCw className="w-4 h-4 animate-spin" />
                              <span>Restaurando...</span>
                            </>
                          ) : (
                            <>
                              <RotateCcw className="w-4 h-4" />
                              <span>Restaurar</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-6 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center">
                <Database className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                <p className="text-sm text-slate-800 dark:text-slate-200 font-medium">No se encontraron archivos en la carpeta de backups</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Puedes cargar un archivo de copia de seguridad externo (.json / .sql) a continuación.
                </p>
              </div>
            )}
          </div>

          {/* Sección 2: Cargar archivo externo */}
          <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Cargar Archivo de Copia de Seguridad Externo
              </h4>
              <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
                Selecciona un archivo .json o .sql desde tu memoria USB o disco externo.
              </p>
            </div>
            <div>
              <label className="cursor-pointer min-h-[44px] inline-flex items-center gap-2 px-4 border border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:hover:bg-slate-800 rounded-xl text-sm font-semibold text-slate-800 dark:text-slate-100 transition">
                <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Examinar Archivo...</span>
                <input
                  type="file"
                  accept=".json,.sql"
                  onChange={handleFileUpload}
                  className="hidden"
                  disabled={isRestoring}
                />
              </label>
            </div>
          </div>
        </div>

        {/* Footer de Acciones */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <button
            type="button"
            onClick={handleRecheckIntegrity}
            disabled={isRechecking || isRestoring}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center gap-2 transition disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isRechecking ? 'animate-spin text-blue-600 dark:text-blue-400' : ''}`} />
            <span>Reintentar Verificación</span>
          </button>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={onContinueOffline}
              className="min-h-[44px] px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 dark:border-amber-500/30 dark:text-amber-200 text-sm font-semibold transition flex items-center gap-2 cursor-pointer"
              title="Continuar operando con el almacenamiento local del navegador"
            >
              <HardDrive className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Modo Contingencia Local (IndexedDB)</span>
            </button>

            {selectedBackup && (
              <button
                type="button"
                onClick={() => handleRestoreFromBackups()}
                disabled={isRestoring}
                className="min-h-[48px] px-5 rounded-2xl bg-gradient-to-b from-emerald-600 to-emerald-700 hover:-translate-y-0.5 dark:from-emerald-500 dark:to-emerald-600 text-white text-sm font-bold shadow-[0_14px_28px_-14px_rgba(5,150,105,.9)] transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isRestoring ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Restaurando Estado...</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-4 h-4" />
                    <span>Restaurar Seleccionado</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
export default SystemRecoveryModal;
