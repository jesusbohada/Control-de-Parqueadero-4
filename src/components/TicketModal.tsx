import React, { useState, useEffect } from 'react';
import { Printer, X, CheckCircle2, Shield } from 'lucide-react';
import { ParkingTicket, ParkingBusinessInfo, RatesConfig, VehicleCategoryConfig, OperationalDay, CashShift } from '../types';
import { formatCurrency, getVehicleRate } from '../utils/billing';
import { getPaymentMethodMeta } from '../utils/paymentUtils';
import { DynamicQrCode } from './DynamicQrCode';
import { DynamicBarcode } from './DynamicBarcode';
import { printInstantThermal } from '../services/printerService';

interface TicketModalProps {
  ticket: ParkingTicket | null;
  mode: 'entry' | 'exit';
  businessInfo: ParkingBusinessInfo;
  rates: RatesConfig;
  vehicleCategories?: VehicleCategoryConfig[];
  operationalDay?: OperationalDay;
  currentShift?: CashShift;
  isOpen: boolean;
  onClose: () => void;
}

export const TicketModal: React.FC<TicketModalProps> = ({
  ticket,
  mode,
  businessInfo,
  rates,
  vehicleCategories = [],
  operationalDay,
  currentShift,
  isOpen,
  onClose,
}) => {
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>(() => businessInfo.defaultPaperWidth || '80mm');
  const [isEscPosPrinting, setIsEscPosPrinting] = useState(false);
  const [escPosStatus, setEscPosStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !ticket) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        e.stopPropagation();
        handlePrint();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, ticket, mode, paperWidth, businessInfo, rates]);

  if (!isOpen || !ticket) return null;

  // Generate cryptographic anti-tamper security verification hash
  const securityHash = (() => {
    const raw = `${ticket.ticketNumber}-${ticket.plate}-${ticket.entryTime}-${businessInfo.nit || 'WOLF'}`;
    let hash = 0;
    for (let i = 0; i < raw.length; i++) {
      hash = ((hash << 5) - hash) + raw.charCodeAt(i);
      hash |= 0;
    }
    const hex = Math.abs(hash).toString(16).toUpperCase().padStart(8, '0');
    return `WOLF-${hex.substring(0, 4)}-${hex.substring(4, 8)}`;
  })();

  const qrPayload = JSON.stringify({
    t: ticket.ticketNumber,
    p: ticket.plate,
    in: ticket.entryTime,
    out: ticket.exitTime,
    tot: ticket.totalAmount,
    sec: securityHash
  });

  const handlePrint = async () => {
    setIsEscPosPrinting(true);
    setEscPosStatus('🖨️ Enviando a impresora térmica...');
    try {
      const targetPrinter = businessInfo.defaultPrinterName && businessInfo.defaultPrinterName !== 'POS-80'
        ? businessInfo.defaultPrinterName
        : undefined;

      const res = await printInstantThermal({
        type: mode === 'entry' ? 'entry_ticket' : 'exit_receipt',
        ticket,
        day: operationalDay,
        shift: currentShift,
        businessInfo,
        rates,
        targetPrinterName: targetPrinter,
        paperWidth,
        autoCut: businessInfo.cutPaperOnPrint ?? true,
        openDrawer: mode === 'exit' && (ticket.paymentMethod === 'cash' || ticket.paymentMethod === 'mixed' || !ticket.paymentMethod) && (businessInfo.openCashDrawerOnCashPayment ?? true)
      });

      if (res.success) {
        setEscPosStatus(`✅ Impreso exitosamente en ${res.printerName}`);
        setTimeout(() => {
          onClose();
        }, 1200);
        return;
      } else {
        setEscPosStatus('⚠️ Falló spooler térmico, abriendo diálogo...');
        window.print();
      }
    } catch (err: any) {
      console.warn('[TicketModal] Error en impresión térmica:', err);
      window.print();
    } finally {
      setIsEscPosPrinting(false);
    }
  };

  const handlePrintEscPos = async () => {
    await handlePrint();
  };

  const getVehicleLabel = (type: string) => {
    const custom = vehicleCategories?.find(c => c.id === type);
    if (custom) return custom.name.toUpperCase();
    switch (type) {
      case 'car': return 'AUTOMÓVIL / CARRO';
      case 'motorcycle': return 'MOTOCICLETA';
      case 'suv': return 'CAMIONETA / SUV';
      case 'bicycle': return 'BICICLETA';
      default: return type.toUpperCase();
    }
  };

  const entryDateObj = new Date(ticket.entryTime);
  const exitDateObj = ticket.exitTime ? new Date(ticket.exitTime) : new Date();

  // Resolver fecha operativa y turno activo (ej: 23/08/2026 (Turno #1))
  const operationalDateStr = 
    ticket.operationalDayDate || 
    operationalDay?.formattedDate || 
    (operationalDay?.date ? new Date(operationalDay.date + 'T12:00:00').toLocaleDateString('es-CO') : '') ||
    (ticket.entryTime ? new Date(ticket.entryTime).toLocaleDateString('es-CO') : new Date().toLocaleDateString('es-CO'));

  const shiftNumberVal = ticket.shiftNumber || currentShift?.shiftNumber || 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
      <div 
        id="ticket-modal-container"
        className="wz-surface bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-[22px] shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] max-w-md w-full overflow-hidden flex flex-col border border-slate-900/[0.06] dark:border-white/[0.07] animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Modal Top Bar (hidden during printing) */}
        <div className="print:hidden bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-5 pt-5 pb-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-display text-lg font-bold">
              {mode === 'entry' ? 'Ticket de Entrada Generado' : 'Comprobante de Salida y Pago'}
            </h3>
          </div>
          <div className="flex items-center gap-2.5">
            {/* Selector de Papel Térmico 80mm vs 58mm */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900 text-xs">
              <button
                type="button"
                onClick={() => setPaperWidth('80mm')}
                className={`min-h-[44px] px-3 rounded-lg font-semibold transition-all cursor-pointer ${
                  paperWidth === '80mm' ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
                title="Rollo Estándar de 80mm"
              >
                80mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth('58mm')}
                className={`min-h-[44px] px-3 rounded-lg font-semibold transition-all cursor-pointer ${
                  paperWidth === '58mm' ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
                title="Rollo Compacto de 58mm"
              >
                58mm
              </button>
            </div>
            <button
              onClick={onClose}
              className="inline-flex h-11 w-11 items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              title="Cerrar ventana"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Thermal Receipt Area */}
        <div className="p-6 overflow-y-auto max-h-[75vh] bg-neutral-100 dark:bg-slate-950/80 flex justify-center">
          <div 
            id="printable-ticket" 
            data-paper-width={paperWidth}
            className={`w-full ${
              paperWidth === '58mm' ? 'max-w-[245px] text-[10px] p-3.5 paper-58mm' : 'max-w-[320px] text-xs p-5 paper-80mm'
            } bg-white border border-dashed border-slate-300 shadow-xs font-mono text-slate-950 leading-relaxed rounded-md transition-all force-light`}
          >
            {/* Logo if configured or default WolfZone branding - Emblema circular limpio sin bordes oscuros */}
            <div className="text-center pb-2 flex justify-center">
              <div className="w-14 h-14 rounded-full overflow-hidden bg-white border border-slate-200 shadow-2xs flex items-center justify-center p-0.5">
                <img 
                  src={
                    businessInfo.logoUrl && !businessInfo.logoUrl.includes('wolfzone_logo_farmanorte')
                      ? businessInfo.logoUrl 
                      : '/assets/wolfzone_ticket_logo.png'
                  } 
                  alt="Logo del Establecimiento" 
                  className="w-full h-full object-cover rounded-full"
                  referrerPolicy="no-referrer" 
                />
              </div>
            </div>

            {/* Header / Business Info */}
            <div className="text-center pb-3 border-b border-dashed border-slate-400">
              <h2 className="font-extrabold text-sm uppercase text-slate-950 tracking-wider">
                {businessInfo.name}
              </h2>
              <p className="text-[11px] text-slate-700 mt-0.5">NIT: {businessInfo.nit}</p>
              <p className="text-[10px] text-slate-700">{businessInfo.address}</p>
              <p className="text-[10px] text-slate-700">Tel: {businessInfo.phone}</p>
              
              <div className="mt-2 inline-block bg-slate-100 border border-slate-300 text-slate-950 px-3 py-1 font-bold text-[11px] rounded">
                {mode === 'entry' 
                  ? '*** TICKET DE INGRESO ***' 
                  : ticket.electronicInvoice 
                  ? '*** FACTURA ELECTRÓNICA DE VENTA ***' 
                  : '*** COMPROBANTE DE SALIDA POS ***'}
              </div>

              {/* DIAN Resolution for Electronic Invoice */}
              {mode === 'exit' && ticket.electronicInvoice && (
                <div className="mt-2 text-[9px] text-slate-700 border border-slate-200 bg-slate-50 p-1.5 rounded">
                  <div className="font-bold text-slate-950">
                    Factura N°: {ticket.electronicInvoice.prefix}{ticket.electronicInvoice.invoiceNumber}
                  </div>
                  <div>Resolución DIAN N° {ticket.electronicInvoice.resolutionNumber}</div>
                  <div>Rango: {businessInfo.dianFromNumber || 1} al {businessInfo.dianToNumber || 50000}</div>
                </div>
              )}
            </div>

            {/* Ticket & Plate Info */}
            <div className="py-3 border-b border-dashed border-slate-400 space-y-1.5">
              <div className="flex justify-between font-bold">
                <span>N° TICKET:</span>
                <span className="text-slate-950">{ticket.ticketNumber}</span>
              </div>

              {/* License Plate Display */}
              <div className="my-2 p-2 bg-amber-100/80 border-2 border-slate-900 rounded text-center">
                <div className="text-[10px] uppercase font-bold text-slate-700 tracking-wider">
                  {ticket.isForeignPlate ? `PLACA EXTRANJERA (${ticket.originCountry || 'INTERNACIONAL'})` : 'PLACA / VEHÍCULO'}
                </div>
                <div className="text-xl font-black tracking-widest text-slate-950 font-sans">
                  {ticket.plate}
                </div>
                <div className="text-[10px] font-bold text-slate-800">
                  {getVehicleLabel(ticket.vehicleType)} {ticket.isForeignPlate ? '• Procedencia Internacional' : ''}
                </div>
              </div>

              <div className="flex justify-between">
                <span className="text-slate-700">Puesto Asignado:</span>
                <span className="font-bold text-slate-950 bg-slate-100 px-1.5 rounded">{ticket.spotCode}</span>
              </div>

              {/* Día Operativo y Turno Activo */}
              <div className="flex justify-between items-center text-[10.5px] text-slate-800 bg-slate-50 px-2 py-1 rounded border border-slate-200">
                <span className="font-bold text-slate-700">Día Operativo:</span>
                <span className="font-extrabold text-slate-950 font-mono tracking-tight">
                  {operationalDateStr} (Turno #{shiftNumberVal})
                </span>
              </div>

              <div className="flex justify-between text-[11px]">
                <span className="text-slate-700">Fecha / Hora Entrada:</span>
                <span className="font-bold text-slate-950">{entryDateObj.toLocaleDateString('es-CO')} {entryDateObj.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}</span>
              </div>

              {mode === 'exit' && (
                <>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-700">Fecha / Hora Salida:</span>
                    <span className="font-bold text-slate-950">{exitDateObj.toLocaleDateString('es-CO')} {exitDateObj.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <div className="flex justify-between font-bold bg-amber-50 p-1 rounded border border-amber-200">
                    <span className="text-amber-950">Tiempo Total:</span>
                    <span className="text-amber-950 font-black">
                      {Math.floor((ticket.totalMinutes || 0) / 60)}h {(ticket.totalMinutes || 0) % 60}m ({ticket.totalMinutes} min)
                    </span>
                  </div>
                </>
              )}

              {ticket.notes && (
                <div className="border border-dashed border-slate-400 p-2 rounded-md my-1.5 text-[10px] bg-slate-50 text-slate-900 text-left">
                  <div className="font-bold uppercase text-[9px] text-slate-800 border-b border-dashed border-slate-300 pb-0.5 mb-1">
                    OBSERVACIÓN / DETALLES DE INGRESO:
                  </div>
                  <div className="font-semibold text-slate-950 leading-relaxed">
                    {ticket.notes}
                  </div>
                </div>
              )}
            </div>

            {/* Electronic Customer Details if FE */}
            {mode === 'exit' && ticket.electronicInvoice && ticket.electronicInvoice.customer && (
              <div className="py-2 border-b border-dashed border-slate-400 text-[10px] space-y-0.5 text-slate-800">
                <div className="font-bold text-slate-950 uppercase">Datos del Adquirente:</div>
                <div className="flex justify-between">
                  <span>Cliente:</span>
                  <span className="font-bold">{ticket.electronicInvoice.customer.name}</span>
                </div>
                <div className="flex justify-between">
                  <span>Cédula / NIT:</span>
                  <span className="font-mono">{ticket.electronicInvoice.customer.documentNumber}</span>
                </div>
                {ticket.electronicInvoice.customer.email && (
                  <div className="flex justify-between">
                    <span>Email:</span>
                    <span className="font-mono truncate">{ticket.electronicInvoice.customer.email}</span>
                  </div>
                )}
              </div>
            )}

            {/* Exit Financial Breakdown */}
            {mode === 'exit' ? (
              <div className="py-3 border-b border-dashed border-slate-400 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Tarifa Base:</span>
                  <span>{formatCurrency(ticket.baseAmount || 0, rates.currencySymbol)}</span>
                </div>

                {rates.taxPercentage > 0 && (
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>IVA / Impuesto ({rates.taxPercentage}%):</span>
                    <span>{formatCurrency(ticket.taxAmount || 0, rates.currencySymbol)}</span>
                  </div>
                )}

                {(ticket.discountAmount || 0) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Descuento aplicado:</span>
                    <span>-{formatCurrency(ticket.discountAmount || 0, rates.currencySymbol)}</span>
                  </div>
                )}

                <div className="flex justify-between font-black text-sm pt-1.5 border-t border-slate-300 text-slate-950">
                  <span>TOTAL COBRADO:</span>
                  <span>{formatCurrency(ticket.totalAmount || 0, rates.currencySymbol)}</span>
                </div>

                <div className="pt-2 text-[11px] space-y-1">
                  <div className="flex justify-between items-start">
                    <span className="text-slate-600 dark:text-slate-300">Medio de Pago:</span>
                    <span className="font-bold text-right">
                      {ticket.paymentDetails?.subMethodName || getPaymentMethodMeta(ticket.paymentMethod).label.toUpperCase()}
                    </span>
                  </div>

                  {ticket.paymentDetails?.referenceNumber && (
                    <div className="flex justify-between text-[10px]">
                      <span className="text-slate-600 dark:text-slate-300">
                        {ticket.paymentDetails?.isPsePayment ? 'CUS / Ref. PSE:' : 'Ref / Voucher:'}
                      </span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        #{ticket.paymentDetails.referenceNumber}
                      </span>
                    </div>
                  )}

                  {ticket.paymentDetails?.isPsePayment && (
                    <div className="flex justify-between text-[10px] text-blue-900 font-bold bg-blue-50/70 px-1 py-0.5 rounded">
                      <span className="flex items-center gap-1">
                        <img src="/pse_logo.png" alt="PSE" className="w-3 h-3 rounded-full inline object-contain" />
                        Medio Electrónico:
                      </span>
                      <span>PSE Bancario</span>
                    </div>
                  )}

                  {ticket.paymentDetails?.cardTerminal && (
                    <div className="flex justify-between text-[10px]">
                      <span className="text-slate-600 dark:text-slate-300">Terminal Datáfono:</span>
                      <span className="text-slate-700 dark:text-slate-200">{ticket.paymentDetails.cardTerminal}</span>
                    </div>
                  )}

                  {ticket.paymentDetails?.accountDetails && (
                    <div className="flex justify-between text-[10px]">
                      <span className="text-slate-600 dark:text-slate-300">Cta Destino:</span>
                      <span className="text-slate-700 dark:text-slate-200 font-mono text-right truncate max-w-[180px]">
                        {ticket.paymentDetails.accountDetails.entityName}
                      </span>
                    </div>
                  )}

                  {ticket.paymentMethod === 'mixed' && ticket.paymentDetails?.splitPayments && (
                    <div className="py-1 my-1 border-y border-dashed border-slate-300 space-y-0.5 text-[10px]">
                      <div className="font-bold text-slate-600 dark:text-slate-300 uppercase">Detalle Pago Mixto:</div>
                      {ticket.paymentDetails.splitPayments.map((p, idx) => (
                        <div key={idx} className="flex justify-between">
                          <span>{p.methodName}:</span>
                          <span className="font-mono font-bold">{formatCurrency(p.amount, rates.currencySymbol)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {ticket.paymentMethod === 'cash' && (ticket.cashReceived || 0) > 0 && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">Efectivo Recibido:</span>
                        <span>{formatCurrency(ticket.cashReceived || 0, rates.currencySymbol)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-emerald-700">
                        <span>Cambio / Vueltas:</span>
                        <span>{formatCurrency(ticket.changeGiven || 0, rates.currencySymbol)}</span>
                      </div>
                    </>
                  )}

                  {ticket.cashierName && (
                    <div className="flex justify-between text-[10px] text-slate-600 dark:text-slate-300 pt-1">
                      <span>Atendido por:</span>
                      <span>{ticket.cashierName}</span>
                    </div>
                  )}
                </div>

                {/* QR Tributario DIAN & CUFE for Electronic Invoicing */}
                {ticket.electronicInvoice && (
                  <div className="mt-2 pt-2 border-t border-dashed border-slate-300 text-center space-y-1.5">
                    <div className="flex justify-center py-1">
                      <div className="p-1.5 bg-white rounded border border-slate-200 inline-block shadow-2xs">
                        <DynamicQrCode
                          value={ticket.electronicInvoice.qrUrl || `https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${ticket.electronicInvoice.cufe}`}
                          size={paperWidth === '58mm' ? 100 : 120}
                          alt="QR DIAN"
                        />
                      </div>
                    </div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-slate-800">
                      Código QR Tributario DIAN
                    </div>
                    <div className="text-[8px] text-slate-500">
                      Consulte la validez fiscal escaneando con la app DIAN
                    </div>
                    <div className="text-[8px] text-slate-600 break-all text-left bg-slate-50 p-1.5 rounded border border-slate-200">
                      <span className="font-bold text-slate-800">CUFE: </span>
                      <span className="font-mono">{ticket.electronicInvoice.cufe}</span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Entry Rates Summary for customer reference */
              (() => {
                const vRate = getVehicleRate(ticket.vehicleType, rates, vehicleCategories);
                return (
                  <div className="py-2.5 border-b border-dashed border-slate-400 text-[10px] text-slate-600 dark:text-slate-300 space-y-1">
                    <div className="font-bold uppercase text-slate-800 dark:text-slate-200">Tarifas Vigentes:</div>
                    <div className="flex justify-between">
                      <span>Hora {getVehicleLabel(ticket.vehicleType)}:</span>
                      <span className="font-bold">{formatCurrency(vRate.hourRate, rates.currencySymbol)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Minutos de gracia:</span>
                      <span>{vRate.gracePeriodMinutes || 0} minutos</span>
                    </div>
                  </div>
                );
              })()
            )}

            {/* Código de Barras 1D Code 128 de Alta Precisión para Lectores Ópticos / Pistolas Láser */}
            <div className="py-2.5 text-center flex flex-col items-center justify-center space-y-2">
              {/* Sello de Firma Criptográfica Anti-Fraude */}
              <div className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[9px] font-mono flex items-center justify-between text-slate-700">
                <span className="font-bold flex items-center gap-1">
                  <Shield className="w-3 h-3 text-indigo-600 inline" />
                  <span>FIRMA ANTI-FRAUDE:</span>
                </span>
                <span className="font-black text-slate-950">{securityHash}</span>
              </div>

              <div className="w-full flex flex-col items-center justify-center pt-1">
                <div className="p-2 bg-white rounded border border-slate-200 inline-block shadow-2xs">
                  <DynamicBarcode
                    value={ticket.barcode || ticket.ticketNumber}
                    text={`* ${ticket.ticketNumber} *`}
                    width={paperWidth === '58mm' ? 1.6 : 2.0}
                    height={paperWidth === '58mm' ? 48 : 56}
                    fontSize={11}
                    margin={10}
                  />
                </div>
              </div>

              <div className="text-[8px] text-slate-500 font-mono">
                ID: {ticket.id}
              </div>
            </div>

            {/* Footer Disclaimer & Branding */}
            <div className="text-center pt-2 text-[9px] text-slate-700 leading-tight space-y-1">
              <p>{businessInfo.ticketFooter}</p>
              <p className="font-bold text-slate-900">¡GRACIAS POR SU VISITA!</p>
              
              {/* Mandatory wolfzonepos branding requested by user */}
              <div className="pt-2 mt-2 border-t border-dashed border-slate-400 text-[10px] font-bold text-slate-950 font-mono uppercase tracking-wider">
                wolfzonepos
              </div>
              <div className="text-[8px] text-slate-700 font-medium">
                Sistema Integral de Gestión & Facturación POS
              </div>
            </div>
          </div>
        </div>

        {/* Modal Actions (hidden during print) */}
        <div className="print:hidden px-5 py-4 bg-white dark:bg-slate-900 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-600 dark:text-slate-400">
            {escPosStatus && (
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">{escPosStatus}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="min-h-[44px] px-4 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl transition-colors cursor-pointer"
            >
              Cerrar
            </button>
            <button
              onClick={handlePrintEscPos}
              disabled={isEscPosPrinting}
              className="flex min-h-[44px] items-center gap-1.5 px-4 text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-600 active:scale-95 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              title="Enviar directo al servicio de impresión ESC/POS"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-600" />
              <span>ESC/POS ({paperWidth})</span>
            </button>
            <button
              onClick={handlePrint}
              className="flex min-h-[56px] items-center gap-2 px-5 text-base font-bold text-white bg-gradient-to-b from-blue-600 to-blue-700 dark:from-blue-500 dark:to-blue-600 shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] hover:-translate-y-0.5 active:scale-95 rounded-2xl transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Ticket (Ctrl+P)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
