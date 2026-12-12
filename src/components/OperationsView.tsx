import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Car, 
  Search, 
  ArrowDownRight, 
  ArrowUpRight, 
  Clock, 
  CreditCard, 
  Banknote, 
  QrCode, 
  Barcode,
  AlertCircle, 
  AlertTriangle,
  Printer, 
  Check, 
  Sparkles, 
  RefreshCw, 
  Smartphone, 
  Layers, 
  Building2, 
  CheckCircle2, 
  Wallet, 
  Coins, 
  Zap, 
  FileCheck, 
  X,
  ShieldCheck,
  FileText,
  ExternalLink,
  Copy,
  Globe,
  Maximize2,
  Camera,
  Handshake,
  Stamp,
  Lock
} from 'lucide-react';
import { 
  ParkingSpot, 
  ParkingTicket, 
  ParkingSubscriber,
  VehicleType, 
  RatesConfig, 
  ParkingBusinessInfo,
  PaymentMethod,
  SystemUser,
  PaymentGatewayConfig,
  PaymentTransactionDetails,
  WalletOption,
  QrOption,
  BreBKey,
  CardTerminalOption,
  BankAccountOption,
  VehicleCategoryConfig,
  CommercialAgreement,
  AgreementDiscountType
} from '../types';
import { calculateParkingFee, formatCurrency, formatPlate, calculateAgreementDiscount, getVehicleRate } from '../utils/billing';
import { playSound } from '../utils/audio';
import { renderVehicleIcon } from '../utils/vehicleIcons';
import { 
  FOREIGN_COUNTRY_OPTIONS, 
  validatePlateData
} from '../utils/plateValidation';
import { 
  getPaymentMethodMeta,
  DEFAULT_WALLETS,
  DEFAULT_QR_CODES,
  DEFAULT_BRE_B_KEYS,
  DEFAULT_TERMINALS,
  DEFAULT_BANK_ACCOUNTS
} from '../utils/paymentUtils';
import { PaymentQrModal } from './PaymentQrModal';
import { DynamicQrCode } from './DynamicQrCode';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner';
import { transmitInvoiceToDian } from '../utils/dianService';

interface OperationsViewProps {
  spots: ParkingSpot[];
  activeTickets: ParkingTicket[];
  rates: RatesConfig;
  businessInfo: ParkingBusinessInfo;
  soundEnabled: boolean;
  onRegisterEntry: (ticketData: {
    plate: string;
    vehicleType: VehicleType;
    spotCode: string;
    notes?: string;
    isForeignPlate?: boolean;
    originCountry?: string;
  }) => ParkingTicket | null;
  onRegisterExit: (
    ticketId: string,
    billingDetails: {
      paymentMethod: PaymentMethod;
      cashReceived?: number;
      changeGiven?: number;
      discountAmount?: number;
      paymentDetails?: PaymentTransactionDetails;
      commercialAgreementId?: string;
      commercialAgreementName?: string;
      commercialAgreementSealOrVoucher?: string;
      commercialAgreementDiscountType?: AgreementDiscountType;
    }
  ) => ParkingTicket | null;
  onPrintTicket: (ticket: ParkingTicket, mode: 'entry' | 'exit') => void;
  selectedPlateForExit?: string | null;
  onClearSelectedPlate?: () => void;
  currentUser?: SystemUser;
  paymentGatewayConfig: PaymentGatewayConfig;
  onOpenTicketScanner?: () => void;
  onOpenAnprCamera?: () => void;
  vehicleCategories?: VehicleCategoryConfig[];
  commercialAgreements?: CommercialAgreement[];
  /** Efecto cristal (opcional, por usuario). */
  glass?: boolean;
}

export const OperationsView: React.FC<OperationsViewProps> = ({
  spots,
  activeTickets,
  rates,
  businessInfo,
  soundEnabled,
  onRegisterEntry,
  onRegisterExit,
  onPrintTicket,
  selectedPlateForExit,
  onClearSelectedPlate,
  currentUser,
  paymentGatewayConfig,
  onOpenTicketScanner,
  onOpenAnprCamera,
  vehicleCategories = [],
  commercialAgreements = [],
  glass = false,
}) => {
  // --- Entry Form State ---
  const [entryPlate, setEntryPlate] = useState('');
  const [entryVehicleType, setEntryVehicleType] = useState<VehicleType>('car');
  const [entrySpotCode, setEntrySpotCode] = useState('');
  const [entryNotes, setEntryNotes] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entryWarning, setEntryWarning] = useState<string | null>(null);
  const [entrySuccessMessage, setEntrySuccessMessage] = useState<string | null>(null);
  const [lastGeneratedTicket, setLastGeneratedTicket] = useState<ParkingTicket | null>(null);
  const [isSubmittingEntry, setIsSubmittingEntry] = useState<boolean>(false);
  const plateInputRef = useRef<HTMLInputElement>(null);


  // Configured vehicle categories combining standard & custom
  const configuredCategories = useMemo(() => {
    if (vehicleCategories && vehicleCategories.length > 0) {
      const active = vehicleCategories.filter(vc => vc.isActive !== false && vc.enabled !== false);
      if (active.length > 0) {
        return active.map(vc => {
          const r = vc.rate || rates[vc.id] || {
            hourRate: vc.defaultHourlyRate || 4000,
            minuteRate: vc.defaultMinuteRate || 70,
            dayRate: vc.defaultDailyRate || 25000,
            gracePeriodMinutes: vc.gracePeriodMinutes || 15,
            minimumChargeMinutes: 15,
            lostTicketFee: 15000,
          };
          return {
            id: vc.id as VehicleType,
            name: vc.name,
            icon: vc.icon || 'Car',
            rate: r,
          };
        });
      }
    }

    return [
      { id: 'car', name: 'Carro / Auto', icon: 'Car', rate: rates.car },
      { id: 'motorcycle', name: 'Motocicleta', icon: 'Bike', rate: rates.motorcycle },
      { id: 'suv', name: 'Camioneta / SUV', icon: 'Truck', rate: rates.suv },
      { id: 'bicycle', name: 'Bicicleta', icon: 'Bike', rate: rates.bicycle },
    ];
  }, [rates, vehicleCategories]);

  // Categoría de vehículo actualmente seleccionada en la terminal de entrada
  const selectedEntryCategory = useMemo(() => {
    return configuredCategories.find(c => c.id === entryVehicleType) || {
      id: entryVehicleType,
      name: entryVehicleType,
      icon: 'Car'
    };
  }, [configuredCategories, entryVehicleType]);

  // Detección contextual del tipo de vehículo seleccionado
  const isNonMotorized = useMemo(() => {
    const name = (selectedEntryCategory?.name || entryVehicleType || '').toLowerCase();
    const icon = (selectedEntryCategory?.icon || '').toLowerCase();

    // Si tiene palabras de vehículos automotores, NUNCA es no-motorizado
    if (
      name.includes('bus') ||
      name.includes('auto') ||
      name.includes('carro') ||
      name.includes('moto') ||
      name.includes('camion') ||
      name.includes('camioneta') ||
      name.includes('suv') ||
      name.includes('carga') ||
      name.includes('furgon') ||
      name.includes('van') ||
      name.includes('taxi') ||
      name.includes('vehiculo') ||
      icon.includes('bus') ||
      icon.includes('car') ||
      icon.includes('truck')
    ) {
      return false;
    }

    return (
      entryVehicleType === 'bicycle' ||
      entryVehicleType === 'scooter' ||
      name.includes('bici') ||
      name.includes('patineta') ||
      name.includes('scooter') ||
      name.includes('cicla') ||
      name.includes('monopatin') ||
      icon.includes('bike') ||
      icon.includes('bicycle')
    );
  }, [selectedEntryCategory, entryVehicleType]);

  const isBus = useMemo(() => {
    const name = (selectedEntryCategory?.name || entryVehicleType || '').toLowerCase();
    const icon = (selectedEntryCategory?.icon || '').toLowerCase();
    return name.includes('bus') || icon.includes('bus');
  }, [selectedEntryCategory, entryVehicleType]);

  const isMotorcycle = useMemo(() => {
    const name = (selectedEntryCategory?.name || entryVehicleType || '').toLowerCase();
    const icon = (selectedEntryCategory?.icon || '').toLowerCase();
    return (name.includes('moto') || icon.includes('motorcycle')) && !name.includes('automotor');
  }, [selectedEntryCategory, entryVehicleType]);

  const isTruck = useMemo(() => {
    const name = (selectedEntryCategory?.name || entryVehicleType || '').toLowerCase();
    const icon = (selectedEntryCategory?.icon || '').toLowerCase();
    return name.includes('camion') || name.includes('carga') || name.includes('furgon') || icon.includes('truck');
  }, [selectedEntryCategory, entryVehicleType]);

  // Etiqueta oficial superior derecha de la placa metálica de la entrada
  const plateCategoryBadgeLabel = useMemo(() => {
    if (!selectedEntryCategory) return 'PARTICULAR';
    const rawName = selectedEntryCategory.name.trim();
    const lower = rawName.toLowerCase();

    // 1. Detecciones específicas prioritarias
    if (lower.includes('bus') || lower.includes('buseta') || lower.includes('microbús') || lower.includes('microbus')) {
      return 'BUS';
    }
    if (lower.includes('moto') || lower.includes('motocicleta')) {
      return 'MOTOCICLETA';
    }
    if (lower.includes('camioneta') || lower.includes('suv')) {
      return 'CAMIONETA';
    }
    if (lower.includes('camión') || lower.includes('camion') || lower.includes('carga') || lower.includes('furgón') || lower.includes('furgon') || lower.includes('tracto')) {
      return 'CARGA';
    }
    if (lower.includes('bici') || lower.includes('patineta') || lower.includes('cicla')) {
      return 'BICICLETA';
    }
    if (lower.includes('taxi')) {
      return 'TAXI';
    }
    if (lower.includes('carro') || lower.includes('auto') || lower.includes('sedan') || lower.includes('particular') || lower.includes('automóvil') || lower.includes('automovil')) {
      return 'PARTICULAR';
    }

    // 2. Si el nombre es corto y directo (hasta 12 caracteres sin slashes)
    if (rawName.length <= 12 && !rawName.includes('/')) {
      return rawName.toUpperCase();
    }

    // 3. Si tiene slashes (ej. "Camión / Carga Pesada")
    if (rawName.includes('/')) {
      const first = rawName.split('/')[0].trim().toUpperCase();
      if (first.length > 0 && first.length <= 12) return first;
    }

    return rawName.slice(0, 12).toUpperCase();
  }, [selectedEntryCategory]);

  // --- Opción de Placa Extranjera / Internacional y Reglas por País ---
  const [isForeignPlate, setIsForeignPlate] = useState<boolean>(false);
  const [foreignCountry, setForeignCountry] = useState<string>('');
  const [customForeignCountry, setCustomForeignCountry] = useState<string>('');

  const selectedForeignCountryName = useMemo(() => {
    if (!isForeignPlate) return undefined;
    if (foreignCountry === 'Otro país') {
      return customForeignCountry.trim() || 'Internacional';
    }
    return foreignCountry.trim() ? foreignCountry : undefined;
  }, [isForeignPlate, foreignCountry, customForeignCountry]);

  // Validación y reglas de placa y país
  const plateValidation = useMemo(() => {
    return validatePlateData(
      entryPlate, 
      isForeignPlate, 
      foreignCountry, 
      customForeignCountry, 
      entryVehicleType,
      selectedEntryCategory?.name
    );
  }, [entryPlate, isForeignPlate, foreignCountry, customForeignCountry, entryVehicleType, selectedEntryCategory]);

  const cleanPlate = plateValidation.cleanPlate;
  const activeCountryRule = plateValidation.activeRule;
  const isCountrySelectionMissing = plateValidation.isCountryMissing;
  const isCustomCountryNameMissing = plateValidation.isCustomCountryMissing;
  const isPlateFormatValid = plateValidation.isValid;
  const isPlateLengthValid = isPlateFormatValid;
  const isPlateTouchedOrTyped = entryPlate.trim().length > 0;
  const isPlateInvalid = (isPlateTouchedOrTyped && !isPlateFormatValid) || (entryError !== null && !isPlateFormatValid);

  // Validación adicional en tiempo real: verificar si la placa ingresada manualmente ya existe en tickets activos
  const duplicateActiveTicket = useMemo(() => {
    if (!cleanPlate || cleanPlate.length < 3) return null;
    return (
      activeTickets.find(
        t => formatPlate(t.plate) === cleanPlate || t.plate.toUpperCase().trim() === cleanPlate
      ) || null
    );
  }, [cleanPlate, activeTickets]);

  // --- Verificación en tiempo real de Abonados / Mensualidades ---
  const [subscriberData, setSubscriberData] = useState<{
    success?: boolean;
    isSubscriber?: boolean;
    subscriber?: ParkingSubscriber | null;
  } | null>(null);
  const [checkingSubscriber, setCheckingSubscriber] = useState(false);

  useEffect(() => {
    if (!cleanPlate || cleanPlate.length < 4) {
      setSubscriberData(null);
      return;
    }
    let isCancelled = false;
    setCheckingSubscriber(true);

    const timer = setTimeout(() => {
      fetch(`/api/subscribers/check/${encodeURIComponent(cleanPlate)}`)
        .then(res => res.json())
        .then(data => {
          if (!isCancelled) {
            setSubscriberData(data);
            if (data?.isSubscriber && data.subscriber?.assignedSpotCode && !entrySpotCode) {
              setEntrySpotCode(data.subscriber.assignedSpotCode);
            }
          }
        })
        .catch(err => {
          console.warn('Error verificando abonado:', err);
          if (!isCancelled) setSubscriberData(null);
        })
        .finally(() => {
          if (!isCancelled) setCheckingSubscriber(false);
        });
    }, 200);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [cleanPlate]);

  // --- Exit / Billing State ---
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTicket, setSelectedTicket] = useState<ParkingTicket | null>(null);

  // --- Verificación de Abonado para Salida / Cobro ---
  const [exitSubscriber, setExitSubscriber] = useState<ParkingSubscriber | null>(null);

  useEffect(() => {
    if (!selectedTicket?.plate) {
      setExitSubscriber(null);
      return;
    }
    const cleanExitPlate = formatPlate(selectedTicket.plate);
    let isCancelled = false;

    fetch(`/api/subscribers/check/${encodeURIComponent(cleanExitPlate)}`)
      .then(res => res.json())
      .then(data => {
        if (!isCancelled && data?.isSubscriber && data.subscriber) {
          setExitSubscriber(data.subscriber);
        } else if (!isCancelled) {
          setExitSubscriber(null);
        }
      })
      .catch(() => {
        if (!isCancelled) setExitSubscriber(null);
      });

    return () => {
      isCancelled = true;
    };
  }, [selectedTicket?.plate]);

  const [barcodeScanFeedback, setBarcodeScanFeedback] = useState<string | null>(null);
  const [isSubmittingExit, setIsSubmittingExit] = useState<boolean>(false);
  const [lastPaidExitTicket, setLastPaidExitTicket] = useState<ParkingTicket | null>(null);
  const [isReadingBarcodeInstant, setIsReadingBarcodeInstant] = useState<boolean>(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Auto-focus permanente en el campo de lectura de ticket / código de barras
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!selectedTicket) {
        searchInputRef.current?.focus();
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [selectedTicket]);
  const [exitPaymentMethod, setExitPaymentMethod] = useState<PaymentMethod>(() => paymentGatewayConfig?.defaultMethod || 'cash');
  const [cashReceivedInput, setCashReceivedInput] = useState<string>('');
  const [discountInput, setDiscountInput] = useState<string>('0');
  const [exitError, setExitError] = useState<string | null>(null);

  // Validación Salida sin Ticket / Tarjeta de Propiedad
  const [isNoTicketPresented, setIsNoTicketPresented] = useState<boolean>(false);
  const [propertyCardNumber, setPropertyCardNumber] = useState<string>('');
  const [ownerFullName, setOwnerFullName] = useState<string>('');
  const [ownerDocNumber, setOwnerDocNumber] = useState<string>('');
  const [applyLostTicketFee, setApplyLostTicketFee] = useState<boolean>(true);

  // Grouped Sub-method selections
  const [selectedWalletId, setSelectedWalletId] = useState<string>('');
  const [selectedQrId, setSelectedQrId] = useState<string>('');
  const [selectedBreBId, setSelectedBreBId] = useState<string>('');
  const [selectedTerminalId, setSelectedTerminalId] = useState<string>('');
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('');

  // Rich payment details state
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [cardType, setCardType] = useState<'debit' | 'credit'>('debit');
  const [agreementName, setAgreementName] = useState<string>('');
  const [agreementNotes, setAgreementNotes] = useState<string>('');
  const [selectedAgreementId, setSelectedAgreementId] = useState<string>('');
  const [agreementSealInput, setAgreementSealInput] = useState<string>('');

  // Mixed payment state
  const [splitCashAmount, setSplitCashAmount] = useState<string>('');
  const [splitSecondCategory, setSplitSecondCategory] = useState<'wallet' | 'qr' | 'bre_b' | 'card' | 'transfer'>('wallet');
  const [splitSecondSubId, setSplitSecondSubId] = useState<string>('');
  const [splitSecondAmount, setSplitSecondAmount] = useState<string>('');
  const [splitSecondReference, setSplitSecondReference] = useState<string>('');
  const [splitCardType, setSplitCardType] = useState<'debit' | 'credit'>('debit');

  // Facturación Electrónica DIAN state
  const [isElectronicInvoiceRequested, setIsElectronicInvoiceRequested] = useState<boolean>(false);
  const [customerDocType, setCustomerDocType] = useState<'CC' | 'NIT' | 'CE' | 'PASSPORT'>('CC');
  const [customerDocNumber, setCustomerDocNumber] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerEmail, setCustomerEmail] = useState<string>('');

  // QR Modal State & PSE state
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrModalMethod, setQrModalMethod] = useState<PaymentMethod>('wallet');
  const [qrModalSubTitle, setQrModalSubTitle] = useState<string>('');
  const [qrModalAccountDetails, setQrModalAccountDetails] = useState<{
    accountNumber?: string;
    holderName?: string;
    entityName?: string;
  }>({});
  const [qrModalPseUrl, setQrModalPseUrl] = useState<string | undefined>(undefined);
  const [qrModalPseQrUrl, setQrModalPseQrUrl] = useState<string | undefined>(undefined);
  const [qrModalInitialTab, setQrModalInitialTab] = useState<'standard' | 'pse'>('standard');
  const [isPseTransferSelected, setIsPseTransferSelected] = useState<boolean>(false);

  // Active wallets, QRs, Bre-B keys, terminals, and bank accounts with robust fallbacks
  const activeWallets = useMemo<WalletOption[]>(() => {
    const raw = (paymentGatewayConfig?.wallets && paymentGatewayConfig.wallets.length > 0)
      ? paymentGatewayConfig.wallets
      : DEFAULT_WALLETS;
    const filtered = raw.filter(w => w.enabled !== false);
    return filtered.length > 0 ? filtered : DEFAULT_WALLETS;
  }, [paymentGatewayConfig?.wallets]);

  const activeQrs = useMemo<QrOption[]>(() => {
    const raw = (paymentGatewayConfig?.qrCodes && paymentGatewayConfig.qrCodes.length > 0)
      ? paymentGatewayConfig.qrCodes
      : DEFAULT_QR_CODES;
    const filtered = raw.filter(q => q.enabled !== false);
    return filtered.length > 0 ? filtered : DEFAULT_QR_CODES;
  }, [paymentGatewayConfig?.qrCodes]);

  const activeBreBKeys = useMemo<BreBKey[]>(() => {
    const raw = (paymentGatewayConfig?.breBKeys && paymentGatewayConfig.breBKeys.length > 0)
      ? paymentGatewayConfig.breBKeys
      : DEFAULT_BRE_B_KEYS;
    const filtered = raw.filter(k => k.enabled !== false);
    return filtered.length > 0 ? filtered : DEFAULT_BRE_B_KEYS;
  }, [paymentGatewayConfig?.breBKeys]);

  const activeTerminals = useMemo<CardTerminalOption[]>(() => {
    const raw = (paymentGatewayConfig?.terminals && paymentGatewayConfig.terminals.length > 0)
      ? paymentGatewayConfig.terminals
      : DEFAULT_TERMINALS;
    const filtered = raw.filter(t => t.enabled !== false);
    return filtered.length > 0 ? filtered : DEFAULT_TERMINALS;
  }, [paymentGatewayConfig?.terminals]);

  const activeBankAccounts = useMemo<BankAccountOption[]>(() => {
    const raw = (paymentGatewayConfig?.bankAccounts && paymentGatewayConfig.bankAccounts.length > 0)
      ? paymentGatewayConfig.bankAccounts
      : DEFAULT_BANK_ACCOUNTS;

    const mapped = raw.map((b, idx) => {
      const defaultMatch = DEFAULT_BANK_ACCOUNTS.find(d => d.bankName.toLowerCase() === b.bankName?.toLowerCase()) || DEFAULT_BANK_ACCOUNTS[idx % DEFAULT_BANK_ACCOUNTS.length];
      return {
        ...b,
        enabled: b.enabled !== false,
        enablePse: b.enablePse !== false,
        bankName: b.bankName || defaultMatch?.bankName || 'Bancolombia',
        accountType: b.accountType || defaultMatch?.accountType || 'savings',
        accountNumber: b.accountNumber || defaultMatch?.accountNumber || '458-923841-02',
        holderName: b.holderName || defaultMatch?.holderName || 'Estacionamiento Central SAS',
        holderId: b.holderId || defaultMatch?.holderId || '901.458.723-1',
        pseUrl: b.pseUrl || defaultMatch?.pseUrl || 'https://zonapagos.com/t_estacionamientocentral/pagos.asp',
        pseQrUrl: b.pseQrUrl || defaultMatch?.pseQrUrl || '/pse_logo.png',
      };
    });

    const filtered = mapped.filter(b => b.enabled);
    return filtered.length > 0 ? filtered : DEFAULT_BANK_ACCOUNTS;
  }, [paymentGatewayConfig?.bankAccounts]);

  // Set default sub-selection if not set or if current selected item is invalid
  useEffect(() => {
    if (!selectedWalletId || !activeWallets.some(w => w.id === selectedWalletId)) {
      if (activeWallets.length > 0) {
        setSelectedWalletId(activeWallets[0].id);
      }
    }
  }, [activeWallets, selectedWalletId]);

  useEffect(() => {
    if (!selectedQrId || !activeQrs.some(q => q.id === selectedQrId)) {
      if (activeQrs.length > 0) {
        setSelectedQrId(activeQrs[0].id);
      }
    }
  }, [activeQrs, selectedQrId]);

  useEffect(() => {
    if (!selectedBreBId || !activeBreBKeys.some(k => k.id === selectedBreBId)) {
      if (activeBreBKeys.length > 0) {
        setSelectedBreBId(activeBreBKeys[0].id);
      }
    }
  }, [activeBreBKeys, selectedBreBId]);

  useEffect(() => {
    if (!selectedTerminalId || !activeTerminals.some(t => t.id === selectedTerminalId)) {
      if (activeTerminals.length > 0) {
        setSelectedTerminalId(activeTerminals[0].id);
      }
    }
  }, [activeTerminals, selectedTerminalId]);

  useEffect(() => {
    if (!selectedBankAccountId || !activeBankAccounts.some(b => b.id === selectedBankAccountId)) {
      if (activeBankAccounts.length > 0) {
        setSelectedBankAccountId(activeBankAccounts[0].id);
      }
    }
  }, [activeBankAccounts, selectedBankAccountId]);

  // Transfer Channel (PSE vs Direct) and copy states
  const [transferChannel, setTransferChannel] = useState<'pse' | 'direct'>('pse');
  const [copiedPseLink, setCopiedPseLink] = useState(false);
  const [copiedBankAcc, setCopiedBankAcc] = useState(false);

  // Sync transferChannel with isPseTransferSelected
  useEffect(() => {
    if (transferChannel === 'pse') {
      setIsPseTransferSelected(true);
    } else {
      setIsPseTransferSelected(false);
    }
  }, [transferChannel]);

  const handleCopyText = (text: string, type: 'pse' | 'account') => {
    if (!text) return;
    try {
      navigator.clipboard.writeText(text);
    } catch {
      // Fallback
    }
    if (type === 'pse') {
      setCopiedPseLink(true);
      setTimeout(() => setCopiedPseLink(false), 2000);
    } else {
      setCopiedBankAcc(true);
      setTimeout(() => setCopiedBankAcc(false), 2000);
    }
  };

  // --- Table Filters & Live Clock ---
  const [tableFilterType, setTableFilterType] = useState<string>('all');
  const [tableSearch, setTableSearch] = useState<string>('');

  const [tick, setTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  // Sync plate requested from external
  useEffect(() => {
    if (selectedPlateForExit) {
      const match = activeTickets.find(t => t.plate.toUpperCase() === selectedPlateForExit.toUpperCase());
      if (match) {
        selectVehicleForExit(match);
      }
      onClearSelectedPlate?.();
    }
  }, [selectedPlateForExit, activeTickets, onClearSelectedPlate]);

  // Available spots filtered by chosen vehicle type
  const availableSpotsForType = useMemo(() => {
    const dedicated = spots.filter(s => s.type === entryVehicleType && s.status === 'available');
    if (dedicated.length > 0) return dedicated;
    // Fallback if no dedicated spots exist for this vehicle category specifically
    return spots.filter(s => s.status === 'available');
  }, [spots, entryVehicleType]);

  useEffect(() => {
    if (availableSpotsForType.length > 0) {
      if (!availableSpotsForType.some(s => s.code === entrySpotCode)) {
        setEntrySpotCode(availableSpotsForType[0].code);
      }
    } else {
      setEntrySpotCode('');
    }
  }, [entryVehicleType, availableSpotsForType, entrySpotCode]);

  // Hotkeys POS Profesionales: F2 (Entrada), F3 (Escáner/Salida), F4 (Cámara QR), F8 (Reimprimir)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F4') {
        e.preventDefault();
        onOpenTicketScanner?.();
      } else if (e.key === 'F2') {
        e.preventDefault();
        plateInputRef.current?.focus();
      } else if (e.key === 'F3') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F8') {
        if (currentUser?.permissions?.canReprintTickets === false) return;
        if (lastPaidExitTicket) {
          e.preventDefault();
          onPrintTicket(lastPaidExitTicket, 'exit');
          playSound('beep', soundEnabled);
        } else if (lastGeneratedTicket) {
          e.preventDefault();
          onPrintTicket(lastGeneratedTicket, 'entry');
          playSound('beep', soundEnabled);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenTicketScanner, lastPaidExitTicket, lastGeneratedTicket, onPrintTicket, soundEnabled]);

  // Handle Entry Submission
  const handleEntrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEntryError(null);
    setEntryWarning(null);
    setEntrySuccessMessage(null);

    const clean = formatPlate(entryPlate);
    if (!clean) {
      setEntryError('Por favor digite la placa o identificador del vehículo para registrar su entrada.');
      playSound('alert', soundEnabled);
      plateInputRef.current?.focus();
      return;
    }

    if (isForeignPlate) {
      if (isCountrySelectionMissing) {
        setEntryError('Debe seleccionar el país de procedencia en la lista para registrar una placa extranjera.');
        playSound('alert', soundEnabled);
        return;
      }
      if (isCustomCountryNameMissing) {
        setEntryError('Debe especificar el nombre del país en el campo correspondiente.');
        playSound('alert', soundEnabled);
        return;
      }
      if (!isPlateFormatValid) {
        setEntryError(`El formato de la placa '${clean}' no coincide con el estándar oficial de ${activeCountryRule?.name || 'este país'}. Estructura requerida: ${activeCountryRule?.description || ''} (ej. ${activeCountryRule?.example || ''}).`);
        playSound('alert', soundEnabled);
        plateInputRef.current?.focus();
        return;
      }
    } else {
      if (!isPlateFormatValid) {
        setEntryError(plateValidation.errorMessage || `La placa ingresada '${clean}' no tiene un formato válido.`);
        playSound('alert', soundEnabled);
        plateInputRef.current?.focus();
        return;
      }
    }

    // Validación adicional: verificar si la placa ya cuenta con un ticket activo en este u otro patio
    const alreadyParked = activeTickets.find(
      t => formatPlate(t.plate) === clean || t.plate.toUpperCase().trim() === clean
    );

    if (alreadyParked) {
      const warningMessage = `⚠️ ¡Atención! El vehículo con placa ${clean} ya se encuentra dentro del parqueadero con ticket activo #${alreadyParked.ticketNumber || 'N/A'} en el puesto ${alreadyParked.spotCode}.`;
      setEntryWarning(warningMessage);
      setEntryError(warningMessage);
      playSound('alert', soundEnabled);
      return;
    }

    // Auto-asignación de puesto si no se ha seleccionado uno manualmente
    let targetSpot = entrySpotCode;
    if (!targetSpot && availableSpotsForType.length > 0) {
      targetSpot = availableSpotsForType[0].code;
      setEntrySpotCode(targetSpot);
    }

    if (!targetSpot) {
      setEntryError('No hay plazas de estacionamiento disponibles para este tipo de vehículo.');
      playSound('alert', soundEnabled);
      return;
    }

    const originCountryValue = isForeignPlate ? selectedForeignCountryName : undefined;
    const countrySuffix = isForeignPlate 
      ? ` [Placa Extranjera${originCountryValue ? `: ${originCountryValue}` : ''}]` 
      : '';
    const subNote = subscriberData?.isSubscriber && subscriberData.subscriber
      ? `[Abonado Mensual: ${subscriberData.subscriber.fullName} - Vigencia: ${new Date(subscriberData.subscriber.endDate).toLocaleDateString('es-CO')}]`
      : '';
    const fullNotes = [entryNotes.trim(), countrySuffix.trim(), subNote].filter(Boolean).join(' ') || undefined;

    try {
      setIsSubmittingEntry(true);
      const newTicket = onRegisterEntry({
        plate: clean,
        vehicleType: entryVehicleType,
        spotCode: targetSpot,
        notes: fullNotes,
        isForeignPlate,
        originCountry: originCountryValue,
      });

      if (newTicket) {
        playSound('success', soundEnabled);
        setLastGeneratedTicket(newTicket);
        setEntrySuccessMessage(`¡Vehículo ${clean} ingresado exitosamente en plaza ${targetSpot}! Ticket: #${newTicket.ticketNumber}`);
        setEntryPlate('');
        setEntryNotes('');
        setIsForeignPlate(false);
        setForeignCountry('');
        setCustomForeignCountry('');
        setEntryWarning(null);
        plateInputRef.current?.focus();

        if (businessInfo.autoPrintOnEntry !== false && !businessInfo.silentBackgroundPrint) {
          onPrintTicket(newTicket, 'entry');
        }

        setTimeout(() => setEntrySuccessMessage(null), 8000);
      } else {
        setEntryError(`No se pudo registrar el ingreso de la placa '${clean}'. Verifique si la placa ya cuenta con un ticket activo.`);
        playSound('alert', soundEnabled);
      }
    } catch (err: any) {
      console.error('[OperationsView] Error en registro de ingreso:', err);
      setEntryError(`Error inesperado registrando el ingreso: ${err?.message || 'Error del sistema'}`);
      playSound('alert', soundEnabled);
    } finally {
      setIsSubmittingEntry(false);
    }
  };

  // Cancel / Reset Exit workflow
  const handleCancelExitProcess = () => {
    setSelectedTicket(null);
    setSearchQuery('');
    setCashReceivedInput('');
    setDiscountInput('0');
    setPaymentReference('');
    setAgreementName('');
    setAgreementNotes('');
    setSelectedAgreementId('');
    setAgreementSealInput('');
    setSplitCashAmount('');
    setSplitSecondAmount('');
    setSplitSecondReference('');
    setIsElectronicInvoiceRequested(false);
    setCustomerDocNumber('');
    setCustomerName('');
    setCustomerEmail('');
    setIsNoTicketPresented(false);
    setPropertyCardNumber('');
    setOwnerFullName('');
    setOwnerDocNumber('');
    setApplyLostTicketFee(true);
    setExitError(null);
    onClearSelectedPlate?.();
    playSound('beep', soundEnabled);
  };


  // Ensure current selected entry vehicle type exists in active categories
  useEffect(() => {
    if (configuredCategories.length > 0) {
      const exists = configuredCategories.some(c => c.id === entryVehicleType);
      if (!exists) {
        setEntryVehicleType(configuredCategories[0].id);
      }
    }
  }, [configuredCategories, entryVehicleType]);

  // Live calculation for selected ticket
  const liveCalculation = useMemo(() => {
    if (!selectedTicket) return null;
    const nowIso = new Date().toISOString();
    return calculateParkingFee(selectedTicket.entryTime, nowIso, selectedTicket.vehicleType, rates, vehicleCategories);
  }, [selectedTicket, rates, vehicleCategories, tick]);

  const lostTicketFeeAmount = (selectedTicket && getVehicleRate(selectedTicket.vehicleType, rates, vehicleCategories).lostTicketFee) || rates.lostTicketFee || 15000;
  const lostTicketAddition = (selectedTicket && isNoTicketPresented && applyLostTicketFee) ? lostTicketFeeAmount : 0;
  const discountVal = Math.max(0, parseFloat(discountInput) || 0);
  const finalTotalAmount = Math.max(0, (liveCalculation?.totalAmount || 0) + lostTicketAddition - discountVal);
  const cashReceivedVal = parseFloat(cashReceivedInput) || 0;
  const changeGiven = exitPaymentMethod === 'cash' ? Math.max(0, cashReceivedVal - finalTotalAmount) : 0;

  // Estados y validaciones de pago en tiempo real (monto exacto, insuficiente, exceso con vueltos)
  const hasCashTyped = cashReceivedInput.trim().length > 0;
  const isCashExact = exitPaymentMethod === 'cash' && finalTotalAmount > 0 && hasCashTyped && Math.abs(cashReceivedVal - finalTotalAmount) < 0.01;
  const isCashUnder = exitPaymentMethod === 'cash' && finalTotalAmount > 0 && hasCashTyped && cashReceivedVal < finalTotalAmount;
  const isCashOver = exitPaymentMethod === 'cash' && finalTotalAmount > 0 && hasCashTyped && cashReceivedVal > finalTotalAmount;
  const cashShortage = Math.max(0, finalTotalAmount - cashReceivedVal);

  const splitCashVal = parseFloat(splitCashAmount) || 0;
  const splitSecondVal = parseFloat(splitSecondAmount) || 0;
  const totalSplit = splitCashVal + splitSecondVal;
  const splitDiff = finalTotalAmount - totalSplit;
  const isSplitExact = exitPaymentMethod === 'mixed' && Math.abs(splitDiff) < 0.01;
  const isSplitUnder = exitPaymentMethod === 'mixed' && splitDiff > 0.01;
  const isSplitOver = exitPaymentMethod === 'mixed' && splitDiff < -0.01;

  // Validación de bloqueo para proceder
  const isPaymentBlocked = useMemo(() => {
    if (finalTotalAmount <= 0) return false;
    if (exitPaymentMethod === 'cash') {
      return !hasCashTyped || cashReceivedVal < finalTotalAmount;
    }
    if (exitPaymentMethod === 'mixed') {
      return !isSplitExact;
    }
    return false;
  }, [finalTotalAmount, exitPaymentMethod, hasCashTyped, cashReceivedVal, isSplitExact]);

  // Función para pasar rápidamente el efectivo actual a pago mixto
  const handleSwitchToSplitWithCurrentCash = () => {
    const cashVal = parseFloat(cashReceivedInput) || 0;
    const remainder = Math.max(0, finalTotalAmount - cashVal);
    setExitPaymentMethod('mixed');
    setSplitCashAmount(cashVal > 0 ? cashVal.toString() : '');
    setSplitSecondAmount(remainder.toString());
    playSound('beep', soundEnabled);
  };

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.trim().toUpperCase();
    return activeTickets.filter(
      t => t.plate.toUpperCase().includes(q) || t.ticketNumber.toUpperCase().includes(q) || t.spotCode.toUpperCase().includes(q)
    );
  }, [searchQuery, activeTickets]);

  const selectVehicleForExit = (ticket: ParkingTicket) => {
    setSelectedTicket(ticket);
    setSearchQuery(ticket.plate);
    setCashReceivedInput('');
    setDiscountInput('0');
    setPaymentReference('');
    setAgreementName('');
    setAgreementNotes('');
    setSelectedAgreementId('');
    setAgreementSealInput('');
    setSplitCashAmount('');
    setSplitSecondAmount('');
    setSplitSecondReference('');
    setIsElectronicInvoiceRequested(false);
    setCustomerDocNumber('');
    setCustomerName('');
    setCustomerEmail('');
    setIsNoTicketPresented(false);
    setPropertyCardNumber('');
    setOwnerFullName('');
    setOwnerDocNumber('');
    setApplyLostTicketFee(true);
    setExitPaymentMethod(paymentGatewayConfig?.defaultMethod || 'cash');
    setExitError(null);
    playSound('beep', soundEnabled);
  };

  // --- Lector de Código de Barras Físico (Pistola USB / Bluetooth / Wedge Láser) ---
  const { isGunScanning, lastScannedCode, processScannedBarcode } = useBarcodeScanner({
    activeTickets,
    onTicketFound: (ticket) => {
      // 1. Limpiar inmediatamente cualquier tipeo residual en el formulario de entrada
      setEntryPlate('');
      setEntryNotes('');
      setEntryError(null);
      setEntryWarning(null);
      plateInputRef.current?.blur();

      // 2. Cargar el vehículo en el módulo de salida y liquidación
      selectVehicleForExit(ticket);
      setBarcodeScanFeedback(`¡Ticket #${ticket.ticketNumber} (${ticket.plate}) escaneado con lector de barras!`);
      setTimeout(() => setBarcodeScanFeedback(null), 4500);

      // 3. Enfocar el campo de cobro en efectivo
      setTimeout(() => {
        const cashInput = document.getElementById('cashReceivedInput') as HTMLInputElement | null;
        if (cashInput) {
          cashInput.focus();
        }
      }, 120);
    },
    onTicketAlreadyPaid: (ticket) => {
      setEntryPlate('');
      plateInputRef.current?.blur();
      setExitError(`El ticket #${ticket.ticketNumber} (${ticket.plate}) ya fue liquidado y pagado previamente.`);
      setBarcodeScanFeedback(null);
    },
    onTicketNotFound: (rawCode) => {
      setEntryPlate('');
      setExitError(`Código de barras "${rawCode}" no encontrado en los tickets activos.`);
      setBarcodeScanFeedback(null);
    },
    enabled: true
  });

  // Open QR modal with appropriate details including PSE options
  const handleOpenQrModal = (
    method: PaymentMethod,
    subName: string,
    account?: string,
    holder?: string,
    entity?: string,
    pseUrl?: string,
    pseQrUrl?: string,
    initialTab: 'standard' | 'pse' = 'standard'
  ) => {
    setQrModalMethod(method);
    setQrModalSubTitle(subName);
    setQrModalAccountDetails({
      accountNumber: account,
      holderName: holder,
      entityName: entity,
    });
    setQrModalPseUrl(pseUrl);
    setQrModalPseQrUrl(pseQrUrl);
    setQrModalInitialTab(initialTab);
    setIsQrModalOpen(true);
    playSound('beep', soundEnabled);
  };

  // Handle Exit Submission
  const handleExitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingExit) return;
    setExitError(null);
    setIsSubmittingExit(true);

    try {
      if (!selectedTicket || !liveCalculation) {
        setExitError('Seleccione un vehículo para liquidar');
        return;
      }

    // Regla de Seguridad Obligatoria: Si no presenta ticket físico, debe presentar Tarjeta de Propiedad
    if (isNoTicketPresented) {
      if (!propertyCardNumber.trim() || !ownerFullName.trim() || !ownerDocNumber.trim()) {
        setExitError('Para autorizar la salida sin ticket impreso, es OBLIGATORIO registrar el N° de Tarjeta de Propiedad, Nombre del Titular y Documento de Identidad.');
        playSound('alert', soundEnabled);
        return;
      }
    }

    // Regla de Convenios Comerciales: Validación obligatoria de Sello / Factura aliada
    const currentAgreement = commercialAgreements?.find(a => a.id === selectedAgreementId);
    if (currentAgreement && currentAgreement.requiresSealOrVoucher) {
      if (!agreementSealInput.trim()) {
        const promptText = currentAgreement.sealPromptLabel || 'N° de Sello o Factura de compra';
        setExitError(`Para autorizar la salida con el convenio '${currentAgreement.name}', es OBLIGATORIO ingresar el ${promptText}.`);
        playSound('alert', soundEnabled);
        return;
      }
    }

    // Validación obligatoria para Facturación Electrónica DIAN
    if (isElectronicInvoiceRequested) {
      if (!customerDocNumber.trim()) {
        setExitError('Para emitir Factura Electrónica (DIAN), debe ingresar el Número de Identificación (Cédula o NIT).');
        playSound('alert', soundEnabled);
        return;
      }
      if (!customerName.trim()) {
        setExitError('Para emitir Factura Electrónica (DIAN), debe ingresar el Nombre o Razón Social del cliente.');
        playSound('alert', soundEnabled);
        return;
      }
    }

    if (exitPaymentMethod === 'cash' && finalTotalAmount > 0) {
      if (!hasCashTyped) {
        setExitError('Por favor digite el monto entregado por el cliente en efectivo o presione "Exacto".');
        playSound('alert', soundEnabled);
        return;
      }
      if (cashReceivedVal < finalTotalAmount) {
        setExitError(`El efectivo entregado (${formatCurrency(cashReceivedVal, rates.currencySymbol)}) es menor que el total a pagar (${formatCurrency(finalTotalAmount, rates.currencySymbol)}). Faltan ${formatCurrency(cashShortage, rates.currencySymbol)}.`);
        playSound('alert', soundEnabled);
        return;
      }
    }

    if (exitPaymentMethod === 'mixed') {
      if (Math.abs(splitDiff) > 0.01) {
        if (splitDiff > 0) {
          setExitError(`Falta por distribuir ${formatCurrency(splitDiff, rates.currencySymbol)} en pago mixto para completar ${formatCurrency(finalTotalAmount, rates.currencySymbol)}.`);
        } else {
          setExitError(`La suma de los pagos (${formatCurrency(totalSplit, rates.currencySymbol)}) supera el total a pagar por ${formatCurrency(Math.abs(splitDiff), rates.currencySymbol)}.`);
        }
        playSound('alert', soundEnabled);
        return;
      }
    }

    const currentWallet = activeWallets.find(w => w.id === selectedWalletId) || activeWallets[0] || DEFAULT_WALLETS[0];
    const currentQr = activeQrs.find(q => q.id === selectedQrId) || activeQrs[0] || DEFAULT_QR_CODES[0];
    const currentBreB = activeBreBKeys.find(b => b.id === selectedBreBId) || activeBreBKeys[0] || DEFAULT_BRE_B_KEYS[0];
    const currentTerminal = activeTerminals.find(t => t.id === selectedTerminalId) || activeTerminals[0] || DEFAULT_TERMINALS[0];
    const currentBankAccount = activeBankAccounts.find(b => b.id === selectedBankAccountId) || activeBankAccounts[0] || DEFAULT_BANK_ACCOUNTS[0];

    let paymentDetails: PaymentTransactionDetails = {
      method: exitPaymentMethod,
      methodLabel: getPaymentMethodMeta(exitPaymentMethod).label,
    };

    if (isNoTicketPresented) {
      paymentDetails.lostTicketDetails = {
        isLostTicket: true,
        propertyCardNumber: propertyCardNumber.trim(),
        ownerFullName: ownerFullName.trim(),
        ownerDocNumber: ownerDocNumber.trim(),
        lostTicketFeeApplied: applyLostTicketFee ? lostTicketFeeAmount : 0,
      };
    }

    if (exitPaymentMethod === 'cash') {
      paymentDetails = {
        method: 'cash',
        methodLabel: 'Efectivo en Caja',
      };
    } else if (exitPaymentMethod === 'card') {
      paymentDetails = {
        method: 'card',
        methodLabel: 'Tarjeta / Datáfono',
        cardType,
        cardTerminal: currentTerminal?.name || 'Datáfono Redeban',
        referenceNumber: paymentReference.trim() || undefined,
      };
    } else if (exitPaymentMethod === 'wallet') {
      paymentDetails = {
        method: 'wallet',
        methodLabel: `Billetera (${currentWallet?.name || 'Digital'})`,
        subMethodId: currentWallet?.id,
        subMethodName: currentWallet?.name,
        walletAccountPhone: currentWallet?.phoneNumber,
        referenceNumber: paymentReference.trim() || undefined,
      };
    } else if (exitPaymentMethod === 'qr') {
      paymentDetails = {
        method: 'qr',
        methodLabel: `QR (${currentQr?.name || 'Bancario'})`,
        subMethodId: currentQr?.id,
        subMethodName: currentQr?.name,
        referenceNumber: paymentReference.trim() || undefined,
      };
    } else if (exitPaymentMethod === 'bre_b') {
      paymentDetails = {
        method: 'bre_b',
        methodLabel: `Llave Bre-B (${currentBreB?.registeredEntity || 'Interoperable'})`,
        subMethodId: currentBreB?.id,
        subMethodName: currentBreB?.keyType ? `${currentBreB.keyType}: ${currentBreB.keyValue}` : 'Llave Bre-B',
        breBKeyDetails: currentBreB ? `${currentBreB.keyType}: ${currentBreB.keyValue} (${currentBreB.registeredEntity})` : undefined,
        referenceNumber: paymentReference.trim() || undefined,
      };
    } else if (exitPaymentMethod === 'transfer') {
      paymentDetails = {
        method: 'transfer',
        methodLabel: isPseTransferSelected 
          ? `Transferencia PSE (${currentBankAccount?.bankName || 'PSE'})` 
          : `Transferencia (${currentBankAccount?.bankName || 'Bancaria'})`,
        subMethodId: currentBankAccount?.id,
        subMethodName: currentBankAccount?.bankName,
        accountDetails: currentBankAccount ? {
          accountNumber: currentBankAccount.accountNumber,
          holderName: currentBankAccount.holderName,
          entityName: `${currentBankAccount.bankName} (${currentBankAccount.accountType === 'savings' ? 'Ahorros' : 'Corriente'})`
        } : undefined,
        referenceNumber: paymentReference.trim() || undefined,
        isPsePayment: isPseTransferSelected,
        psePaymentUrl: currentBankAccount?.pseUrl || paymentGatewayConfig?.generalPseUrl,
      };
    } else if (exitPaymentMethod === 'agreement') {
      paymentDetails = {
        method: 'agreement',
        methodLabel: 'Convenio / Cortesía Comercial',
        agreementName: agreementName.trim() || 'Convenio General',
        notes: agreementNotes.trim() || undefined,
      };
    } else if (exitPaymentMethod === 'mixed') {
      const splitCashVal = parseFloat(splitCashAmount) || 0;
      const splitSecondVal = parseFloat(splitSecondAmount) || 0;
      
      let secondName = 'Medio Digital';
      if (splitSecondCategory === 'wallet') {
        const w = activeWallets.find(x => x.id === splitSecondSubId) || activeWallets[0];
        secondName = `Billetera ${w ? w.name : ''}`;
      } else if (splitSecondCategory === 'qr') {
        const q = activeQrs.find(x => x.id === splitSecondSubId) || activeQrs[0];
        secondName = `QR ${q ? q.name : ''}`;
      } else if (splitSecondCategory === 'bre_b') {
        const b = activeBreBKeys.find(x => x.id === splitSecondSubId) || activeBreBKeys[0];
        secondName = `Bre-B ${b ? b.registeredEntity : ''}`;
      } else if (splitSecondCategory === 'card') {
        const t = activeTerminals.find(x => x.id === splitSecondSubId) || activeTerminals[0];
        const terminalName = t ? t.name : 'Datáfono';
        const cardLabel = splitCardType === 'debit' ? 'Débito' : 'Crédito';
        secondName = `${terminalName} (${cardLabel})`;
      } else if (splitSecondCategory === 'transfer') {
        const b = activeBankAccounts.find(x => x.id === splitSecondSubId) || activeBankAccounts[0];
        secondName = `Transferencia ${b ? b.bankName : ''}`;
      }

      paymentDetails = {
        method: 'mixed',
        methodLabel: 'Pago Mixto Combinado',
        splitPayments: [
          {
            id: 'split-1',
            method: 'cash',
            methodName: 'Efectivo',
            amount: splitCashVal,
          },
          {
            id: 'split-2',
            method: splitSecondCategory as any,
            methodName: secondName,
            amount: splitSecondVal,
            subMethodId: splitSecondSubId || undefined,
            cardType: splitSecondCategory === 'card' ? splitCardType : undefined,
            reference: splitSecondReference.trim() || undefined,
          }
        ]
      };
    }

    // Facturación Electrónica DIAN
    if (isElectronicInvoiceRequested) {
      const consecutive = (businessInfo.dianCurrentNumber || 1040) + 1;
      const rawPrefix = (businessInfo.dianPrefix || 'FE').trim();
      const prefix = rawPrefix.endsWith('-') ? rawPrefix : `${rawPrefix}-`;
      const now = new Date();
      const issueDate = now.toISOString().split('T')[0];
      const issueTime = now.toTimeString().split(' ')[0];
      const customerDoc = customerDocNumber.trim() || '222222222222';

      const transmission = await transmitInvoiceToDian({
        invoiceNumber: `${prefix}${consecutive}`,
        prefix,
        consecutive,
        issueDate,
        issueTime,
        nitEmitter: businessInfo.nit,
        emitterName: businessInfo.name,
        customer: {
          name: customerName.trim() || 'Consumidor Final',
          documentNumber: customerDoc,
          docType: customerDocType,
          email: customerEmail.trim() || undefined,
        },
        subtotal: liveCalculation.baseAmount,
        taxAmount: liveCalculation.taxAmount,
        discountAmount: discountVal,
        totalAmount: finalTotalAmount,
        paymentMethodCode: exitPaymentMethod === 'card' ? '48' : exitPaymentMethod === 'transfer' ? '47' : '10',
        resolutionNumber: businessInfo.dianResolutionNumber || '18764002918234',
        technicalKey: businessInfo.dianTechnicalKey,
        softwareId: businessInfo.dianSoftwareId,
        environment: businessInfo.dianEnvironment,
        mode: businessInfo.dianEmissionMode || 'simulator',
        providerConfig: {
          provider: businessInfo.dianProvider || 'factus',
          apiKey: businessInfo.dianProviderApiKey,
          apiUrl: businessInfo.dianProviderApiUrl,
          clientId: businessInfo.dianProviderClientId,
        },
        directConfig: {
          certPassword: businessInfo.dianCertPassword,
          softwarePin: businessInfo.dianSoftwarePin,
          testSetId: businessInfo.dianTestSetId,
        }
      });

      paymentDetails.isElectronicInvoice = true;
      paymentDetails.electronicInvoiceNumber = consecutive.toString();
      paymentDetails.cufe = transmission.cufe;
      paymentDetails.qrUrl = transmission.qrUrl;
      paymentDetails.xmlUuid = transmission.xmlUuid;
      paymentDetails.trackId = transmission.trackId;
      paymentDetails.customerDocType = customerDocType;
      paymentDetails.customerDocument = customerDoc;
      paymentDetails.customerName = customerName.trim() || 'Consumidor Final';
      paymentDetails.customerEmail = customerEmail.trim() || undefined;
    }

    const paidTicket = onRegisterExit(selectedTicket.id, {
      paymentMethod: exitPaymentMethod,
      cashReceived: exitPaymentMethod === 'cash' ? cashReceivedVal : undefined,
      changeGiven: exitPaymentMethod === 'cash' ? changeGiven : undefined,
      discountAmount: discountVal > 0 ? discountVal : undefined,
      commercialAgreementId: currentAgreement?.id,
      commercialAgreementName: currentAgreement?.name,
      commercialAgreementSealOrVoucher: currentAgreement ? agreementSealInput.trim() : undefined,
      commercialAgreementDiscountType: currentAgreement?.discountType,
      paymentDetails,
    });

    if (paidTicket) {
      setLastPaidExitTicket(paidTicket);
      playSound('cash', soundEnabled);
      if (businessInfo.autoPrintOnExit && !businessInfo.silentBackgroundPrint) {
        onPrintTicket(paidTicket, 'exit');
      }
      setSelectedTicket(null);
      setSearchQuery('');
      setCashReceivedInput('');
      setDiscountInput('0');
      setPaymentReference('');
      setAgreementName('');
      setAgreementNotes('');
    setSelectedAgreementId('');
    setAgreementSealInput('');
      setSplitCashAmount('');
      setSplitSecondAmount('');
      setSplitSecondReference('');
      setIsElectronicInvoiceRequested(false);
      setCustomerDocNumber('');
      setCustomerName('');
      setCustomerEmail('');
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 120);
    }
  } finally {
    setIsSubmittingExit(false);
  }
};

  const getVehicleIcon = (type: string, className = 'w-4 h-4') => {
    return renderVehicleIcon(type, className, vehicleCategories);
  };

  const getVehicleName = (type: string) => {
    const custom = vehicleCategories?.find(c => c.id === type);
    if (custom) return custom.name;
    switch (type) {
      case 'car': return 'Automóvil';
      case 'motorcycle': return 'Motocicleta';
      case 'suv': return 'Camioneta / SUV';
      case 'bicycle': return 'Bicicleta';
      case 'truck': return 'Camión / Pesado';
      case 'van': return 'Furgón / Van';
      default: return type.toUpperCase();
    }
  };

  // Filtered active tickets in table
  const filteredActiveTickets = useMemo(() => {
    return activeTickets.filter((t) => {
      const matchesType = tableFilterType === 'all' || t.vehicleType === tableFilterType;
      const matchesSearch =
        !tableSearch.trim() ||
        t.plate.toUpperCase().includes(tableSearch.trim().toUpperCase()) ||
        t.ticketNumber.toUpperCase().includes(tableSearch.trim().toUpperCase()) ||
        t.spotCode.toUpperCase().includes(tableSearch.trim().toUpperCase());
      return matchesType && matchesSearch;
    });
  }, [activeTickets, tableFilterType, tableSearch]);

  const currentWallet = activeWallets.find(w => w.id === selectedWalletId) || activeWallets[0] || DEFAULT_WALLETS[0];
  const currentQr = activeQrs.find(q => q.id === selectedQrId) || activeQrs[0] || DEFAULT_QR_CODES[0];
  const currentBreB = activeBreBKeys.find(b => b.id === selectedBreBId) || activeBreBKeys[0] || DEFAULT_BRE_B_KEYS[0];
  const currentTerminal = activeTerminals.find(t => t.id === selectedTerminalId) || activeTerminals[0] || DEFAULT_TERMINALS[0];
  const currentBankAccount = activeBankAccounts.find(b => b.id === selectedBankAccountId) || activeBankAccounts[0] || DEFAULT_BANK_ACCOUNTS[0];

  return (
    <div className={`wz-patio-root space-y-6 ${glass ? 'wz-glass rounded-[28px] p-3 md:p-4' : ''}`}>
      {/* ========================================================= */}
      {/* PRO MAX: RADAR TÁCTICO DE OCUPACIÓN Y TELEMETRÍA EN TIEMPO REAL */}
      {/* ========================================================= */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 wz-surface rounded-2xl border border-slate-900/[0.06] bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,.05),0_10px_24px_-16px_rgba(15,23,42,.3)] dark:border-white/[0.07] dark:bg-slate-900">
        {/* Libres */}
        <div className="flex items-center gap-3 px-4 py-3.5 bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30 rounded-2xl relative overflow-hidden">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-bold shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
              <span className="text-[13px] font-medium text-emerald-800 dark:text-emerald-300 block">Cupos Libres</span>
            </div>
            <span className="font-display text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {spots.filter(s => s.status === 'available').length}
            </span>
          </div>
        </div>

        {/* Ocupados */}
        <div className="flex items-center gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 rounded-2xl relative overflow-hidden">
          <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center font-bold shrink-0">
            <Car className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span className="text-[13px] font-medium text-amber-800 dark:text-amber-300 block">En Patio (Activos)</span>
            </div>
            <span className="font-display text-3xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
              {activeTickets.length}
            </span>
          </div>
        </div>

        {/* Capacidad Ocupación */}
        <div className="flex items-center gap-3 px-4 py-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl relative overflow-hidden">
          <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-500/15 text-sky-700 dark:text-sky-400 flex items-center justify-center font-bold shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-slate-600 dark:text-slate-400">Capacidad Total</span>
              <span className="text-sm font-bold tabular-nums text-sky-700 dark:text-sky-400">
                {spots.length > 0 ? Math.round((activeTickets.length / spots.length) * 100) : 0}%
              </span>
            </div>
            <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full overflow-hidden mt-1">
              <div 
                className="h-full bg-gradient-to-r from-emerald-500 via-amber-500 to-rose-500 transition-all duration-500" 
                style={{ width: `${Math.min(100, spots.length > 0 ? Math.round((activeTickets.length / spots.length) * 100) : 0)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Atajos Rápidos POS Hardware */}
        <div className="flex items-center justify-between px-4 py-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
          <div className="text-[13px] leading-tight space-y-1.5 w-full">
            <span className="font-medium text-slate-600 dark:text-slate-400 block text-[13px]">Teclas Rápidas Terminal:</span>
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <span className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1 rounded-lg font-semibold text-amber-600 dark:text-amber-400">F2 Entrada</span>
              <span className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1 rounded-lg font-semibold text-emerald-600 dark:text-emerald-400">F3 Salida</span>
              <span className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1 rounded-lg font-semibold text-sky-600 dark:text-sky-400">F8 Reimprimir</span>
            </div>
          </div>
        </div>
      </div>

      {/* Banner de Reimpresión Rápida de Última Salida */}
      {lastPaidExitTicket && (
        <div className="rounded-xl border px-3.5 py-3 bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30 flex items-center justify-between gap-3 text-sm animate-in fade-in">
          <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>Última salida cobrada: <strong className="font-mono text-emerald-950 dark:text-white underline">{lastPaidExitTicket.plate}</strong> (#{lastPaidExitTicket.ticketNumber}) · Total: <strong>{formatCurrency(lastPaidExitTicket.totalAmount, rates.currencySymbol)}</strong> ({lastPaidExitTicket.paymentMethod})</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {currentUser?.permissions?.canReprintTickets !== false && (
              <button
                type="button"
                onClick={() => onPrintTicket(lastPaidExitTicket, 'exit')}
                className="min-h-[44px] px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold text-sm flex items-center gap-1.5 transition cursor-pointer dark:bg-slate-700 dark:hover:bg-slate-600"
                title="Reimprimir último recibo de salida por atasco de papel (F8)"
              >
                <Printer className="w-3.5 h-3.5 text-amber-400" />
                <span>Reimprimir Factura (F8)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setLastPaidExitTicket(null)}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded-xl hover:bg-slate-200/50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
              title="Cerrar aviso de última salida"
              aria-label="Cerrar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TOP SECTION: TWO CLEAN, SPACIOUS WORK CARDS               */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* ========================================================= */}
        {/* CARD 1: INGRESO RÁPIDO DE VEHÍCULO                        */}
        {/* ========================================================= */}
        <div className="lg:col-span-5 wz-surface rounded-[22px] border border-slate-900/[0.06] bg-gradient-to-b from-white to-slate-50/60 shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:from-slate-900 dark:to-slate-900/80 dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] overflow-hidden flex flex-col text-[var(--text-primary)]">
          {/* Card Header */}
          <div className="px-5 pt-5 pb-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white dark:from-slate-700 dark:to-slate-800 flex items-center justify-center font-bold">
                <ArrowDownRight className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">Terminal de Entrada</h3>
                <p className="text-[13px] text-slate-600 dark:text-slate-400">Expedición y timbrado de ticket</p>
              </div>
            </div>
            <span className="text-[13px] font-semibold tabular-nums bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 px-3 py-1 rounded-full">
              ● {spots.filter(s => s.status === 'available').length} Libres
            </span>
          </div>

          <div className="p-5">
            {entrySuccessMessage && (
              <div className="mb-4 px-3.5 py-3 bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30 rounded-xl text-sm text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2 animate-in fade-in">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span className="font-bold">{entrySuccessMessage}</span>
                </div>
                {lastGeneratedTicket && currentUser?.permissions?.canReprintTickets !== false && (
                  <button
                    type="button"
                    onClick={() => onPrintTicket(lastGeneratedTicket, 'entry')}
                    className="min-h-[44px] px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-sm flex items-center gap-1.5 transition cursor-pointer shrink-0"
                    title="Ver en pantalla o reimprimir ticket de ingreso"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Ver / Imprimir Ticket</span>
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleEntrySubmit} className="space-y-4">
              {/* Vehicle Type Selection - Tactical Cockpit Instrument */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[13px] font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                    <span>Tipo de Vehículo:</span>
                    <span className="text-blue-700 dark:text-blue-300 font-bold">
                      {configuredCategories.find(c => c.id === entryVehicleType)?.name || entryVehicleType}
                    </span>
                  </label>
                  <span className="text-xs text-slate-600 dark:text-slate-400 font-semibold tabular-nums">
                    {spots.filter(s => s.type === entryVehicleType && s.status === 'available').length} celdas libres
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {configuredCategories.map((cat) => {
                    const isSelected = entryVehicleType === cat.id;
                    const availableForThis = spots.filter(s => s.type === cat.id && s.status === 'available').length;

                    return (
                      <button
                        key={cat.id}
                        type="button"
                        aria-selected={isSelected}
                        title={`${cat.name} (${availableForThis} disponibles)`}
                        aria-label={`${cat.name} (${availableForThis} disponibles)`}
                        onClick={() => {
                          setEntryVehicleType(cat.id);
                          playSound('beep', soundEnabled);
                        }}
                        className={`min-h-[56px] sm:min-h-[60px] rounded-2xl px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 flex items-center justify-center cursor-pointer p-2 ${
                          isSelected
                            ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100'
                            : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {getVehicleIcon(
                          cat.icon || cat.id,
                          isSelected
                            ? 'w-8 h-8 sm:w-9 sm:h-9 text-slate-950 transition-transform stroke-[2.2]'
                            : 'w-7 h-7 sm:w-8 sm:h-8 text-slate-600 dark:text-slate-400 transition-transform stroke-[1.8]'
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* License Plate Input */}
              <div>
                {/* Toggle: ¿Es placa extranjera? */}
                <div className="flex items-center justify-between px-3.5 py-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl mb-3 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
                      isForeignPlate ? 'bg-sky-500/20 text-sky-700 dark:text-sky-400 border border-sky-500/30' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                    }`}>
                      <Globe className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 block">
                        ¿Es placa extranjera?
                      </span>
                      <span className="text-xs text-slate-600 dark:text-slate-400 block">
                        {isForeignPlate
                          ? 'Selecciona el país de origen de la matrícula'
                          : 'Formato estándar nacional (6 caracteres)'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isForeignPlate}
                    onClick={() => {
                      const next = !isForeignPlate;
                      setIsForeignPlate(next);
                      if (!next) {
                        setForeignCountry('');
                        setCustomForeignCountry('');
                      }
                      if (entryError) setEntryError(null);
                      if (entryWarning) setEntryWarning(null);
                    }}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                      isForeignPlate ? 'bg-sky-500' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                    title={isForeignPlate ? 'Desactivar placa extranjera' : 'Activar placa extranjera'}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        isForeignPlate ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Selector de País (SÓLO APARECE SI EL TOGGLE '¿Es placa extranjera?' ESTÁ ACTIVO) */}
                {isForeignPlate && (
                  <div className="mb-3 px-3.5 py-3 bg-sky-50 border border-sky-200 dark:bg-sky-500/10 dark:border-sky-500/30 rounded-xl space-y-2.5 animate-fadeIn">
                    <div className="flex items-center justify-between">
                      <label htmlFor="foreign-country-select" className="text-[13px] font-medium text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                        <span>País de Procedencia</span>
                        <span className="text-xs text-amber-700 dark:text-amber-400 font-normal">(Obligatorio)</span>
                      </label>
                      {foreignCountry && activeCountryRule && (
                        <span className="text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-100 dark:bg-sky-900/60 px-2 py-0.5 rounded-lg border border-sky-200 dark:border-sky-700/50">
                          {activeCountryRule.flag} {activeCountryRule.name}
                        </span>
                      )}
                    </div>

                    <select
                      id="foreign-country-select"
                      value={foreignCountry}
                      onChange={(e) => {
                        setForeignCountry(e.target.value);
                        if (entryError) setEntryError(null);
                        if (entryWarning) setEntryWarning(null);
                      }}
                      className={`w-full min-h-[48px] rounded-xl px-3.5 text-base font-semibold outline-none transition cursor-pointer ${
                        !foreignCountry
                          ? 'bg-rose-50 dark:bg-rose-950/30 border border-rose-500 text-rose-800 dark:text-rose-200 focus:ring-4 focus:ring-rose-500/25 focus:border-rose-600'
                          : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600'
                      }`}
                    >
                      {FOREIGN_COUNTRY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium">
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    {/* Validación visual obligatoria si no se ha elegido un país de la lista */}
                    {!foreignCountry && (
                      <div className="px-3.5 py-3 bg-rose-50 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/30 rounded-xl text-sm text-rose-800 dark:text-rose-300 flex items-start gap-2 animate-in fade-in duration-200">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700 dark:text-rose-400 mt-0.5" />
                        <div>
                          <strong className="text-rose-900 dark:text-rose-200 block font-bold">⚠️ Selección de país requerida</strong>
                          <span className="text-[13px] text-rose-800 dark:text-rose-300/90 leading-tight block mt-0.5">
                            Debe elegir el país de procedencia de la lista para validar el formato oficial de la placa y habilitar el registro.
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Formato guía oficial según el país seleccionado */}
                    {foreignCountry && activeCountryRule && (
                      <div className="px-3.5 py-3 bg-white dark:bg-slate-900/90 border border-sky-200 dark:border-sky-500/40 rounded-xl text-sm space-y-1.5">
                        <div className="flex items-center justify-between text-[13px] text-sky-900 dark:text-sky-200">
                          <span className="font-bold flex items-center gap-1.5">
                            <span className="text-base">{activeCountryRule.flag}</span>
                            <span>Estructura oficial para {activeCountryRule.name}:</span>
                          </span>
                          <span className="font-mono font-semibold text-sky-800 dark:text-sky-300 bg-sky-100 dark:bg-sky-950/90 px-2 py-0.5 rounded-lg border border-sky-200 dark:border-sky-700/60 text-xs">
                            Ejemplo: {activeCountryRule.example}
                          </span>
                        </div>
                        <p className="text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {activeCountryRule.description}
                        </p>
                        <div className="flex items-center gap-2 pt-0.5 text-xs text-slate-700 dark:text-slate-200">
                          <span className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            Longitud requerida: {activeCountryRule.minLength === activeCountryRule.maxLength ? `${activeCountryRule.minLength} caracteres` : `${activeCountryRule.minLength} a ${activeCountryRule.maxLength} caracteres`}
                          </span>
                        </div>
                      </div>
                    )}

                    {foreignCountry === 'Otro país' && (
                      <div className="pt-1 space-y-1">
                        <input
                          type="text"
                          value={customForeignCountry}
                          onChange={(e) => setCustomForeignCountry(e.target.value)}
                          placeholder="Especifique el país de procedencia (Obligatorio)..."
                          maxLength={30}
                          className={`w-full min-h-[48px] bg-white dark:bg-slate-800 border rounded-xl px-3.5 text-base outline-none transition focus:ring-4 focus:ring-blue-500/25 ${
                            !customForeignCountry.trim()
                              ? 'border-rose-500 text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/20 placeholder:text-rose-400 dark:placeholder:text-rose-700/60'
                              : 'border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600'
                          }`}
                        />
                        {!customForeignCountry.trim() && (
                          <p className="text-[13px] text-rose-700 dark:text-rose-400 font-semibold flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>Por favor ingrese el nombre del país extranjero.</span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Encabezado del campo de placa */}
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <label className="text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      {isForeignPlate
                        ? `Placa ${activeCountryRule && foreignCountry ? activeCountryRule.name : 'Extranjera'}`
                        : 'Placa del Vehículo'}
                    </label>
                    {onOpenAnprCamera && (
                      <button
                        type="button"
                        onClick={onOpenAnprCamera}
                        className="flex items-center gap-1 min-h-[44px] text-[13px] font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900 border border-sky-200 dark:border-sky-800/80 px-3 rounded-xl transition cursor-pointer"
                        title="Reconocer matrícula con cámara ANPR / LPR con IA"
                      >
                        <Camera className="w-3.5 h-3.5 text-sky-500" />
                        <span>Cámara ANPR</span>
                      </button>
                    )}
                  </div>

                  <span className={`text-xs font-semibold transition-colors ${
                    isCountrySelectionMissing
                      ? 'text-amber-700 dark:text-amber-400'
                      : isPlateInvalid
                      ? 'text-rose-700 dark:text-rose-400'
                      : isPlateFormatValid
                      ? (isForeignPlate ? 'text-sky-700 dark:text-sky-400' : 'text-emerald-700 dark:text-emerald-400')
                      : 'text-slate-700 dark:text-slate-200'
                  }`}>
                    {isCountrySelectionMissing ? (
                      '⚠️ Seleccione país primero'
                    ) : isForeignPlate ? (
                      isPlateInvalid ? (
                        `Formato no legal (${cleanPlate.length} carac.)`
                      ) : isPlateFormatValid ? (
                        `✓ Formato legal oficial (${activeCountryRule?.flag || 'EXT'})`
                      ) : (
                        `Formato oficial: ${activeCountryRule?.example || 'Alfanumérico'}`
                      )
                    ) : isNonMotorized ? (
                      isPlateFormatValid ? '✓ Identificador verificado' : 'Identificador interno (1-10 carac.)'
                    ) : (
                      isPlateInvalid ? (
                        `Formato no legal (${cleanPlate.length} carac.)`
                      ) : isPlateFormatValid ? (
                        '✓ Formato legal colombiano (RUNT)'
                      ) : isBus ? (
                        'Buses y Busetas (ABC123)'
                      ) : isMotorcycle ? (
                        'Motos (ABC12D / AB1234)'
                      ) : isTruck ? (
                        'Carga y Pesados (ABC123)'
                      ) : (
                        'Carros y Automóviles (ABC123)'
                      )
                    )}
                  </span>
                </div>

                {/* MATRÍCULA VEHICULAR FÍSICA EN RELIEVE (AUTOMOTIVE EMBOSSED PLATE) */}
                <div className={`pk-plate-frame ${isForeignPlate ? 'pk-plate-frame-foreign' : ''} ${isPlateInvalid ? 'pk-plate-frame-error' : ''}`}>
                  {/* Tornillos de fijación metálicos simulados */}
                  <span className="pk-plate-rivet pk-plate-rivet-tl" />
                  <span className="pk-plate-rivet-tr" />
                  <span className="pk-plate-rivet-bl" />
                  <span className="pk-plate-rivet-br" />

                  {/* Cinta superior oficial de la matrícula */}
                  <div className="flex items-center justify-between px-3 pt-0.5 pb-1 select-none">
                    <span className="text-xs font-bold uppercase tracking-[0.2em] text-black font-sans">
                      {isForeignPlate ? (activeCountryRule ? `${activeCountryRule.flag} ${activeCountryRule.name}` : 'EXTRANJERO') : '🇨🇴 COLOMBIA'}
                    </span>
                    <span className="text-xs font-mono font-bold text-black/80 bg-black/10 px-2 py-0.5 rounded border border-black/20">
                      {plateCategoryBadgeLabel}
                    </span>
                  </div>

                  {/* Input de matrícula en relieve metálico */}
                  <div className="relative my-0.5">
                    <input
                      ref={plateInputRef}
                      id="entryPlateInput"
                      type="text"
                      value={entryPlate}
                      disabled={isCountrySelectionMissing}
                      onChange={(e) => {
                        const maxL = activeCountryRule ? activeCountryRule.maxLength : (isForeignPlate ? 10 : 6);
                        const val = formatPlate(e.target.value).slice(0, maxL);
                        setEntryPlate(val);
                        if (entryError) setEntryError(null);
                        if (entryWarning) setEntryWarning(null);
                      }}
                      placeholder={
                        isCountrySelectionMissing
                          ? "SELECCIONE PAÍS..."
                          : isNonMotorized
                          ? "BICI01"
                          : isMotorcycle
                          ? "ABC 12D"
                          : "ABC 123"
                      }
                      maxLength={activeCountryRule ? activeCountryRule.maxLength : (isForeignPlate ? 10 : 6)}
                      autoComplete="off"
                      autoFocus
                      className="pk-plate-input"
                    />
                  </div>

                  {/* Borde inferior: Ciudad o RUNT Oficial */}
                  <div className="flex items-center justify-between px-3 pt-0.5 text-xs font-bold text-black/80 font-mono select-none">
                    <span className="tracking-widest">MIN TRANSPORTE</span>
                    <span className="tracking-[0.2em] uppercase font-sans font-bold">
                      {businessInfo?.branchName || 'RUNT OFICIAL'}
                    </span>
                    <span className="tracking-widest">{isForeignPlate ? 'INT' : 'RUNT'}</span>
                  </div>
                </div>

                {/* Mensaje visual si la longitud o formato es inválido */}
                {isPlateInvalid && !isCountrySelectionMissing && activeCountryRule && (
                  <div className="mt-2 px-3.5 py-3 bg-rose-50 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/30 rounded-xl text-sm text-rose-800 dark:text-rose-300 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-rose-900 dark:text-rose-200 block">
                        Formato de placa no válido para {activeCountryRule.name} {activeCountryRule.flag}
                      </span>
                      <p className="mt-0.5 text-[13px] text-rose-800 dark:text-rose-300/90 leading-relaxed">
                        La placa ingresada (<strong>{cleanPlate}</strong>) no cumple con la estructura requerida.
                        <br />
                        <strong>Estructura:</strong> {activeCountryRule.description}.
                        <br />
                        <span className="text-amber-800 dark:text-amber-300 font-mono font-bold">Ejemplo válido: {activeCountryRule.example}</span>
                      </p>
                    </div>
                  </div>
                )}

                {/* Mensaje visual si el formato es válido y sin duplicados */}
                {isPlateFormatValid && !duplicateActiveTicket && activeCountryRule && (
                  <div className={`mt-2 px-3.5 py-3 rounded-xl text-sm flex items-center gap-2 ${
                    isForeignPlate 
                      ? 'bg-sky-50 border border-sky-200 dark:bg-sky-500/10 dark:border-sky-500/30 text-sky-800 dark:text-sky-300' 
                      : 'bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                  }`}>
                    <Check className={`w-4 h-4 shrink-0 ${isForeignPlate ? 'text-sky-700 dark:text-sky-400' : 'text-emerald-700 dark:text-emerald-400'}`} />
                    <span>
                      {isForeignPlate
                        ? `✓ Placa verificada con formato oficial de ${activeCountryRule.name} ${activeCountryRule.flag} (${cleanPlate}). Listo para registrar.`
                        : `✓ Formato estándar nacional verificado (${cleanPlate}). Listo para registrar.`}
                    </span>
                  </div>
                )}

                {/* Alertas de Abonado / Mensualidad en tiempo real */}
                {subscriberData?.isSubscriber && subscriberData.subscriber && subscriberData.subscriber.status === 'active' && (
                  <div className="mt-2 px-3.5 py-3 bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30 rounded-xl text-sm text-emerald-950 dark:text-emerald-100 flex items-start justify-between gap-3 animate-in fade-in">
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 text-xs border border-emerald-200 dark:border-emerald-500/30">
                            🚗 VEHÍCULO ABONADO ACTIVO
                          </span>
                          {subscriberData.subscriber.assignedSpotCode && (
                            <span className="text-xs font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-2 py-0.5 rounded-lg border border-slate-300 dark:border-slate-700">
                              Plaza Reservada: {subscriberData.subscriber.assignedSpotCode}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 font-bold text-slate-900 dark:text-white">
                          {subscriberData.subscriber.fullName} {subscriberData.subscriber.phone ? `· Tel: ${subscriberData.subscriber.phone}` : ''}
                        </p>
                        <p className="text-[13px] text-emerald-800 dark:text-emerald-300/90 mt-0.5">
                          Suscripción vigente hasta: <strong>{new Date(subscriberData.subscriber.endDate).toLocaleDateString('es-CO')}</strong> · Tarifa: <strong>{formatCurrency(subscriberData.subscriber.monthlyRate, rates.currencySymbol)}</strong>
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {subscriberData?.isSubscriber && subscriberData.subscriber && subscriberData.subscriber.status === 'expiring_soon' && (
                  <div className="mt-2 px-3.5 py-3 bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 rounded-xl text-sm text-amber-950 dark:text-amber-100 flex items-start justify-between gap-3 animate-in fade-in">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-500/25 text-amber-800 dark:text-amber-300 text-xs border border-amber-200 dark:border-amber-500/30">
                            ⚠️ MENSUALIDAD PRÓXIMA A VENCER
                          </span>
                        </div>
                        <p className="mt-1 font-bold text-slate-900 dark:text-white">
                          {subscriberData.subscriber.fullName} {subscriberData.subscriber.phone ? `· Tel: ${subscriberData.subscriber.phone}` : ''}
                        </p>
                        <p className="text-[13px] text-amber-800 dark:text-amber-300/90 mt-0.5">
                          Vence el: <strong>{new Date(subscriberData.subscriber.endDate).toLocaleDateString('es-CO')}</strong>. ¡Recuerde ofrecer la renovación mensual!
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {subscriberData?.isSubscriber && subscriberData.subscriber && subscriberData.subscriber.status === 'expired' && (
                  <div className="mt-2 px-3.5 py-3 bg-rose-50 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/30 rounded-xl text-sm text-rose-950 dark:text-rose-100 flex items-start justify-between gap-3 animate-in fade-in">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-500/25 text-rose-800 dark:text-rose-300 text-xs border border-rose-200 dark:border-rose-500/30">
                            ⛔ ABONADO MENSUAL VENCIDO
                          </span>
                        </div>
                        <p className="mt-1 font-bold text-slate-900 dark:text-white">
                          {subscriberData.subscriber.fullName} · Venció el: <strong>{new Date(subscriberData.subscriber.endDate).toLocaleDateString('es-CO')}</strong>
                        </p>
                        <p className="text-[13px] text-rose-800 dark:text-rose-300/90 mt-0.5">
                          La suscripción ha expirado. Renovar en el módulo de Abonados o cobrar tarifa ordinaria.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Alerta de Advertencia en tiempo real si la placa ya existe en tickets activos */}
                {duplicateActiveTicket && (
                  <div className="mt-2 px-3.5 py-3 bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 rounded-xl text-sm text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
                    <div>
                      <span className="font-bold text-amber-900 dark:text-amber-300 block">
                        Vehículo ya registrado en patio
                      </span>
                      <p className="mt-0.5 text-[13px] text-amber-900 dark:text-amber-200/90 leading-relaxed">
                        El vehículo con placa <strong className="font-mono text-amber-950 dark:text-white underline">{formatPlate(entryPlate)}</strong> ya se encuentra actualmente en el parqueadero en el puesto <strong className="font-mono text-amber-950 dark:text-white">{duplicateActiveTicket.spotCode}</strong> con ticket activo <strong className="font-mono text-amber-950 dark:text-white">#{duplicateActiveTicket.ticketNumber}</strong> (Ingresó a las {new Date(duplicateActiveTicket.entryTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}).
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Spot assignment */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Puesto Asignado
                  </label>
                  <select
                    value={entrySpotCode}
                    onChange={(e) => setEntrySpotCode(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base font-semibold text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {availableSpotsForType.length === 0 ? (
                      <option value="">¡Sin puestos libres!</option>
                    ) : (
                      availableSpotsForType.map((s) => (
                        <option key={s.id} value={s.code}>
                          Puesto {s.code}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Tarifa Vigente
                  </label>
                  <div className="min-h-[48px] bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span className="text-slate-700 dark:text-slate-200 font-normal">Hora:</span>
                    <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-bold">
                      {formatCurrency(getVehicleRate(entryVehicleType, rates, vehicleCategories).hourRate, rates.currencySymbol)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Optional Notes */}
              <div>
                <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Observaciones (Opcional)
                </label>
                <input
                  type="text"
                  value={entryNotes}
                  onChange={(e) => setEntryNotes(e.target.value)}
                  placeholder="Ej: Casco negro en manillar, rayón en puerta..."
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              {/* Advertencia */}
              {entryWarning && (
                <div className="px-3.5 py-3 bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 rounded-xl text-sm text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
                  <div>
                    <span className="font-bold text-amber-800 dark:text-amber-300 block">Atención:</span>
                    <span>{entryWarning}</span>
                  </div>
                </div>
              )}

              {entryError && !entryWarning && (
                <div className="px-3.5 py-3 bg-rose-50 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/30 rounded-xl text-sm text-rose-800 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-700 dark:text-rose-400" />
                  <span>{entryError}</span>
                </div>
              )}

              {/* Submit button */}
              <div className="pt-2">
                {currentUser && !currentUser.permissions.canRegisterEntry ? (
                  <div className="px-3.5 py-3 bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 rounded-xl text-sm text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
                    <span>Tu usuario no tiene permiso para registrar entradas.</span>
                  </div>
                ) : (
                  <button
                    type="submit"
                    id="btn-register-entry"
                    disabled={isSubmittingEntry}
                    className={`w-full min-h-[56px] px-4 rounded-2xl font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer hover:-translate-y-0.5 disabled:opacity-50 ${
                      isSubmittingEntry
                        ? 'bg-slate-300 text-slate-600 dark:bg-slate-700 dark:text-slate-300 cursor-wait opacity-60'
                        : isForeignPlate
                        ? 'bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-[0_14px_28px_-14px_rgba(2,132,199,.9)]'
                        : duplicateActiveTicket
                        ? 'bg-gradient-to-b from-amber-600 to-amber-700 text-white shadow-[0_14px_28px_-14px_rgba(180,83,9,.9)]'
                        : 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] dark:from-blue-500 dark:to-blue-600'
                    }`}
                    title={
                      duplicateActiveTicket
                        ? 'El vehículo ya se encuentra registrado con un ticket activo'
                        : isForeignPlate && isCountrySelectionMissing
                        ? 'Debe seleccionar un país de la lista antes de permitir el ingreso'
                        : isForeignPlate && isCustomCountryNameMissing
                        ? 'Debe especificar el país de procedencia antes de permitir el ingreso'
                        : 'Ingresar vehículo y generar ticket'
                    }
                  >
                    <Printer className={`w-4 h-4 ${isForeignPlate ? 'text-white' : 'text-white'}`} />
                    <span>{isSubmittingEntry ? 'Registrando ingreso...' : 'Ingresar y Generar Ticket (Enter)'}</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>

        {/* ========================================================= */}
        {/* CARD 2: LIQUIDACIÓN, MEDIOS DE PAGO Y FACTURACIÓN         */}
        {/* ========================================================= */}
        <div className="lg:col-span-7 wz-surface rounded-[22px] border border-slate-900/[0.06] bg-gradient-to-b from-white to-slate-50/60 shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:from-slate-900 dark:to-slate-900/80 dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] overflow-hidden flex flex-col text-[var(--text-primary)]">
          {/* Card Header */}
          <div className="px-5 pt-5 pb-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white dark:from-slate-700 dark:to-slate-800 flex items-center justify-center">
                <ArrowUpRight className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">Cobro y Salida POS</h3>
                <p className="text-[13px] text-slate-600 dark:text-slate-400">Cálculo de tiempo transcurrido y facturación</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {selectedTicket && (
                <button
                  type="button"
                  onClick={handleCancelExitProcess}
                  className="min-h-[44px] rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200 dark:hover:bg-rose-500/20 flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Cancelar proceso de salida actual y limpiar selección"
                >
                  <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  <span>Cancelar Salida</span>
                </button>
              )}

              {onOpenTicketScanner && (
                <button
                  type="button"
                  onClick={onOpenTicketScanner}
                  className="min-h-[44px] rounded-xl bg-amber-500 px-4 text-sm font-semibold text-slate-950 hover:bg-amber-400 flex items-center gap-1.5 transition cursor-pointer"
                  title="Escanear Código QR de Ticket con Cámara (F4)"
                >
                  <QrCode className="w-3.5 h-3.5 text-slate-950" />
                  <span>Escanear QR</span>
                  <span className="text-xs font-mono bg-slate-950/15 px-1.5 rounded-md text-slate-950 font-bold">F4</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* Search Input for Exit - Laser Gun Scanner Dock */}
            <div className="relative">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[13px] font-medium text-slate-600 dark:text-slate-400 flex items-center gap-2">
                  <Barcode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Lector de Barras o Búsqueda por Placa:</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                    isGunScanning
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 motion-safe:animate-pulse dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`} title="Lector de código de barras físico listo en cualquier momento (pistoleo directo)">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 motion-safe:animate-ping" />
                    <span>{isGunScanning ? 'DETECTANDO HAZ...' : 'ESCÁNER ACTIVO'}</span>
                  </span>
                </div>
              </div>

              {barcodeScanFeedback && (
                <div className="mb-2 px-3.5 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-2 text-emerald-800 dark:text-emerald-300 text-sm font-semibold animate-in fade-in slide-in-from-top-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{barcodeScanFeedback}</span>
                </div>
              )}

              <div className="relative pk-scanner-dock pos-scanner-ready">
                <input
                  ref={searchInputRef}
                  id="searchQuery"
                  type="text"
                  value={searchQuery}
                  autoFocus
                  onChange={(e) => setSearchQuery(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchQuery.trim()) {
                      e.preventDefault();
                      setIsReadingBarcodeInstant(true);
                      setTimeout(() => setIsReadingBarcodeInstant(false), 350);
                      processScannedBarcode(searchQuery);
                    }
                  }}
                  placeholder="Pistolear código de barras o digitar placa..."
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white pl-10 pr-36 text-base font-bold font-mono uppercase text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 transition dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title="Limpiar texto escrito"
                      aria-label="Limpiar campo de búsqueda"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {isReadingBarcodeInstant ? (
                    <span className="text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30 px-2 py-0.5 rounded-lg flex items-center gap-1 motion-safe:animate-pulse pointer-events-none">
                      <Barcode className="w-3.5 h-3.5 motion-safe:animate-spin" />
                      <span>LEYENDO...</span>
                    </span>
                  ) : (
                    <span className="text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30 px-2 py-0.5 rounded-lg flex items-center gap-1 pointer-events-none">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
                      <span>AUTO-FOCO (F3)</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Autocomplete dropdown if typing search query and no ticket selected */}
              {searchResults.length > 0 && (!selectedTicket || selectedTicket.plate !== searchQuery) && (
                <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-[0_18px_36px_-18px_rgba(15,23,42,.45)] max-h-52 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                  {searchResults.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => selectVehicleForExit(t)}
                      className="w-full min-h-[44px] px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between text-sm transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="pk-mini-plate">{t.plate}</span>
                        <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">({getVehicleName(t.vehicleType)})</span>
                        <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded-md font-mono text-xs font-semibold border border-slate-200 dark:border-slate-700">
                          {t.spotCode}
                        </span>
                      </div>
                      <span className="text-[13px] tabular-nums text-slate-600 dark:text-slate-300">
                        Entrada: {new Date(t.entryTime).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* If a vehicle is selected, show complete exit workflow */}
            {selectedTicket && liveCalculation ? (
              <form onSubmit={handleExitSubmit} noValidate className="space-y-4 pt-1">
                {/* Vehicle Banner Summary with Mini Plate */}
                <div className="px-4 py-3.5 bg-slate-50 text-slate-900 rounded-2xl border border-slate-200 dark:bg-slate-900 dark:text-white dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-white dark:bg-white/10 rounded-xl text-amber-600 dark:text-amber-400 border border-slate-200 dark:border-white/10">
                      {getVehicleIcon(selectedTicket.vehicleType, 'w-6 h-6')}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="pk-mini-plate text-base px-2 py-0.5">
                          {selectedTicket.plate}
                        </span>
                        <span className="text-xs bg-amber-400 text-slate-950 px-2 py-0.5 rounded-md font-bold font-mono">
                          #{selectedTicket.ticketNumber}
                        </span>
                      </div>
                      <div className="text-sm text-slate-600 dark:text-slate-300 flex items-center gap-2 mt-1">
                        <span>Puesto: <strong className="text-slate-900 dark:text-white font-mono">{selectedTicket.spotCode}</strong></span>
                        <span>•</span>
                        <span>Ingreso: <strong className="text-slate-900 dark:text-white tabular-nums">{new Date(selectedTicket.entryTime).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}</strong></span>
                      </div>
                      {selectedTicket.notes && (
                        <div className="text-[13px] text-amber-900 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 rounded-lg px-2 py-0.5 mt-1 font-medium">
                          <strong>Observaciones:</strong> {selectedTicket.notes}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-400">Tiempo Transcurrido</div>
                      <div className="text-base font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                        {liveCalculation.formattedDuration}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleCancelExitProcess}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-200/70 hover:bg-rose-100 text-slate-700 hover:text-rose-700 dark:bg-white/10 dark:hover:bg-rose-600/80 dark:text-white dark:hover:text-white transition-colors cursor-pointer"
                      title="Cancelar y resetear"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Banner de Abonado Activo en Liquidación de Salida */}
                {exitSubscriber && exitSubscriber.status === 'active' && (
                  <div className="px-3.5 py-3 bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30 rounded-xl text-sm text-emerald-900 dark:text-emerald-100 flex items-start justify-between gap-3 animate-in fade-in">
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs border border-emerald-200 dark:border-emerald-500/30">
                          🚗 VEHÍCULO ABONADO ACTIVO
                        </span>
                        <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                          Titular: {exitSubscriber.fullName} · Vigencia: {new Date(exitSubscriber.endDate).toLocaleDateString('es-CO')}
                        </p>
                        <p className="text-[13px] text-emerald-800 dark:text-emerald-300/90 mt-0.5">
                          Este vehículo cuenta con mensualidad vigente. Puede exonerar el cobro ordinario.
                        </p>
                      </div>
                    </div>
                    {finalTotalAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDiscountInput(liveCalculation.totalAmount.toString());
                          playSound('success', soundEnabled);
                        }}
                        className="min-h-[44px] px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-sm shrink-0 cursor-pointer transition"
                      >
                        Exonerar Cobro
                      </button>
                    )}
                  </div>
                )}

                {/* ======================================================= */}
                {/* SALIDA SIN TICKET / TARJETA DE PROPIEDAD                */}
                {/* ======================================================= */}
                <div className="px-3.5 py-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl space-y-2.5 text-sm">
                  <label className={`flex items-center justify-between select-none ${currentUser?.permissions?.canProcessLostTicket === false ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                    <span className="font-semibold text-amber-950 dark:text-amber-200 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                      <span>Salida sin ticket físico</span>
                      {currentUser?.permissions?.canProcessLostTicket === false && (
                        <span className="text-xs text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1">
                          <Lock className="w-3 h-3" /> (Restringido)
                        </span>
                      )}
                    </span>
                    <input
                      type="checkbox"
                      checked={isNoTicketPresented}
                      disabled={currentUser?.permissions?.canProcessLostTicket === false}
                      onChange={(e) => {
                        if (currentUser?.permissions?.canProcessLostTicket === false) return;
                        setIsNoTicketPresented(e.target.checked);
                      }}
                      className="w-5 h-5 text-amber-600 rounded-md border-amber-300 focus:ring-amber-500 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </label>

                  {isNoTicketPresented && (
                    <div className="pt-2 border-t border-amber-200/80 dark:border-amber-500/20 space-y-3 animate-in fade-in">
                      <div className="px-3 py-2.5 bg-amber-100/70 dark:bg-amber-500/10 rounded-xl border border-amber-200 dark:border-amber-500/30 text-[13px] text-amber-950 dark:text-amber-200 leading-relaxed">
                        <strong className="block font-bold text-amber-900 dark:text-amber-300 mb-0.5">⚠️ Validación de titularidad:</strong>
                        Se requiere validar tarjeta de propiedad e identificación del conductor antes de autorizar la salida.
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[13px] font-medium text-amber-950 dark:text-amber-300 mb-1">
                            N° Tarjeta de Propiedad *
                          </label>
                          <input
                            type="text"
                            placeholder="Ej: 100293847"
                            value={propertyCardNumber}
                            onChange={(e) => setPropertyCardNumber(e.target.value.toUpperCase())}
                            className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono font-semibold"
                            required
                          />
                        </div>

                        <div>
                          <label className="block text-[13px] font-medium text-amber-950 dark:text-amber-300 mb-1">
                            Nombre del Titular / Conductor *
                          </label>
                          <input
                            type="text"
                            placeholder="Ej: Carlos Ramírez"
                            value={ownerFullName}
                            onChange={(e) => setOwnerFullName(e.target.value)}
                            className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                            required
                          />
                        </div>

                        <div>
                          <label className="block text-[13px] font-medium text-amber-950 dark:text-amber-300 mb-1">
                            Cédula / Documento Conductor *
                          </label>
                          <input
                            type="text"
                            placeholder="Ej: 10293848"
                            value={ownerDocNumber}
                            onChange={(e) => setOwnerDocNumber(e.target.value)}
                            className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono font-semibold"
                            required
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between bg-white dark:bg-slate-900/80 px-3 py-2.5 rounded-xl border border-amber-200 dark:border-slate-800">
                        <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">
                          Cobrar recargo por pérdida ({formatCurrency(lostTicketFeeAmount, rates.currencySymbol)})
                        </span>
                        <input
                          type="checkbox"
                          checked={applyLostTicketFee}
                          onChange={(e) => setApplyLostTicketFee(e.target.checked)}
                          className="w-5 h-5 text-amber-600 rounded-md border-slate-300 cursor-pointer"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Rates & Discount summary */}
                <div className="px-4 py-3.5 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-2 text-sm">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Subtotal por tiempo ({liveCalculation.billableMinutes} min facturables):</span>
                    <span className="tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {formatCurrency(liveCalculation.totalAmount, rates.currencySymbol)}
                    </span>
                  </div>

                  {isNoTicketPresented && applyLostTicketFee && (
                    <div className="flex justify-between text-amber-800 dark:text-amber-300 font-semibold">
                      <span>Recargo Ticket Extraviado / Sin Ticket:</span>
                      <span className="tabular-nums font-semibold">
                        +{formatCurrency(lostTicketFeeAmount, rates.currencySymbol)}
                      </span>
                    </div>
                  )}

                  {/* Convenio Comercial / Alianza (Pausado por defecto si no está habilitado) */}
                  {Boolean(businessInfo?.enableCommercialAgreements) && (
                  <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <Handshake className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>Convenio Comercial / Alianza:</span>
                      </span>
                      {selectedAgreementId && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAgreementId('');
                            setAgreementSealInput('');
                            setDiscountInput('0');
                            playSound('beep', soundEnabled);
                          }}
                          className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-0.5 min-h-[32px] px-1 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>Quitar Convenio</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAgreementId('');
                          setAgreementSealInput('');
                          setDiscountInput('0');
                        }}
                        className={`min-h-[52px] rounded-2xl px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 text-left flex items-center justify-between cursor-pointer ${
                          !selectedAgreementId
                            ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100'
                            : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <span>Sin Convenio</span>
                        {!selectedAgreementId && <Check className="w-3 h-3 text-slate-600 dark:text-slate-300" />}
                      </button>

                      {commercialAgreements?.filter(a => a.isActive).map(ag => {
                        const isApplicable = !ag.applicableVehicleTypes || 
                          ag.applicableVehicleTypes.includes('all') || 
                          ag.applicableVehicleTypes.includes(selectedTicket.vehicleType);
                        const isSelected = selectedAgreementId === ag.id;

                        let badgeText = '';
                        if (ag.discountType === 'free_minutes') badgeText = `${ag.discountValue}m gratis`;
                        else if (ag.discountType === 'percentage_discount') badgeText = `${ag.discountValue}%`;
                        else if (ag.discountType === 'fixed_discount') badgeText = `-$${ag.discountValue?.toLocaleString('es-CO')}`;
                        else if (ag.discountType === 'flat_rate') badgeText = `$${ag.discountValue?.toLocaleString('es-CO')} fija`;

                        return (
                          <button
                            key={ag.id}
                            type="button"
                            disabled={!isApplicable}
                            onClick={() => {
                              setSelectedAgreementId(ag.id);
                              const discResult = calculateAgreementDiscount(
                                liveCalculation,
                                ag,
                                selectedTicket.entryTime,
                                new Date().toISOString(),
                                selectedTicket.vehicleType,
                                rates
                              );
                              setDiscountInput(discResult.discountAmount.toString());
                              playSound('success', soundEnabled);
                            }}
                            className={`min-h-[52px] rounded-2xl px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 text-left flex items-center justify-between cursor-pointer ${
                              !isApplicable
                                ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
                                : isSelected
                                ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100'
                                : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                            }`}
                            title={!isApplicable ? `No aplica para ${getVehicleName(selectedTicket.vehicleType)}` : ag.notes || ag.name}
                          >
                            <span className="truncate mr-1">{ag.name.split('/')[0].trim()}</span>
                            <span className={`text-xs tabular-nums px-1.5 rounded-md shrink-0 ${
                              isSelected 
                                ? 'bg-blue-200/70 text-blue-900 dark:bg-blue-500/30 dark:text-blue-100' 
                                : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                            }`}>
                              {badgeText}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Seal / Voucher / Stamp input field if required */}
                    {(() => {
                      const currentAg = commercialAgreements?.find(a => a.id === selectedAgreementId);
                      if (!currentAg || !currentAg.requiresSealOrVoucher) return null;
                      return (
                        <div className="mt-2 px-3.5 py-3 bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 rounded-xl space-y-1.5 animate-in fade-in">
                          <div className="flex items-center justify-between">
                            <label className="text-[13px] font-semibold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                              <Stamp className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              <span>{currentAg.sealPromptLabel || 'N° Sello / Factura Aliada'} *</span>
                            </label>
                            <span className="text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-200/80 dark:bg-amber-900/60 px-2 py-0.5 rounded-lg">
                              Requerido
                            </span>
                          </div>
                          <input
                            type="text"
                            value={agreementSealInput}
                            onChange={(e) => {
                              setAgreementSealInput(e.target.value);
                              if (exitError) setExitError(null);
                            }}
                            placeholder={`Ej: ${currentAg.code}-004921 o Factura de compra`}
                            className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono font-semibold"
                            autoFocus
                          />
                        </div>
                      );
                    })()}
                  </div>
                  )}

                  {/* Discount / Exoneration */}
                  <div className="flex items-center justify-between pt-2.5 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] text-slate-600 dark:text-slate-300 font-medium">Descuento:</span>
                      {currentUser?.permissions.canWaiveFee && (
                        <button
                          type="button"
                          onClick={() => setDiscountInput((liveCalculation.totalAmount + (isNoTicketPresented && applyLostTicketFee ? lostTicketFeeAmount : 0)).toString())}
                          className="min-h-[44px] px-3 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:bg-amber-500/20 transition-colors cursor-pointer"
                        >
                          Cortesía $0
                        </button>
                      )}
                    </div>
                    {currentUser?.permissions?.canApplyDiscounts === false ? (
                      <div className="flex items-center gap-1.5 text-[13px] tabular-nums text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 select-none" title="Descuentos manuales restringidos para su perfil">
                        <Lock className="w-3 h-3 text-slate-400" />
                        <span>$0 (Bloqueado)</span>
                      </div>
                    ) : (
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={discountInput}
                        onChange={(e) => setDiscountInput(e.target.value)}
                        placeholder="0"
                        className="w-28 min-h-[44px] text-right rounded-xl border border-slate-300 bg-white px-3 text-base font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                      />
                    )}
                  </div>

                  {/* PANTALLA DIGITAL VFD / CONSOLA DE COBRO EN VIVO */}
                  <div className="rounded-2xl bg-slate-900 text-white p-4 my-2 border border-slate-800 shadow-[0_10px_24px_-16px_rgba(15,23,42,.6)] dark:bg-slate-950">
                    <div className="flex items-center justify-between flex-wrap gap-2 text-[13px] font-medium text-slate-300 border-b border-slate-700/70 pb-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 motion-safe:animate-pulse" />
                        <span className="text-slate-100 font-semibold">TOTAL LIQUIDADO POS</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span>TIEMPO: <strong className="text-amber-300 font-semibold tabular-nums">{liveCalculation.formattedDuration}</strong></span>
                        <span>•</span>
                        <span>PLACA: <strong className="text-white font-mono font-semibold">{selectedTicket.plate}</strong></span>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-medium text-slate-300">
                        TOTAL NETO A COBRAR:
                      </span>
                      <span className="font-display text-4xl sm:text-5xl font-bold tabular-nums text-emerald-300 pk-currency-huge">
                        {formatCurrency(finalTotalAmount, rates.currencySymbol)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* ======================================================= */}
                {/* GROUPED PAYMENT BUTTONS (Hardware POS Keypad)           */}
                {/* ======================================================= */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-[13px] font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5 text-slate-700 dark:text-slate-200" />
                      <span>Seleccione Medio de Pago:</span>
                    </label>
                  </div>

                  {/* 7 Clean Main Category Buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                    {/* 1. Efectivo */}
                    <button
                      type="button"
                      aria-selected={exitPaymentMethod === 'cash'}
                      onClick={() => {
                        setExitPaymentMethod('cash');
                        playSound('beep', soundEnabled);
                      }}
                      className={`min-h-[64px] rounded-2xl px-2 text-sm font-semibold flex flex-col items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 cursor-pointer ${
                        exitPaymentMethod === 'cash'
                          ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100'
                          : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <Banknote className={`w-5 h-5 ${exitPaymentMethod === 'cash' ? 'text-blue-700 dark:text-blue-200' : 'text-emerald-500'}`} />
                      <span>Efectivo</span>
                    </button>

                    {/* 2. Tarjeta */}
                    <button
                      type="button"
                      disabled={currentUser?.permissions?.canChangePaymentMethod === false}
                      aria-selected={exitPaymentMethod === 'card'}
                      onClick={() => {
                        if (currentUser?.permissions?.canChangePaymentMethod === false) return;
                        setExitPaymentMethod('card');
                        playSound('beep', soundEnabled);
                      }}
                      className={`min-h-[64px] rounded-2xl px-2 text-sm font-semibold flex flex-col items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                        currentUser?.permissions?.canChangePaymentMethod === false
                          ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-900/50 text-slate-400 border border-slate-200 dark:border-slate-800'
                          : exitPaymentMethod === 'card'
                          ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100 cursor-pointer'
                          : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer'
                      }`}
                      title={currentUser?.permissions?.canChangePaymentMethod === false ? 'Método restringido por permisos de perfil' : 'Pago con Tarjeta Débito/Crédito'}
                    >
                      <CreditCard className={`w-5 h-5 ${exitPaymentMethod === 'card' ? 'text-blue-700 dark:text-blue-200' : 'text-sky-500'}`} />
                      <span>Tarjeta</span>
                    </button>

                    {/* 3. Billeteras */}
                    <button
                      type="button"
                      disabled={currentUser?.permissions?.canChangePaymentMethod === false}
                      aria-selected={exitPaymentMethod === 'wallet'}
                      onClick={() => {
                        if (currentUser?.permissions?.canChangePaymentMethod === false) return;
                        setExitPaymentMethod('wallet');
                        playSound('beep', soundEnabled);
                      }}
                      className={`min-h-[64px] rounded-2xl px-2 text-sm font-semibold flex flex-col items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                        currentUser?.permissions?.canChangePaymentMethod === false
                          ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-900/50 text-slate-400 border border-slate-200 dark:border-slate-800'
                          : exitPaymentMethod === 'wallet'
                          ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100 cursor-pointer'
                          : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer'
                      }`}
                      title={currentUser?.permissions?.canChangePaymentMethod === false ? 'Método restringido por permisos de perfil' : 'Billeteras Digitales (Nequi, Daviplata, etc.)'}
                    >
                      <Smartphone className={`w-5 h-5 ${exitPaymentMethod === 'wallet' ? 'text-blue-700 dark:text-blue-200' : 'text-purple-500'}`} />
                      <span>Billeteras</span>
                    </button>

                    {/* 4. Códigos QR */}
                    <button
                      type="button"
                      disabled={currentUser?.permissions?.canChangePaymentMethod === false}
                      aria-selected={exitPaymentMethod === 'qr'}
                      onClick={() => {
                        if (currentUser?.permissions?.canChangePaymentMethod === false) return;
                        setExitPaymentMethod('qr');
                        playSound('beep', soundEnabled);
                      }}
                      className={`min-h-[64px] rounded-2xl px-2 text-sm font-semibold flex flex-col items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                        currentUser?.permissions?.canChangePaymentMethod === false
                          ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-900/50 text-slate-400 border border-slate-200 dark:border-slate-800'
                          : exitPaymentMethod === 'qr'
                          ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100 cursor-pointer'
                          : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer'
                      }`}
                      title={currentUser?.permissions?.canChangePaymentMethod === false ? 'Método restringido por permisos de perfil' : 'QR Bancario / Redeban'}
                    >
                      <QrCode className={`w-5 h-5 ${exitPaymentMethod === 'qr' ? 'text-blue-700 dark:text-blue-200' : 'text-amber-500'}`} />
                      <span>QR Bancario</span>
                    </button>

                    {/* 5. Llave Bre-B */}
                    <button
                      type="button"
                      disabled={currentUser?.permissions?.canChangePaymentMethod === false}
                      aria-selected={exitPaymentMethod === 'bre_b'}
                      onClick={() => {
                        if (currentUser?.permissions?.canChangePaymentMethod === false) return;
                        setExitPaymentMethod('bre_b');
                        playSound('beep', soundEnabled);
                      }}
                      className={`min-h-[64px] rounded-2xl px-2 text-sm font-semibold flex flex-col items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                        currentUser?.permissions?.canChangePaymentMethod === false
                          ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-900/50 text-slate-400 border border-slate-200 dark:border-slate-800'
                          : exitPaymentMethod === 'bre_b'
                          ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100 cursor-pointer'
                          : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer'
                      }`}
                      title={currentUser?.permissions?.canChangePaymentMethod === false ? 'Método restringido por permisos de perfil' : 'Llave Interbancaria Bre-B'}
                    >
                      <Zap className={`w-5 h-5 ${exitPaymentMethod === 'bre_b' ? 'text-blue-700 dark:text-blue-200' : 'text-teal-500'}`} />
                      <span>Llave Bre-B</span>
                    </button>

                    {/* 6. Transferencia Bancaria */}
                    <button
                      type="button"
                      disabled={currentUser?.permissions?.canChangePaymentMethod === false}
                      aria-selected={exitPaymentMethod === 'transfer'}
                      onClick={() => {
                        if (currentUser?.permissions?.canChangePaymentMethod === false) return;
                        setExitPaymentMethod('transfer');
                        playSound('beep', soundEnabled);
                      }}
                      className={`min-h-[64px] rounded-2xl px-2 text-sm font-semibold flex flex-col items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                        currentUser?.permissions?.canChangePaymentMethod === false
                          ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-900/50 text-slate-400 border border-slate-200 dark:border-slate-800'
                          : exitPaymentMethod === 'transfer'
                          ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100 cursor-pointer'
                          : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer'
                      }`}
                      title={currentUser?.permissions?.canChangePaymentMethod === false ? 'Método restringido por permisos de perfil' : 'Transferencia Bancaria'}
                    >
                      <Building2 className={`w-5 h-5 ${exitPaymentMethod === 'transfer' ? 'text-blue-700 dark:text-blue-200' : 'text-cyan-500'}`} />
                      <span>Transferencia</span>
                    </button>

                    {/* 7. Pago Mixto */}
                    <button
                      type="button"
                      disabled={currentUser?.permissions?.canChangePaymentMethod === false}
                      aria-selected={exitPaymentMethod === 'mixed'}
                      onClick={() => {
                        if (currentUser?.permissions?.canChangePaymentMethod === false) return;
                        setExitPaymentMethod('mixed');
                        playSound('beep', soundEnabled);
                      }}
                      className={`min-h-[64px] rounded-2xl px-2 text-sm font-semibold flex flex-col items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                        currentUser?.permissions?.canChangePaymentMethod === false
                          ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-900/50 text-slate-400 border border-slate-200 dark:border-slate-800'
                          : exitPaymentMethod === 'mixed'
                          ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100 cursor-pointer'
                          : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer'
                      }`}
                      title={currentUser?.permissions?.canChangePaymentMethod === false ? 'Método restringido por permisos de perfil' : 'Dividir pago entre varios métodos'}
                    >
                      <Layers className={`w-5 h-5 ${exitPaymentMethod === 'mixed' ? 'text-blue-700 dark:text-blue-200' : 'text-amber-500'}`} />
                      <span>Pago Mixto</span>
                    </button>
                  </div>

                  {/* Sub-panel 1: Efectivo */}
                  {exitPaymentMethod === 'cash' && finalTotalAmount > 0 && (
                    <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl space-y-3.5 animate-in fade-in">
                      <div className="flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap">
                        <div>
                          <label htmlFor="cashReceivedInput" className="text-[13px] font-semibold text-emerald-900 dark:text-emerald-300 block">
                            Efectivo Entregado por el Cliente:
                          </label>
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            Digite el valor o seleccione una denominación rápida
                          </span>
                        </div>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 font-mono font-bold text-base pointer-events-none">
                            {rates.currencySymbol || '$'}
                          </span>
                          <input
                            id="cashReceivedInput"
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            value={cashReceivedInput}
                            onChange={(e) => {
                              setCashReceivedInput(e.target.value);
                              if (exitError) setExitError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (!isPaymentBlocked && !isSubmittingExit) {
                                  handleExitSubmit(e);
                                }
                              }
                            }}
                            className={`w-48 min-h-[48px] pl-7 pr-3.5 text-right bg-white dark:bg-slate-800 border text-slate-900 dark:text-slate-100 rounded-xl text-lg font-bold font-mono tabular-nums focus:outline-none focus:ring-4 transition-all ${
                              isCashUnder
                                ? 'border-rose-500 ring-rose-500/20'
                                : isCashExact || isCashOver
                                ? 'border-emerald-600 ring-emerald-500/20'
                                : 'border-slate-300 dark:border-slate-600 focus:border-emerald-600 focus:ring-emerald-500/25'
                            }`}
                          />
                        </div>
                      </div>

                      {/* Billetes y Denominaciones Rápidas POS */}
                      <div className="flex items-center justify-between gap-1.5 flex-wrap pt-0.5">
                        <span className="text-[13px] font-medium text-slate-600 dark:text-slate-400">
                          Billetes / Monto Rápido:
                        </span>
                        <div className="flex gap-1.5 flex-wrap justify-end">
                          <button
                            type="button"
                            onClick={() => setCashReceivedInput(finalTotalAmount.toString())}
                            className={`pk-bill-chip pk-bill-exact min-h-[44px] cursor-pointer transition-all ${
                              isCashExact ? 'ring-2 ring-black dark:ring-white scale-105 shadow-md' : ''
                            }`}
                          >
                            Exacto ({formatCurrency(finalTotalAmount, rates.currencySymbol)})
                          </button>

                          {/* Billetes colombianos sugeridos con su color oficial */}
                          {(() => {
                            const suggestions = new Set<number>();
                            if (finalTotalAmount % 1000 !== 0) {
                              suggestions.add(Math.ceil(finalTotalAmount / 1000) * 1000);
                            }
                            [2000, 5000, 10000, 20000, 50000, 100000].forEach(val => {
                              if (val > finalTotalAmount) suggestions.add(val);
                            });
                            return Array.from(suggestions).sort((a, b) => a - b).slice(0, 4).map((val) => {
                              const billClass = 
                                val === 2000 ? 'pk-bill-2k' :
                                val === 5000 ? 'pk-bill-5k' :
                                val === 10000 ? 'pk-bill-10k' :
                                val === 20000 ? 'pk-bill-20k' :
                                val === 50000 ? 'pk-bill-50k' :
                                val === 100000 ? 'pk-bill-100k' : 'pk-bill-exact';

                              return (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => setCashReceivedInput(val.toString())}
                                  className={`pk-bill-chip ${billClass} min-h-[44px] cursor-pointer transition-all ${
                                    cashReceivedVal === val ? 'ring-2 ring-black dark:ring-white scale-105 shadow-md' : ''
                                  }`}
                                >
                                  ${val.toLocaleString('es-CO')}
                                </button>
                              );
                            });
                          })()}

                          {hasCashTyped && (
                            <button
                              type="button"
                              onClick={() => setCashReceivedInput('')}
                              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Limpiar valor digitado"
                            >
                              ✕ Limpiar
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Estado visual en tiempo real del monto */}
                      {isCashUnder && (
                        <div className="rounded-xl border px-3.5 py-3 text-sm space-y-2 bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200 animate-in fade-in">
                          <div className="flex items-center justify-between gap-2 text-rose-900 dark:text-rose-200 font-semibold">
                            <span className="flex items-center gap-1.5">
                              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                              <span>Monto Menor al Total: Faltan {formatCurrency(cashShortage, rates.currencySymbol)}</span>
                            </span>
                            <span className="font-mono tabular-nums text-rose-900 dark:text-rose-200 font-bold">
                              -{formatCurrency(cashShortage, rates.currencySymbol)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-rose-200 dark:border-rose-500/30 text-xs">
                            <span className="text-rose-700 dark:text-rose-400">
                              No es posible proceder hasta completar el pago.
                            </span>
                            <button
                              type="button"
                              onClick={handleSwitchToSplitWithCurrentCash}
                              className="min-h-[44px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer flex items-center gap-1"
                            >
                              <span>¿Dividir resto en Pago Mixto?</span>
                              <span>→</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {isCashExact && (
                        <div className="rounded-xl border px-3.5 py-3 text-sm flex items-center justify-between gap-2 bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200 animate-in fade-in">
                          <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Monto Correcto: Pago exacto al 100%.</span>
                          </span>
                          <span className="bg-emerald-600 text-white text-xs px-2.5 py-0.5 rounded-lg font-bold">
                            Listo para proceder
                          </span>
                        </div>
                      )}

                      {isCashOver && (
                        <div className="rounded-xl border px-3.5 py-3 text-sm flex items-center justify-between gap-2 bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200 animate-in fade-in">
                          <span className="flex items-center gap-1.5">
                            <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Monto Mayor: Pago recibido con éxito.</span>
                          </span>
                          <span className="bg-emerald-600 text-white text-xs px-2.5 py-0.5 rounded-lg font-bold">
                            Genera vueltos
                          </span>
                        </div>
                      )}

                      {/* Caja Destacada de Cambio / Vueltas */}
                      <div className={`flex justify-between items-center gap-3 p-4 rounded-2xl border text-xs transition-colors ${
                        isCashOver
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40'
                          : 'bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-500/30'
                      }`}>
                        <div>
                          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 block">
                            Cambio / Vueltas a Entregar:
                          </span>
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            {isCashOver
                              ? 'Entregue este excedente al cliente antes de registrar la salida'
                              : isCashExact
                              ? 'Total cubierto exacto (no requiere cambio)'
                              : isCashUnder
                              ? `Faltan ${formatCurrency(cashShortage, rates.currencySymbol)} para cubrir el valor`
                              : 'Esperando monto entregado por el cliente...'}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className={`font-display text-3xl font-bold tabular-nums ${
                            isCashOver
                              ? 'text-emerald-700 dark:text-emerald-300 text-4xl'
                              : isCashExact
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : isCashUnder
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-400 dark:text-slate-600'
                          }`}>
                            {formatCurrency(changeGiven, rates.currencySymbol)}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Sub-panel 2: Tarjeta / Datáfono */}
                  {exitPaymentMethod === 'card' && (
                    <div className="p-4 bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30 rounded-2xl space-y-3.5 animate-in fade-in">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        <div>
                          <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                            Datáfono / Terminal
                          </label>
                          <select
                            value={selectedTerminalId}
                            onChange={(e) => setSelectedTerminalId(e.target.value)}
                            className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-semibold"
                          >
                            {activeTerminals.map((t) => (
                              <option key={t.id} value={t.id}>{t.name} {t.serialNumber ? `(${t.serialNumber})` : ''}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                            Tipo de Tarjeta
                          </label>
                          <div className="flex min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-600 overflow-hidden text-sm">
                            <button
                              type="button"
                              onClick={() => setCardType('debit')}
                              className={`flex-1 min-h-[48px] text-center font-semibold cursor-pointer ${
                                cardType === 'debit' ? 'bg-sky-700 text-white dark:bg-sky-600' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              Débito
                            </button>
                            <button
                              type="button"
                              onClick={() => setCardType('credit')}
                              className={`flex-1 min-h-[48px] text-center font-semibold cursor-pointer ${
                                cardType === 'credit' ? 'bg-sky-700 text-white dark:bg-sky-600' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              Crédito
                            </button>
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                          N° Aprobación / Voucher / Recibo del Datáfono
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: 004928"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono font-semibold"
                        />
                      </div>
                    </div>
                  )}

                  {/* Sub-panel 3: Billeteras (Shows list of available wallets upon click) */}
                  {exitPaymentMethod === 'wallet' && (
                    <div className="p-4 bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 rounded-2xl space-y-3.5 animate-in fade-in">
                      <div>
                        <label className="block text-[13px] font-medium text-purple-900 dark:text-purple-300 mb-1.5">
                          Seleccione la Billetera Digital del Cliente:
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {activeWallets.map((w) => {
                            const isSelected = (selectedWalletId || activeWallets[0]?.id) === w.id;
                            return (
                              <button
                                key={w.id}
                                type="button"
                                onClick={() => setSelectedWalletId(w.id)}
                                className={`min-h-[52px] rounded-2xl px-3 py-2 border text-left flex items-center gap-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                                  isSelected
                                    ? 'border-2 border-purple-700 bg-gradient-to-b from-purple-50 to-purple-100 text-purple-900 shadow-[0_8px_16px_-10px_rgba(126,34,206,.6)] dark:border-purple-400 dark:from-purple-500/20 dark:to-purple-500/10 dark:text-purple-100'
                                    : 'wz-tile bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:-translate-y-px'
                                }`}
                              >
                                <Smartphone className={`w-4 h-4 ${isSelected ? 'text-amber-800 dark:text-amber-300' : 'text-purple-600 dark:text-purple-400'}`} />
                                <div className="truncate">
                                  <div className="font-bold text-xs">{w.name}</div>
                                  <div className="text-xs opacity-80 font-mono truncate">{w.phoneNumber}</div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Display account details & QR Button */}
                      {currentWallet && (
                        <div className="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-purple-200 dark:border-purple-500/30 flex items-center justify-between gap-3 text-sm">
                          <div>
                            <span className="text-xs font-medium text-purple-800 dark:text-purple-300">
                              Número Registrado ({currentWallet.name}):
                            </span>
                            <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{currentWallet.phoneNumber}</div>
                            <div className="text-[13px] text-slate-600 dark:text-slate-300">Titular: {currentWallet.holderName}</div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleOpenQrModal('wallet', currentWallet.name, currentWallet.phoneNumber, currentWallet.holderName, currentWallet.name)}
                            className="min-h-[44px] px-4 bg-purple-700 hover:bg-purple-600 text-white rounded-xl text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5 text-amber-800 dark:text-amber-300" />
                            <span>Ver QR</span>
                          </button>
                        </div>
                      )}

                      <div>
                        <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                          N° Comprobante / Referencia de Transferencia
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: M103948 o Ref. Transacción"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono font-semibold"
                        />
                      </div>
                    </div>
                  )}

                  {/* Sub-panel 4: Códigos QR (Shows list of available QRs) */}
                  {exitPaymentMethod === 'qr' && (
                    <div className="p-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl space-y-3.5 animate-in fade-in">
                      <div>
                        <label className="block text-[13px] font-medium text-amber-900 dark:text-amber-300 mb-1.5">
                          Seleccione el Código QR a Cobrar:
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {activeQrs.map((q) => {
                            const isSelected = (selectedQrId || activeQrs[0]?.id) === q.id;
                            return (
                              <button
                                key={q.id}
                                type="button"
                                onClick={() => setSelectedQrId(q.id)}
                                className={`min-h-[52px] rounded-2xl px-3 py-2 border text-left flex items-center gap-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                                  isSelected
                                    ? 'border-2 border-amber-700 bg-gradient-to-b from-amber-50 to-amber-100 text-amber-900 shadow-[0_8px_16px_-10px_rgba(180,83,9,.6)] dark:border-amber-400 dark:from-amber-500/20 dark:to-amber-500/10 dark:text-amber-100'
                                    : 'wz-tile bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:-translate-y-px'
                                }`}
                              >
                                <QrCode className={`w-4 h-4 ${isSelected ? 'text-slate-900 dark:text-white' : 'text-amber-600 dark:text-amber-400'}`} />
                                <div className="truncate">
                                  <div className="font-bold text-xs">{q.name}</div>
                                  <div className="text-xs opacity-80 truncate">{q.accountNumber}</div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {currentQr && (
                        <div className="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-500/30 flex items-center justify-between gap-3 text-sm">
                          <div>
                            <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                              Cuenta Asociada ({currentQr.name}):
                            </span>
                            <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{currentQr.accountNumber}</div>
                            <div className="text-[13px] text-slate-600 dark:text-slate-300">Titular: {currentQr.holderName}</div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleOpenQrModal('qr', currentQr.name, currentQr.accountNumber, currentQr.holderName, currentQr.name)}
                            className="min-h-[44px] px-4 bg-amber-700 hover:bg-amber-600 text-white rounded-xl text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5 text-white" />
                            <span>Ver Código QR</span>
                          </button>
                        </div>
                      )}

                      <div>
                        <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                          N° Comprobante / Referencia
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: Aprobación QR #829103"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono font-semibold"
                        />
                      </div>
                    </div>
                  )}

                  {/* Sub-panel 5: Llaves Bre-B (Shows list of available Bre-B keys) */}
                  {exitPaymentMethod === 'bre_b' && (
                    <div className="p-4 bg-teal-50 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/30 rounded-2xl space-y-3.5 animate-in fade-in">
                      <div>
                        <label className="block text-[13px] font-medium text-teal-900 dark:text-teal-300 mb-1.5">
                          Seleccione la Llave Bre-B Disponible:
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                           {activeBreBKeys.map((b) => {
                            const isSelected = (selectedBreBId || activeBreBKeys[0]?.id) === b.id;
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => setSelectedBreBId(b.id)}
                                className={`min-h-[52px] rounded-2xl px-3 py-2 border text-left flex items-center justify-between gap-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                                  isSelected
                                    ? 'border-2 border-teal-700 bg-gradient-to-b from-teal-50 to-teal-100 text-teal-900 shadow-[0_8px_16px_-10px_rgba(15,118,110,.6)] dark:border-teal-400 dark:from-teal-500/20 dark:to-teal-500/10 dark:text-teal-100'
                                    : 'wz-tile bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:-translate-y-px'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <Zap className={`w-4 h-4 ${isSelected ? 'text-amber-800 dark:text-amber-300' : 'text-teal-600'}`} />
                                  <div>
                                    <div className="font-bold text-xs">{b.keyType}: {b.keyValue}</div>
                                    <div className="text-xs opacity-80">{b.registeredEntity}</div>
                                  </div>
                                </div>
                                <span className={`text-xs font-mono px-1.5 py-0.5 rounded-md ${
                                  isSelected ? 'bg-teal-200/60 text-teal-900 dark:bg-white/20 dark:text-teal-100' : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                                }`}>
                                  Bre-B
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {currentBreB && (
                        <div className="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-teal-200 dark:border-teal-500/30 flex items-center justify-between gap-3 text-sm">
                          <div>
                            <span className="text-xs font-medium text-teal-800 dark:text-teal-300">
                              Llave Activa ({currentBreB.registeredEntity}):
                            </span>
                            <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{currentBreB.keyValue}</div>
                            <div className="text-[13px] text-slate-600 dark:text-slate-300">Tipo: {currentBreB.keyType}</div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleOpenQrModal('bre_b', `Bre-B ${currentBreB.registeredEntity}`, currentBreB.keyValue, currentBreB.registeredEntity, 'Red Bre-B')}
                            className="min-h-[44px] px-4 bg-teal-700 hover:bg-teal-600 text-white rounded-xl text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Zap className="w-3.5 h-3.5 text-amber-800 dark:text-amber-300" />
                            <span>Ver QR Bre-B</span>
                          </button>
                        </div>
                      )}

                      <div>
                        <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                          N° Comprobante / Voucher Bre-B
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: BRB-84920"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono font-semibold"
                        />
                      </div>
                    </div>
                  )}

                  {/* Sub-panel 6: Transferencia Bancaria Directa & PSE */}
                  {exitPaymentMethod === 'transfer' && (
                    <div className="p-4 bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl border border-indigo-200 dark:border-indigo-500/30 space-y-4 animate-in fade-in">
                      {/* Bank selection header */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-[13px] font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-indigo-700 dark:text-indigo-400" />
                            <span>1. Seleccione la Entidad Bancaria:</span>
                          </label>
                          <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                            {activeBankAccounts.length} cuenta{activeBankAccounts.length > 1 ? 's' : ''} disponible{activeBankAccounts.length > 1 ? 's' : ''}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {activeBankAccounts.map((b) => {
                            const isSelected = (selectedBankAccountId || activeBankAccounts[0]?.id) === b.id;
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => setSelectedBankAccountId(b.id)}
                                className={`min-h-[52px] rounded-2xl px-3 py-2 border text-left flex items-center justify-between gap-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                                  isSelected
                                    ? 'border-2 border-indigo-700 bg-gradient-to-b from-indigo-50 to-indigo-100 text-indigo-900 shadow-[0_8px_16px_-10px_rgba(67,56,202,.6)] dark:border-indigo-400 dark:from-indigo-500/20 dark:to-indigo-500/10 dark:text-indigo-100'
                                    : 'wz-tile bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:-translate-y-px'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <Building2 className={`w-4 h-4 ${isSelected ? 'text-indigo-700 dark:text-indigo-200' : 'text-indigo-700 dark:text-indigo-400'}`} />
                                  <div>
                                    <div className="font-bold text-xs">{b.bankName}</div>
                                    <div className="text-xs opacity-80 font-mono">
                                      {b.accountType === 'savings' ? 'Ahorros' : 'Cte'}: {b.accountNumber}
                                    </div>
                                  </div>
                                </div>
                                <span className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded-md ${
                                  isSelected ? 'bg-indigo-200/60 text-indigo-900 dark:bg-white/20 dark:text-indigo-100' : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                                }`}>
                                  {b.accountType === 'savings' ? 'AHO' : 'CTE'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Channel Switch: PSE vs Direct Bank Transfer */}
                      {currentBankAccount && (
                        <div>
                          <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                            2. Método de Transferencia:
                          </label>
                          <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() => {
                                setTransferChannel('pse');
                                setIsPseTransferSelected(true);
                              }}
                              className={`min-h-[48px] px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                                transferChannel === 'pse'
                                  ? 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-sm'
                                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-900'
                              }`}
                            >
                              <img src="/pse_logo.png" alt="PSE" className="w-4 h-4 rounded-full object-contain bg-white p-0.5" />
                              <span>⚡ Pago Digital PSE</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTransferChannel('direct');
                                setIsPseTransferSelected(false);
                              }}
                              className={`min-h-[48px] px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                                transferChannel === 'direct'
                                  ? 'bg-gradient-to-b from-indigo-600 to-indigo-700 text-white shadow-sm'
                                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-900'
                              }`}
                            >
                              <Building2 className="w-3.5 h-3.5 text-indigo-800 dark:text-indigo-300" />
                              <span>🏛️ Datos de Cuenta Directa</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Display Mode 1: PSE Channel (QR + Visible Link) */}
                      {currentBankAccount && transferChannel === 'pse' && (
                        <div className="bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-2xl p-4 space-y-3.5">
                          {/* Top row */}
                          <div className="flex items-center justify-between gap-2 border-b border-blue-200 dark:border-blue-500/30 pb-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-white p-1 flex items-center justify-center shadow-md">
                                <img src="/pse_logo.png" alt="PSE" className="w-full h-full object-contain" />
                              </div>
                              <div>
                                <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                  <span>Canal Oficial de Pago PSE</span>
                                  <span className="text-xs bg-blue-600 text-white font-mono font-bold px-2 py-0.5 rounded-full">EN LÍNEA</span>
                                </h5>
                                <p className="text-xs text-blue-800 dark:text-blue-200">
                                  {currentBankAccount.bankName} • Débito seguro desde cualquier banco
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleOpenQrModal(
                                'transfer',
                                `PSE ${currentBankAccount.bankName}`,
                                currentBankAccount.accountNumber,
                                currentBankAccount.holderName,
                                currentBankAccount.bankName,
                                currentBankAccount.pseUrl || paymentGatewayConfig?.generalPseUrl,
                                currentBankAccount.pseQrUrl || paymentGatewayConfig?.generalPseQrUrl,
                                'pse'
                              )}
                              className="min-h-[44px] px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                              title="Proyectar QR en pantalla grande para el cliente"
                            >
                              <Maximize2 className="w-3 h-3" />
                              <span>Proyectar</span>
                            </button>
                          </div>

                          {/* Body: Responsive QR and Payment Link */}
                          <div className="flex flex-col sm:flex-row items-center gap-4 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/30 p-3.5 rounded-xl">
                            {/* QR Column */}
                            <div className="shrink-0 flex flex-col items-center gap-1.5">
                              <div className="p-2 bg-white rounded-xl shadow-md border-2 border-blue-400">
                                <DynamicQrCode
                                  value={currentBankAccount.pseUrl || paymentGatewayConfig?.generalPseUrl || 'https://registro.pse.com.co'}
                                  customImageUrl={currentBankAccount.pseQrUrl || paymentGatewayConfig?.generalPseQrUrl}
                                  size={130}
                                  centerLogo="/pse_logo.png"
                                  alt="QR PSE Colombia"
                                />
                              </div>
                              <span className="text-xs font-medium text-blue-800 dark:text-blue-300 text-center">
                                Escanee con cámara o app
                              </span>
                            </div>

                            {/* Link & Instructions Column */}
                            <div className="flex-1 w-full space-y-2.5 text-left">
                              <div>
                                <label className="block text-[13px] font-medium text-blue-800 dark:text-blue-300 mb-1.5 flex items-center gap-1">
                                  <Globe className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                                  <span>Enlace de Pago PSE Oficial:</span>
                                </label>
                                <div className="bg-slate-50 dark:bg-slate-800 border border-blue-200 dark:border-blue-500/40 rounded-xl p-2.5 font-mono text-xs text-blue-900 dark:text-blue-100 break-all select-all flex items-center justify-between gap-2">
                                  <span className="truncate">
                                    {currentBankAccount.pseUrl || paymentGatewayConfig?.generalPseUrl || 'https://registro.pse.com.co'}
                                  </span>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleCopyText(
                                    currentBankAccount.pseUrl || paymentGatewayConfig?.generalPseUrl || 'https://registro.pse.com.co',
                                    'pse'
                                  )}
                                  className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                                    copiedPseLink
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                                  }`}
                                >
                                  {copiedPseLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                  <span>{copiedPseLink ? '¡Enlace Copiado!' : 'Copiar Enlace'}</span>
                                </button>

                                <a
                                  href={currentBankAccount.pseUrl || paymentGatewayConfig?.generalPseUrl || 'https://registro.pse.com.co'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[44px] px-4 bg-blue-50 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-slate-700 border border-blue-300 dark:border-blue-400/40 text-blue-800 dark:text-blue-200 rounded-xl text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  <ExternalLink className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                                  <span>Abrir Portal PSE</span>
                                </a>
                              </div>

                              <div className="text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900/60 p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                                <p className="text-slate-600 dark:text-slate-300 font-semibold">Instrucciones para el cliente:</p>
                                <p>1. Escanea el QR o abre el enlace en su móvil.</p>
                                <p>2. Selecciona su banco, autoriza el débito y obtiene el comprobante.</p>
                                <p>3. Entregue o dicte el número CUS / Ref. para registrar el cobro.</p>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Display Mode 2: Direct Bank Transfer (Account Info + QR) */}
                      {currentBankAccount && transferChannel === 'direct' && (
                        <div className="bg-indigo-50/60 dark:bg-slate-950 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl p-4 space-y-3.5">
                          {/* Top row */}
                          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                            <div className="flex items-center gap-2">
                              <Building2 className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
                              <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                                {currentBankAccount.bankName} ({currentBankAccount.accountType === 'savings' ? 'Cuenta de Ahorros' : 'Cuenta Corriente'})
                              </h5>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleOpenQrModal(
                                'transfer',
                                `Transferencia ${currentBankAccount.bankName}`,
                                currentBankAccount.accountNumber,
                                currentBankAccount.holderName,
                                currentBankAccount.bankName,
                                currentBankAccount.pseUrl || paymentGatewayConfig?.generalPseUrl,
                                currentBankAccount.pseQrUrl || paymentGatewayConfig?.generalPseQrUrl,
                                'standard'
                              )}
                              className="min-h-[44px] px-3.5 bg-indigo-50 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-slate-700 text-indigo-800 dark:text-indigo-300 rounded-xl text-sm font-semibold flex items-center gap-1.5 border border-indigo-200 dark:border-indigo-500/30 transition-colors cursor-pointer"
                              title="Proyectar QR en pantalla grande"
                            >
                              <Maximize2 className="w-3 h-3" />
                              <span>Proyectar</span>
                            </button>
                          </div>

                          {/* Body: Responsive QR and Account Info */}
                          <div className="flex flex-col sm:flex-row items-center gap-4 bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl">
                            {/* QR Column */}
                            <div className="shrink-0 flex flex-col items-center gap-1.5">
                              <div className="p-2 bg-white rounded-xl shadow-md border-2 border-indigo-400">
                                <DynamicQrCode
                                  value={currentBankAccount.accountNumber}
                                  customImageUrl={currentBankAccount.qrImageUrl}
                                  size={130}
                                  alt="QR Bancario"
                                />
                              </div>
                              <span className="text-xs font-medium text-slate-700 dark:text-slate-200 text-center">
                                QR para transferencia
                              </span>
                            </div>

                            {/* Account details column */}
                            <div className="flex-1 w-full space-y-2 text-left">
                              <div>
                                <span className="text-[13px] font-medium text-indigo-800 dark:text-indigo-300 block mb-1">
                                  Número de Cuenta ({currentBankAccount.accountType === 'savings' ? 'Ahorros' : 'Corriente'}):
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                                    {currentBankAccount.accountNumber}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(currentBankAccount.accountNumber, 'account')}
                                    className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                                      copiedBankAcc ? 'bg-emerald-600 text-white' : 'bg-indigo-50 dark:bg-slate-800 text-indigo-800 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-slate-700 border border-indigo-200 dark:border-indigo-800'
                                    }`}
                                  >
                                    {copiedBankAcc ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                    <span>{copiedBankAcc ? '¡Copiado!' : 'Copiar'}</span>
                                  </button>
                                </div>
                              </div>

                              <div className="text-sm text-slate-600 dark:text-slate-300 space-y-1 border-t border-slate-200 dark:border-slate-800 pt-2.5">
                                <div>
                                  Titular: <span className="font-semibold text-slate-900 dark:text-white">{currentBankAccount.holderName}</span>
                                </div>
                                {currentBankAccount.holderId && (
                                  <div className="text-[13px] text-slate-700 dark:text-slate-200 font-mono">
                                    NIT / C.C.: {currentBankAccount.holderId}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Approval / Transaction Reference Input */}
                      <div>
                        <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400 mb-1.5 flex items-center justify-between">
                          <span>
                            {transferChannel === 'pse'
                              ? '3. N° Transacción / CUS de Aprobación PSE:'
                              : '3. N° Comprobante / Aprobación de Transferencia:'}
                          </span>
                          <span className="text-xs text-slate-600 dark:text-slate-300 font-normal">
                            (código entregado por el cliente)
                          </span>
                        </label>
                        <input
                          type="text"
                          placeholder={
                            transferChannel === 'pse'
                              ? "Ej: CUS-84920194 ó Ref. Transacción PSE"
                              : "Ej: TRX-928103 ó Cód. Aprobación Bancaria"
                          }
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono font-semibold placeholder:text-slate-400 dark:placeholder:text-slate-500"
                        />
                      </div>
                    </div>
                  )}

                  {/* Sub-panel 7: Pago Mixto (Adapted to new groupings) */}
                  {exitPaymentMethod === 'mixed' && (
                    <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-2xl space-y-3.5 animate-in fade-in">
                      <div className="flex items-center justify-between gap-2 flex-wrap text-sm text-slate-700 dark:text-slate-300">
                        <span>
                          Distribuya el total de <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatCurrency(finalTotalAmount, rates.currencySymbol)}</strong>:
                        </span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const half = Math.round(finalTotalAmount / 2);
                              setSplitCashAmount(half.toString());
                              setSplitSecondAmount((finalTotalAmount - half).toString());
                            }}
                            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            50% / 50%
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSplitCashAmount(finalTotalAmount.toString());
                              setSplitSecondAmount('0');
                            }}
                            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            100% Efectivo
                          </button>
                        </div>
                      </div>

                      {/* Part 1: Cash */}
                      <div className="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between text-sm gap-3">
                        <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                          <Banknote className="w-4 h-4 text-emerald-600" />
                          <span>Parte 1: Efectivo</span>
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500 dark:text-slate-400 font-mono text-sm">{rates.currencySymbol || '$'}</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            value={splitCashAmount}
                            onChange={(e) => setSplitCashAmount(e.target.value)}
                            className="w-36 text-right min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-semibold font-mono tabular-nums"
                          />
                        </div>
                      </div>

                      {/* Part 2: Electronic Channel Selector */}
                      <div className="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3 text-sm">
                        <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">Parte 2: Medio Digital</span>
                          <div className="flex gap-2 flex-wrap sm:flex-nowrap">
                            <select
                              value={splitSecondCategory}
                              onChange={(e) => setSplitSecondCategory(e.target.value as any)}
                              className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 font-semibold"
                            >
                              <option value="wallet">Billetera Digital</option>
                              <option value="qr">Código QR</option>
                              <option value="bre_b">Llave Bre-B</option>
                              <option value="card">Datáfono / Tarjeta</option>
                              <option value="transfer">Transferencia Bancaria</option>
                            </select>

                            {/* Sub-selector depending on chosen category */}
                            {splitSecondCategory === 'wallet' && (
                              <select
                                value={splitSecondSubId || activeWallets[0]?.id}
                                onChange={(e) => setSplitSecondSubId(e.target.value)}
                                className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 font-semibold"
                              >
                                {activeWallets.map(w => (
                                  <option key={w.id} value={w.id}>{w.name}</option>
                                ))}
                              </select>
                            )}

                            {splitSecondCategory === 'qr' && (
                              <select
                                value={splitSecondSubId || activeQrs[0]?.id}
                                onChange={(e) => setSplitSecondSubId(e.target.value)}
                                className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 font-semibold"
                              >
                                {activeQrs.map(q => (
                                  <option key={q.id} value={q.id}>{q.name}</option>
                                ))}
                              </select>
                            )}

                            {splitSecondCategory === 'bre_b' && (
                              <select
                                value={splitSecondSubId || activeBreBKeys[0]?.id}
                                onChange={(e) => setSplitSecondSubId(e.target.value)}
                                className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 font-semibold"
                              >
                                {activeBreBKeys.map(b => (
                                  <option key={b.id} value={b.id}>{b.registeredEntity} ({b.keyType})</option>
                                ))}
                              </select>
                            )}

                            {splitSecondCategory === 'card' && (
                              <select
                                value={splitSecondSubId || activeTerminals[0]?.id}
                                onChange={(e) => setSplitSecondSubId(e.target.value)}
                                className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 font-semibold"
                              >
                                {activeTerminals.map(t => (
                                  <option key={t.id} value={t.id}>{t.name} {t.serialNumber ? `(${t.serialNumber})` : ''}</option>
                                ))}
                              </select>
                            )}

                            {splitSecondCategory === 'transfer' && (
                              <select
                                value={splitSecondSubId || activeBankAccounts[0]?.id}
                                onChange={(e) => setSplitSecondSubId(e.target.value)}
                                className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 font-semibold"
                              >
                                {activeBankAccounts.map(b => (
                                  <option key={b.id} value={b.id}>{b.bankName} ({b.accountNumber})</option>
                                ))}
                              </select>
                            )}
                          </div>
                        </div>

                        {/* Extra toggle for card type inside split payment */}
                        {splitSecondCategory === 'card' && (
                          <div className="flex items-center justify-between gap-2 p-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl">
                            <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">Tipo de Tarjeta (Mixto):</span>
                            <div className="flex rounded-xl border border-slate-300 dark:border-slate-600 overflow-hidden text-sm">
                              <button
                                type="button"
                                onClick={() => setSplitCardType('debit')}
                                className={`min-h-[44px] px-4 font-semibold cursor-pointer ${
                                  splitCardType === 'debit' ? 'bg-sky-700 text-white dark:bg-sky-600' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                                }`}
                              >
                                Débito
                              </button>
                              <button
                                type="button"
                                onClick={() => setSplitCardType('credit')}
                                className={`min-h-[44px] px-4 font-semibold cursor-pointer ${
                                  splitCardType === 'credit' ? 'bg-sky-700 text-white dark:bg-sky-600' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                                }`}
                              >
                                Crédito
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const cashVal = parseFloat(splitCashAmount) || 0;
                              const remainder = Math.max(0, finalTotalAmount - cashVal);
                              setSplitSecondAmount(remainder.toString());
                            }}
                            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            Calcular Restante
                          </button>
                          <div className="flex items-center gap-2">
                            <span className="text-slate-500 dark:text-slate-400 font-mono text-sm">{rates.currencySymbol || '$'}</span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              placeholder="0"
                              value={splitSecondAmount}
                              onChange={(e) => setSplitSecondAmount(e.target.value)}
                              className="w-36 text-right min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-semibold font-mono tabular-nums"
                            />
                          </div>
                        </div>

                        <input
                          type="text"
                          placeholder="N° Comprobante / Voucher parte 2..."
                          value={splitSecondReference}
                          onChange={(e) => setSplitSecondReference(e.target.value)}
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono"
                        />
                      </div>

                      {/* Distribution check */}
                      {(() => {
                        const cashVal = parseFloat(splitCashAmount) || 0;
                        const secondVal = parseFloat(splitSecondAmount) || 0;
                        const currentTotalSplit = cashVal + secondVal;
                        const currentDiff = finalTotalAmount - currentTotalSplit;

                        if (Math.abs(currentDiff) < 0.01) {
                          return (
                            <div className="rounded-xl border px-3.5 py-3 text-sm flex items-center justify-between gap-2 bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200 animate-in fade-in">
                              <span className="flex items-center gap-1.5">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span>Distribución completa: 100% cubierto ({formatCurrency(currentTotalSplit, rates.currencySymbol)}).</span>
                              </span>
                              <span className="bg-emerald-600 text-white text-xs px-2.5 py-0.5 rounded-lg font-bold">
                                Listo para proceder
                              </span>
                            </div>
                          );
                        }

                        if (currentDiff > 0.01) {
                          return (
                            <div className="rounded-xl border px-3.5 py-3 text-sm space-y-2 bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200 animate-in fade-in">
                              <div className="flex items-center justify-between gap-2 text-amber-900 dark:text-amber-200 font-semibold">
                                <span className="flex items-center gap-1.5">
                                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                                  <span>Falta por distribuir: {formatCurrency(currentDiff, rates.currencySymbol)}</span>
                                </span>
                                <span className="font-mono tabular-nums text-amber-950 dark:text-amber-100 font-bold">
                                  -{formatCurrency(currentDiff, rates.currencySymbol)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-amber-200 dark:border-amber-500/30 text-xs">
                                <span className="text-amber-800 dark:text-amber-300">
                                  Asignado {formatCurrency(currentTotalSplit, rates.currencySymbol)} de {formatCurrency(finalTotalAmount, rates.currencySymbol)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSplitSecondAmount((secondVal + currentDiff).toString())}
                                  className="min-h-[44px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                                >
                                  + Asignar restante al medio digital
                                </button>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <div className="rounded-xl border px-3.5 py-3 text-sm space-y-2 bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200 animate-in fade-in">
                            <div className="flex items-center justify-between gap-2 text-rose-900 dark:text-rose-200 font-semibold">
                              <span className="flex items-center gap-1.5">
                                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                <span>Exceso de distribución: Supera el total por {formatCurrency(Math.abs(currentDiff), rates.currencySymbol)}</span>
                              </span>
                              <span className="font-mono tabular-nums text-rose-950 dark:text-rose-100 font-bold">
                                +{formatCurrency(Math.abs(currentDiff), rates.currencySymbol)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-rose-200 dark:border-rose-500/30 text-xs">
                              <span className="text-rose-800 dark:text-rose-300">
                                Total asignado: {formatCurrency(currentTotalSplit, rates.currencySymbol)} (Máximo: {formatCurrency(finalTotalAmount, rates.currencySymbol)})
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const cashPart = Math.min(cashVal, finalTotalAmount);
                                  setSplitCashAmount(cashPart.toString());
                                  setSplitSecondAmount(Math.max(0, finalTotalAmount - cashPart).toString());
                                }}
                                className="min-h-[44px] font-semibold text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
                              >
                                Ajustar al total exacto
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* ======================================================= */}
                {/* FACTURACIÓN ELECTRÓNICA DIAN (Optional Toggle)          */}
                {/* ======================================================= */}
                {businessInfo.electronicInvoicingEnabled !== false && currentUser?.permissions?.canIssueElectronicInvoice !== false && (
                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800">
                  <label className="flex items-center gap-3 min-h-[44px] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isElectronicInvoiceRequested}
                      onChange={(e) => setIsElectronicInvoiceRequested(e.target.checked)}
                      className="w-5 h-5 text-blue-700 rounded border-slate-300 dark:border-slate-600 focus:ring-4 focus:ring-blue-500/25 cursor-pointer"
                    />
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <FileCheck className="w-4 h-4 text-indigo-600" />
                      <span>Emitir Factura Electrónica (DIAN)</span>
                    </span>
                  </label>

                  {isElectronicInvoiceRequested && (
                    <div className="mt-3 p-4 bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl space-y-3 text-sm animate-in fade-in">
                      <div className="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-indigo-200/70 dark:border-indigo-500/30">
                        <span className="text-[13px] font-medium text-indigo-900 dark:text-indigo-200">Datos del Adquirente</span>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomerDocType('CC');
                            setCustomerDocNumber('222222222222');
                            setCustomerName('Consumidor Final');
                            setCustomerEmail('consumidorfinal@dian.gov.co');
                          }}
                          className="min-h-[44px] px-3.5 bg-white hover:bg-indigo-50 text-indigo-800 rounded-xl font-semibold text-sm transition-colors flex items-center gap-1 border border-indigo-300 active:scale-95 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-indigo-200 dark:border-indigo-500/40"
                          title="Llenar automáticamente con datos estándar DIAN para Consumidor Final"
                        >
                          ⚡ Consumidor Final (222222222222)
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[13px] font-medium text-indigo-900 dark:text-indigo-200 mb-1.5">
                            Tipo Doc.
                          </label>
                          <select
                            value={customerDocType}
                            onChange={(e) => setCustomerDocType(e.target.value as any)}
                            className="w-full min-h-[48px] rounded-xl border border-indigo-300 bg-white px-3 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-indigo-500/40 dark:bg-slate-800 dark:text-slate-100 font-semibold"
                          >
                            <option value="CC">Cédula de Ciudadanía (CC)</option>
                            <option value="NIT">NIT / Empresa</option>
                            <option value="CE">Cédula de Extranjería (CE)</option>
                            <option value="PASSPORT">Pasaporte</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[13px] font-medium text-indigo-900 dark:text-indigo-200 mb-1.5">
                            Número de Cédula / NIT
                          </label>
                          <input
                            type="text"
                            placeholder="Ej: 102938475"
                            value={customerDocNumber}
                            onChange={(e) => setCustomerDocNumber(e.target.value)}
                            className="w-full min-h-[48px] rounded-xl border border-indigo-300 bg-white px-3 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-indigo-500/40 dark:bg-slate-800 dark:text-slate-100 font-mono font-semibold"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[13px] font-medium text-indigo-900 dark:text-indigo-200 mb-1.5">
                            Nombre / Razón Social
                          </label>
                          <input
                            type="text"
                            placeholder="Ej: Juan Pérez o Empresa SAS"
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            className="w-full min-h-[48px] rounded-xl border border-indigo-300 bg-white px-3 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-indigo-500/40 dark:bg-slate-800 dark:text-slate-100 font-medium"
                          />
                        </div>

                        <div>
                          <label className="block text-[13px] font-medium text-indigo-900 dark:text-indigo-200 mb-1.5">
                            Correo Electrónico (Para envío DIAN)
                          </label>
                          <input
                            type="email"
                            placeholder="cliente@email.com"
                            value={customerEmail}
                            onChange={(e) => setCustomerEmail(e.target.value)}
                            className="w-full min-h-[48px] rounded-xl border border-indigo-300 bg-white px-3 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-indigo-500/40 dark:bg-slate-800 dark:text-slate-100 font-medium"
                          />
                        </div>
                      </div>

                      <div className="text-xs text-indigo-800 dark:text-indigo-300 font-medium">
                        * Se generará el Código Único de Factura Electrónica (CUFE) y el consecutivo DIAN de acuerdo a la resolución vigente.
                      </div>
                    </div>
                  )}
                </div>
                )}

                {exitError && (
                  <div className="rounded-xl border px-3.5 py-3 text-sm bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                    <span>{exitError}</span>
                  </div>
                )}

                  {/* Submit Action - Heavy Duty POS Cashier Dispatch Key */}
                  <div className="pt-2">
                    {currentUser && !currentUser.permissions.canRegisterExit ? (
                      <div className="w-full rounded-xl border px-3.5 py-3 text-sm bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span>Tu usuario no tiene permiso para liquidar salidas.</span>
                      </div>
                    ) : (
                      <button
                        type="submit"
                        id="btn-complete-exit"
                        disabled={isPaymentBlocked || isSubmittingExit}
                        className={`w-full min-h-[56px] px-5 rounded-2xl font-bold text-base flex items-center justify-center gap-2.5 transition-all cursor-pointer ${
                          isPaymentBlocked || isSubmittingExit
                            ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed border border-slate-300 dark:border-slate-700 shadow-none'
                            : 'bg-gradient-to-b from-emerald-600 to-emerald-700 text-white shadow-[0_14px_28px_-14px_rgba(5,150,105,.9)] hover:-translate-y-0.5 dark:from-emerald-500 dark:to-emerald-600'
                        }`}
                      >
                        {isSubmittingExit ? (
                          <>
                            <RefreshCw className="w-5 h-5 animate-spin text-white" />
                            <span>Procesando cobro y liberando cupo...</span>
                          </>
                        ) : isPaymentBlocked ? (
                          exitPaymentMethod === 'cash' ? (
                            !hasCashTyped ? (
                              <>
                                <AlertCircle className="w-5 h-5 text-amber-500 shrink-0" />
                                <span>Ingrese el efectivo entregado por el cliente</span>
                              </>
                            ) : (
                              <>
                                <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
                                <span>Efectivo insuficiente (Faltan {formatCurrency(cashShortage, rates.currencySymbol)})</span>
                              </>
                            )
                          ) : exitPaymentMethod === 'mixed' ? (
                            isSplitUnder ? (
                              <>
                                <AlertCircle className="w-5 h-5 text-amber-500 shrink-0" />
                                <span>Falta distribuir {formatCurrency(splitDiff, rates.currencySymbol)} en Pago Mixto</span>
                              </>
                            ) : (
                              <>
                                <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
                                <span>Exceso en Pago Mixto (+{formatCurrency(Math.abs(splitDiff), rates.currencySymbol)})</span>
                              </>
                            )
                          ) : (
                            <>
                              <AlertCircle className="w-5 h-5 shrink-0" />
                              <span>Complete los datos de pago para proceder</span>
                            </>
                          )
                        ) : (
                          <>
                            <Check className="w-5 h-5 text-white stroke-[3]" />
                            <span>COBRAR SALIDA Y FACTURAR ({formatCurrency(finalTotalAmount, rates.currencySymbol)}) [Enter]</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
              </form>
            ) : (
              /* Empty state when no vehicle is chosen */
              <div className="h-64 flex flex-col items-center justify-center text-center p-6 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50 dark:bg-slate-950/60 text-slate-800 dark:text-slate-200">
                <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-slate-800/80 flex items-center justify-center text-slate-700 dark:text-slate-200 mb-3 border border-slate-300 dark:border-slate-700">
                  <Clock className="w-6 h-6 text-slate-600 dark:text-slate-300" />
                </div>
                <h4 className="font-display font-bold text-slate-800 dark:text-slate-200 text-lg">Esperando vehículo para liquidar</h4>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-sm mt-1">
                  Ingrese la placa o seleccione un vehículo de la tabla inferior o el mapa de plazas para calcular el tiempo y facturar.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* BOTTOM: VEHÍCULOS ACTUALMENTE EN EL PARQUEADERO           */}
      {/* ========================================================= */}
      <div className="wz-surface overflow-hidden rounded-[22px] border border-slate-900/[0.06] bg-gradient-to-b from-white to-slate-50/60 shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:from-slate-900 dark:to-slate-900/80 dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)]">
        {/* Table Header Controls */}
        <div className="px-5 pt-5 pb-4 border-b border-slate-200/70 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
              <span>Vehículos en Parqueadero</span>
              <span className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs px-2.5 py-1 rounded-full font-semibold tabular-nums">
                {activeTickets.length} activos
              </span>
            </h3>
          </div>

          {/* Filters & Search */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap text-sm">
              <button
                type="button"
                onClick={() => setTableFilterType('all')}
                className={`min-h-[44px] px-3.5 rounded-xl text-sm font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                  tableFilterType === 'all'
                    ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100'
                    : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                Todos ({activeTickets.length})
              </button>
              {configuredCategories.map((cat) => {
                const count = activeTickets.filter(t => t.vehicleType === cat.id).length;
                const isSelected = tableFilterType === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setTableFilterType(cat.id)}
                    className={`min-h-[44px] px-3.5 rounded-xl flex items-center gap-1.5 text-sm font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${
                      isSelected
                        ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100'
                        : 'wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                    title={`${cat.name}: ${count} en parqueadero`}
                  >
                    {getVehicleIcon(cat.icon || cat.id, 'w-3.5 h-3.5')}
                    <span>{cat.name}</span>
                    {count > 0 && (
                      <span className={`text-xs px-2 py-0.5 rounded-full tabular-nums font-bold ${
                        isSelected
                          ? 'bg-blue-700/15 text-blue-900 dark:bg-blue-400/20 dark:text-blue-100'
                          : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                      }`}>
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filtrar por placa..."
                className="min-h-[48px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 w-48 sm:w-56 font-mono font-bold"
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto max-h-[520px] scrollbar-thin">
          <table className="w-full text-left text-sm text-slate-700 dark:text-slate-300">
            <thead className="pk-table-sticky-header bg-slate-50 dark:bg-slate-800/60 text-[13px] font-medium text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-medium">Ticket</th>
                <th className="py-3 px-4 font-medium">Placa / Matrícula</th>
                <th className="py-3 px-4 font-medium">Puesto</th>
                <th className="py-3 px-4 font-medium">Hora Entrada</th>
                <th className="py-3 px-4 font-medium">Tiempo Transcurrido</th>
                <th className="py-3 px-4 font-medium">Tarifa Estimada</th>
                <th className="py-3 px-4 text-right font-medium">Acción de Cobro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredActiveTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center">
                    {activeTickets.length === 0 ? (
                      <div className="flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 max-w-sm mx-auto space-y-2.5">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 flex items-center justify-center border border-emerald-200 dark:border-emerald-500/30">
                          <Car className="w-6 h-6" />
                        </div>
                        <h4 className="font-display font-bold text-slate-800 dark:text-slate-200 text-base">Patio de Estacionamiento 100% Libre</h4>
                        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                          No hay vehículos estacionados en este momento. Registre un nuevo ingreso con el formulario superior o mediante la cámara ANPR.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 max-w-sm mx-auto space-y-2.5">
                        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-500/30">
                          <Search className="w-6 h-6" />
                        </div>
                        <h4 className="font-display font-bold text-slate-800 dark:text-slate-200 text-base">Sin vehículos coincidentes</h4>
                        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                          No se encontró ningún vehículo activo con el filtro "{tableSearch}". Verifique la placa o limpie la búsqueda.
                        </p>
                        <button
                          type="button"
                          onClick={() => { setTableSearch(''); setTableFilterType('all'); }}
                          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Limpiar búsqueda y mostrar todos ({activeTickets.length})
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                filteredActiveTickets.map((ticket) => {
                  const nowIso = new Date().toISOString();
                  const calc = calculateParkingFee(ticket.entryTime, nowIso, ticket.vehicleType, rates, vehicleCategories);
                  const isSelected = selectedTicket?.id === ticket.id;
                  const elapsedMinutes = Math.floor((new Date(nowIso).getTime() - new Date(ticket.entryTime).getTime()) / 60000);

                  return (
                    <tr
                      key={ticket.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                        isSelected ? 'bg-amber-500/10 dark:bg-amber-500/15 font-medium' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-bold tabular-nums text-slate-700 dark:text-slate-300">
                        #{ticket.ticketNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <span className={ticket.isForeignPlate ? "pk-mini-plate pk-mini-plate-white" : "pk-mini-plate"}>
                            {ticket.plate}
                          </span>
                          <div>
                            <div className="flex items-center gap-1">
                              <span className="text-xs text-slate-600 dark:text-slate-400 capitalize font-semibold">
                                {getVehicleName(ticket.vehicleType)}
                              </span>
                              {ticket.isForeignPlate && (
                                <span className="inline-flex items-center gap-0.5 text-xs font-semibold bg-sky-50 text-sky-800 dark:bg-sky-500/10 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30 px-1.5 py-0.5 rounded-lg font-sans">
                                  🌐 {ticket.originCountry || 'Ext'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 px-2.5 py-1 rounded-lg font-mono font-bold text-sm">
                          {ticket.spotCode}
                        </span>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-300">
                        {new Date(ticket.entryTime).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2 tabular-nums text-slate-800 dark:text-slate-200 font-semibold">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            elapsedMinutes > 180
                              ? 'bg-rose-500 motion-safe:animate-pulse'
                              : elapsedMinutes > 60
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`} />
                          <span>{calc.formattedDuration}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-display font-bold tabular-nums text-emerald-700 dark:text-emerald-400 text-base">
                        {calc.isWithinGracePeriod ? (
                          <span className="inline-flex rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-sm font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">Gracia ($0)</span>
                        ) : (
                          formatCurrency(calc.totalAmount, rates.currencySymbol)
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        {currentUser?.permissions.canReprintTickets !== false && (
                          <button
                            type="button"
                            onClick={() => onPrintTicket(ticket, 'entry')}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Reimprimir Ticket de Ingreso"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        )}
                        {currentUser?.permissions.canRegisterExit !== false ? (
                          <button
                            type="button"
                            onClick={() => selectVehicleForExit(ticket)}
                            className="inline-flex min-h-[44px] items-center rounded-xl bg-gradient-to-b from-emerald-600 to-emerald-700 px-4 text-sm font-bold text-white shadow-[0_10px_20px_-12px_rgba(5,150,105,.9)] transition hover:-translate-y-0.5 active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/30 cursor-pointer dark:from-emerald-500 dark:to-emerald-600"
                          >
                            Liquidar Salida
                          </button>
                        ) : (
                          <span className="text-[13px] text-slate-600 dark:text-slate-300 px-3 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                            Solo consulta
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment QR & Details Modal */}
      <PaymentQrModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        method={qrModalMethod}
        config={paymentGatewayConfig}
        totalAmount={finalTotalAmount}
        currencySymbol={rates.currencySymbol}
        ticketNumber={selectedTicket?.ticketNumber}
        plate={selectedTicket?.plate}
        subMethodName={qrModalSubTitle}
        accountDetails={qrModalAccountDetails}
        pseUrl={qrModalPseUrl || currentBankAccount?.pseUrl || paymentGatewayConfig?.generalPseUrl}
        pseQrUrl={qrModalPseQrUrl || currentBankAccount?.pseQrUrl || paymentGatewayConfig?.generalPseQrUrl}
        initialTab={qrModalInitialTab}
      />
    </div>
  );
};
