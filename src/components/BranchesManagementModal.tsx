import React, { useState, useMemo, useEffect } from 'react';
import { 
  Building2, 
  MapPin, 
  Plus, 
  Search, 
  RefreshCw, 
  Monitor, 
  DollarSign, 
  Car, 
  X, 
  Edit3, 
  Trash2, 
  Check, 
  Activity, 
  Wifi, 
  WifiOff, 
  Globe, 
  Sliders, 
  Radio,
  ExternalLink,
  Server,
  BarChart3,
  ArrowRight,
  Home
} from 'lucide-react';
import { 
  BranchLocation, 
  Warehouse, 
  PosPoint, 
  RemoteExecutionOrder, 
  SystemUser 
} from '../types';
import { formatCurrency } from '../utils/billing';
import { 
  generateFarmadeskId, 
  generateFarmadeskPassword 
} from '../utils/farmadeskCredentials';
import { 
  detectCurrentPublicIp, 
  fetchBranchesTelemetry, 
  pingSingleBranchFromCentral 
} from '../services/centralSyncService';
import { playSound } from '../utils/audio';
import { openWithSso } from '../utils/sso';

interface BranchesManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  branches: BranchLocation[];
  warehouses?: Warehouse[];
  posPoints: PosPoint[];
  remoteOrders?: RemoteExecutionOrder[];
  onSaveBranch: (branch: BranchLocation) => void;
  onDeleteBranch: (branchId: string) => void;
  onSaveWarehouse?: (warehouse: Warehouse) => void;
  onDeleteWarehouse?: (warehouseId: string) => void;
  onSavePosPoint: (posPoint: PosPoint) => void;
  onDeletePosPoint: (posPointId: string) => void;
  onExecuteRemoteOrder?: (order: any) => void;
  onConnectRemoteBranch?: (branch: BranchLocation, connectionMode: 'system' | 'desktop') => void;
  currentUser?: SystemUser;
  embedded?: boolean;
  onOpenSync?: () => void;
  onOpenUpdater?: () => void;
  onOpenCentralHub?: (tab?: 'branches' | 'analytics' | 'global_version') => void;
  onRefreshBranches?: () => Promise<void>;
  pendingCentralUpdatesCount?: number;
  softwareUpdateAvailable?: boolean;
  onOpenWorkMode?: () => void;
}

export const BranchesManagementModal: React.FC<BranchesManagementModalProps> = ({
  isOpen,
  onClose,
  branches = [],
  posPoints = [],
  onSaveBranch,
  onDeleteBranch,
  onSavePosPoint,
  onDeletePosPoint,
  onConnectRemoteBranch,
  currentUser,
  embedded = false,
  onOpenCentralHub,
  onRefreshBranches,
  onOpenWorkMode,
}) => {
  const [activeMainTab, setActiveMainTab] = useState<'branches' | 'consolidated'>('branches');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCityFilter, setSelectedCityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Estado para modal de crear / editar sede
  const [isBranchFormOpen, setIsBranchFormOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Partial<BranchLocation> | null>(null);

  // Estado para modal de crear / editar caja POS
  const [isPosFormOpen, setIsPosFormOpen] = useState(false);
  const [editingPosPoint, setEditingPosPoint] = useState<Partial<PosPoint> | null>(null);

  // Estado para edición rápida de red inline en la tarjeta
  const [editingNetworkBranchId, setEditingNetworkBranchId] = useState<string | null>(null);
  const [networkForm, setNetworkForm] = useState<{
    ipAddress: string;
    port: number;
    farmadeskId: string;
    farmadeskPassword: string;
  }>({
    ipAddress: '',
    port: 3000,
    farmadeskId: '',
    farmadeskPassword: ''
  });

  const [quickDetectingBranchId, setQuickDetectingBranchId] = useState<string | null>(null);
  const [networkSaveSuccessId, setNetworkSaveSuccessId] = useState<string | null>(null);
  const [inlineTestingIp, setInlineTestingIp] = useState(false);
  const [inlinePingMs, setInlinePingMs] = useState<number | null>(null);

  // Estados para autodetección y ping dentro del modal de edición de sede
  const [isDetectingInBranchModal, setIsDetectingInBranchModal] = useState(false);
  const [branchModalPingResult, setBranchModalPingResult] = useState<{
    online: boolean;
    latencyMs: number;
    testedHost: string;
    testedPort: number;
  } | null>(null);
  const [branchModalDetectMessage, setBranchModalDetectMessage] = useState<string | null>(null);

  const safeBranches = useMemo(() => Array.isArray(branches) ? branches.filter(Boolean) : [], [branches]);
  const safePosPoints = useMemo(() => Array.isArray(posPoints) ? posPoints.filter(Boolean) : [], [posPoints]);

  // Ciudades únicas disponibles
  const cities = useMemo(() => {
    const set = new Set<string>();
    safeBranches.forEach(b => {
      if (b && typeof b.city === 'string' && b.city.trim()) {
        set.add(b.city.trim());
      }
    });
    return Array.from(set).sort();
  }, [safeBranches]);

  // Métricas globales
  const totalBranches = safeBranches.length;
  const onlineBranches = safeBranches.filter(b => b.status === 'online').length;
  const totalPosPoints = safePosPoints.length;
  const totalSpots = useMemo(() => safeBranches.reduce((acc, b) => acc + (b.totalSpots || 0), 0), [safeBranches]);
  const totalOccupiedSpots = useMemo(() => safeBranches.reduce((acc, b) => acc + (b.occupiedSpots || 0), 0), [safeBranches]);
  const totalRevenue = useMemo(() => safeBranches.reduce((acc, b) => acc + (b.todayRevenue || 0), 0), [safeBranches]);

  // Sedes filtradas
  const filteredBranches = useMemo(() => {
    return safeBranches.filter(branch => {
      if (!branch || typeof branch !== 'object') return false;
      const q = (searchTerm || '').toLowerCase().trim();
      const name = (branch.name || '').toLowerCase();
      const code = (branch.code || '').toLowerCase();
      const city = (branch.city || '').toLowerCase();
      const address = (branch.address || '').toLowerCase();
      const ip = branch.ipAddress || '';
      const pubIp = branch.publicIp || '';
      const domain = (branch.domain || '').toLowerCase();

      const matchesSearch = !q || 
        name.includes(q) ||
        code.includes(q) ||
        city.includes(q) ||
        address.includes(q) ||
        ip.includes(q) ||
        pubIp.includes(q) ||
        domain.includes(q);

      const matchesCity = selectedCityFilter === 'all' || ((branch.city || '').trim() === selectedCityFilter);
      const matchesStatus = statusFilter === 'all' || branch.status === statusFilter;

      return Boolean(matchesSearch && matchesCity && matchesStatus);
    });
  }, [safeBranches, searchTerm, selectedCityFilter, statusFilter]);

  // Manejo de conexión remota con SSO unificado
  const handleConnect = (branch: BranchLocation, mode: 'system' | 'system_lan' | 'system_wan' | 'desktop') => {
    playSound('beep');

    // El token SSO lo firma el servidor Central para el usuario en sesión (ver utils/sso.ts)
    const withSso = (base: string) => (sso: string) => (sso ? `${base}${base.includes('?') ? '&' : '?'}${sso}` : base);

    if (mode === 'system_lan') {
      const lanHost = branch.localIp || (branch.id === 'branch_1793114761863' ? '192.168.14.227' : '192.168.1.100');
      const lanPort = 3000;
      openWithSso(withSso(`http://${lanHost}:${lanPort}/?branchId=${branch.id}`)).catch(err => console.warn('Popup bloqueado:', err));
    } else if (mode === 'system_wan') {
      const wanHost = branch.domain || branch.ddnsDomain || branch.publicIp || branch.reportedPublicIp || '152.200.144.62';
      const wanPort = branch.port && branch.port !== 3000 ? branch.port : 3001;
      openWithSso(withSso(`http://${wanHost}:${wanPort}/?branchId=${branch.id}`)).catch(err => console.warn('Popup bloqueado:', err));
    } else if (mode === 'system') {
      const port = branch.port || 3000;
      const base = branch.systemUrl 
        ? branch.systemUrl.replace(/\/wolfzonepos/, '')
        : `http://${branch.ipAddress || branch.publicIp || 'localhost'}:${port}/?branchId=${branch.id}`;
      openWithSso(withSso(base)).catch(err => console.warn('Popup bloqueado:', err));
    } else {
      if (onConnectRemoteBranch) {
        onConnectRemoteBranch(branch, 'desktop');
      }
    }
  };

  // Crear o Editar Sede
  const handleOpenNewBranch = () => {
    const nextNum = branches.length + 1;
    const branchCode = `SUC-00${nextNum}`;
    const freshId = generateFarmadeskId();
    const freshPass = generateFarmadeskPassword(branchCode);

    setEditingBranch({
      id: `branch_${Date.now()}`,
      code: branchCode,
      name: '',
      city: 'Bogotá D.C.',
      address: '',
      phone: '',
      managerName: '',
      status: 'online',
      ipAddress: '127.0.0.1',
      publicIp: '',
      port: 3000,
      totalSpots: 50,
      occupiedSpots: 0,
      todayRevenue: 0,
      todayVehicles: 0,
      currentAppVersion: 'v4.0.0',
      lastSyncTimestamp: new Date().toISOString(),
      farmadeskId: freshId,
      farmadeskPassword: freshPass
    });
    setBranchModalPingResult(null);
    setBranchModalDetectMessage(null);
    setIsBranchFormOpen(true);
    playSound('beep');
  };

  const handleEditBranch = (branch: BranchLocation) => {
    // Protección y recuperación automática de identidad de sede
    let safeName = branch.name;
    let safeCode = branch.code;
    let safeCity = branch.city;
    let safeAddress = branch.address;
    let safeManager = branch.managerName;
    let safeSpots = branch.totalSpots;
    let safeLocalIp = branch.localIp;

    if (branch.id === 'branch_1793114761863') {
      if (!safeName || safeName.startsWith('Sucursal branch_')) safeName = 'DESARROLLO Y PRUEBAS';
      if (!safeCode || safeCode.startsWith('BRANCH_')) safeCode = 'OFI-001';
      if (!safeCity || safeCity === 'Principal' || safeCity === 'Ciudad Principal') safeCity = 'CUCUTA';
      if (!safeAddress || safeAddress === 'Dirección Principal') safeAddress = 'Avenida 7A # 0BN38 BARRIO SEVILLA';
      if (!safeManager || safeManager === 'Administrador') safeManager = 'JESUS BOHADA';
      if (!safeSpots || safeSpots === 30) safeSpots = 1000;
      if (!safeLocalIp || safeLocalIp.includes('152.200.')) safeLocalIp = '192.168.14.227';
    }

    const detectedPublic = branch.domain || branch.ddnsDomain || (branch.reportedPublicIp && branch.reportedPublicIp !== '127.0.0.1' ? branch.reportedPublicIp : '') || (branch.publicIp && branch.publicIp !== '127.0.0.1' ? branch.publicIp : '');
    const isCurrentIpLocal = !branch.ipAddress || branch.ipAddress === '127.0.0.1' || branch.ipAddress.startsWith('192.168.') || branch.ipAddress.startsWith('10.') || branch.ipAddress === 'localhost';

    const fallbackLan = safeLocalIp || (isCurrentIpLocal ? branch.ipAddress : (branch.id === 'branch_1793114761863' ? '192.168.14.227' : '192.168.1.100'));
    const effectiveIp = (isCurrentIpLocal && detectedPublic) ? detectedPublic : (branch.ipAddress || detectedPublic || fallbackLan || '127.0.0.1');

    setEditingBranch({
      ...branch,
      name: safeName,
      code: safeCode,
      city: safeCity,
      address: safeAddress,
      managerName: safeManager,
      totalSpots: safeSpots,
      localIp: fallbackLan,
      ipAddress: effectiveIp,
      publicIp: detectedPublic || branch.publicIp || '152.200.144.62',
      reportedPublicIp: detectedPublic || branch.reportedPublicIp || '152.200.144.62',
      port: branch.port || 3000
    });
    setBranchModalPingResult(null);
    setBranchModalDetectMessage(
      (isCurrentIpLocal && detectedPublic) 
        ? `Se pre-seleccionó la IP Pública detectada: ${detectedPublic}` 
        : null
    );
    setIsBranchFormOpen(true);
    playSound('beep');
  };

  const handleDetectAndPingInBranchModal = async () => {
    if (!editingBranch) return;
    setIsDetectingInBranchModal(true);
    setBranchModalDetectMessage(null);
    playSound('beep');
    try {
      // 1. Consultar telemetría de la Central
      const telemetryList = await fetchBranchesTelemetry();
      const reported = telemetryList.find(t => 
        t.id === editingBranch.id || 
        (editingBranch.code && t.code && t.code.toUpperCase() === editingBranch.code.toUpperCase()) ||
        (editingBranch.code && t.id && t.id.toUpperCase() === editingBranch.code.toUpperCase())
      );

      let ipToUse = reported?.reportedPublicIp || reported?.publicIp;
      let domainToUse = reported?.domain || reported?.ddnsDomain;

      // Si es la terminal local y no hay reporte previo, consultar la IP pública actual del entorno
      if ((!ipToUse || ipToUse === '127.0.0.1') && editingBranch.isCurrentBranch) {
        const detected = await detectCurrentPublicIp();
        if (detected && detected !== '127.0.0.1') {
          ipToUse = detected;
        }
      }

      const hostToApply = domainToUse || ipToUse || editingBranch.ipAddress || '127.0.0.1';
      const portToUse = Number(editingBranch.port) || 3000;

      // Aplicar de inmediato al estado del formulario
      setEditingBranch(prev => {
        if (!prev) return prev;
        const validLocal = (reported?.localIp && !reported.localIp.includes('152.200.') && reported.localIp !== ipToUse) 
          ? reported.localIp 
          : (prev.localIp || (prev.id === 'branch_1793114761863' ? '192.168.14.227' : '192.168.1.100'));
        return {
          ...prev,
          ipAddress: hostToApply,
          publicIp: ipToUse || prev.publicIp || hostToApply,
          reportedPublicIp: ipToUse || prev.reportedPublicIp || hostToApply,
          localIp: validLocal,
          domain: domainToUse || prev.domain
        };
      });

      // 2. Realizar Ping de comprobación en vivo
      const pingRes = await pingSingleBranchFromCentral(editingBranch.id, hostToApply, portToUse);
      setBranchModalPingResult({
        online: pingRes.online,
        latencyMs: pingRes.latencyMs,
        testedHost: hostToApply,
        testedPort: portToUse
      });

      if (pingRes.online) {
        playSound('success');
        setBranchModalDetectMessage(`¡Conectado! Host [${hostToApply}:${portToUse}] responde con ${pingRes.latencyMs}ms.`);
      } else {
        playSound('alert');
        setBranchModalDetectMessage(`IP detectada: [${hostToApply}]. Nota: El puerto ${portToUse} no respondió (revisar firewall o NAT).`);
      }
    } catch (err: any) {
      console.warn('[BranchesManagementModal] Error en autodetección y ping:', err);
      setBranchModalDetectMessage('Error al consultar telemetría o ejecutar ping.');
    } finally {
      setIsDetectingInBranchModal(false);
    }
  };

  const handleTestPingInBranchModal = async () => {
    if (!editingBranch?.ipAddress) return;
    setIsDetectingInBranchModal(true);
    playSound('beep');
    try {
      const host = editingBranch.ipAddress.trim();
      const port = Number(editingBranch.port) || 3000;
      const pingRes = await pingSingleBranchFromCentral(editingBranch.id, host, port);
      setBranchModalPingResult({
        online: pingRes.online,
        latencyMs: pingRes.latencyMs,
        testedHost: host,
        testedPort: port
      });
      if (pingRes.online) {
        playSound('success');
        setBranchModalDetectMessage(`✓ Host [${host}:${port}] responde correctamente (${pingRes.latencyMs}ms).`);
      } else {
        playSound('alert');
        setBranchModalDetectMessage(`⚠️ Host [${host}:${port}] no respondió al sondeo.`);
      }
    } catch (err) {
      console.warn('Error en ping:', err);
    } finally {
      setIsDetectingInBranchModal(false);
    }
  };

  const handleSaveBranchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBranch || !editingBranch.name?.trim() || !editingBranch.code?.trim()) return;

    const host = editingBranch.ipAddress?.trim() || '127.0.0.1';
    const port = Number(editingBranch.port) || 3000;
    const isLocalHost = host.startsWith('192.168.') || host.startsWith('10.') || host.startsWith('172.16.') || host === '127.0.0.1' || host === 'localhost';

    const branchToSave: BranchLocation = {
      id: editingBranch.id || `branch_${Date.now()}`,
      code: editingBranch.code.trim().toUpperCase(),
      name: editingBranch.name.trim(),
      city: editingBranch.city?.trim() || 'Bogotá D.C.',
      address: editingBranch.address?.trim() || '',
      phone: editingBranch.phone?.trim() || '',
      managerName: editingBranch.managerName?.trim() || '',
      status: branchModalPingResult ? (branchModalPingResult.online ? 'online' : 'offline') : ((editingBranch.status as any) || 'online'),
      latencyMs: branchModalPingResult?.latencyMs !== undefined ? branchModalPingResult.latencyMs : editingBranch.latencyMs,
      ipAddress: host,
      publicIp: editingBranch.publicIp?.trim() || editingBranch.reportedPublicIp?.trim() || (isLocalHost ? '152.200.144.62' : host),
      reportedPublicIp: editingBranch.reportedPublicIp?.trim() || editingBranch.publicIp?.trim() || (isLocalHost ? '152.200.144.62' : host),
      localIp: editingBranch.localIp?.trim() || (isLocalHost ? host : (editingBranch.id === 'branch_1793114761863' ? '192.168.14.227' : '192.168.1.100')),
      domain: editingBranch.domain?.trim() || undefined,
      ddnsDomain: editingBranch.ddnsDomain?.trim() || editingBranch.domain?.trim() || undefined,
      port: port,
      totalSpots: Number(editingBranch.totalSpots) || 50,
      occupiedSpots: Number(editingBranch.occupiedSpots) || 0,
      todayRevenue: Number(editingBranch.todayRevenue) || 0,
      todayVehicles: Number(editingBranch.todayVehicles) || 0,
      currentAppVersion: editingBranch.currentAppVersion || 'v4.0.0',
      lastSyncTimestamp: new Date().toISOString(),
      farmadeskId: editingBranch.farmadeskId?.trim() || generateFarmadeskId(),
      farmadeskPassword: editingBranch.farmadeskPassword?.trim() || generateFarmadeskPassword(editingBranch.code),
      farmadeskPort: 9050,
      systemUrl: `http://${host}:${port}/wolfzonepos?branchId=${editingBranch.id}`,
      isCurrentBranch: editingBranch.isCurrentBranch ?? false
    };

    onSaveBranch(branchToSave);
    setIsBranchFormOpen(false);
    setEditingBranch(null);
    setBranchModalPingResult(null);
    setBranchModalDetectMessage(null);
    playSound('success');
  };

  // Crear o Editar Punto POS
  const handleOpenNewPosPoint = (branchId: string) => {
    const branchPos = posPoints.filter(p => p.branchId === branchId);
    const code = `POS-0${branchPos.length + 1}`;
    setEditingPosPoint({
      id: `pos_${Date.now()}`,
      branchId,
      code,
      name: `Caja ${branchPos.length + 1}`,
      ipAddress: '192.168.1.101',
      warehouseId: '',
      status: 'online',
      cashierName: 'Cajero de Turno',
      currentAppVersion: 'v4.0.0',
      lastHeartbeat: new Date().toISOString(),
      assignedZone: 'Patio Principal',
      isMasterNode: branchPos.length === 0
    });
    setIsPosFormOpen(true);
    playSound('beep');
  };

  const handleEditPosPoint = (pos: PosPoint) => {
    setEditingPosPoint({ ...pos });
    setIsPosFormOpen(true);
    playSound('beep');
  };

  const handleSavePosPointSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPosPoint || !editingPosPoint.name?.trim() || !editingPosPoint.code?.trim()) return;

    const posToSave: PosPoint = {
      id: editingPosPoint.id || `pos_${Date.now()}`,
      branchId: editingPosPoint.branchId || branches[0]?.id || '',
      code: editingPosPoint.code.trim().toUpperCase(),
      name: editingPosPoint.name.trim(),
      ipAddress: editingPosPoint.ipAddress?.trim() || '192.168.1.101',
      warehouseId: '',
      status: (editingPosPoint.status as any) || 'online',
      cashierName: editingPosPoint.cashierName?.trim() || '',
      currentAppVersion: 'v4.0.0',
      lastHeartbeat: new Date().toISOString(),
      assignedZone: editingPosPoint.assignedZone?.trim() || 'Patio General',
      isMasterNode: editingPosPoint.isMasterNode ?? false
    };

    onSavePosPoint(posToSave);
    setIsPosFormOpen(false);
    setEditingPosPoint(null);
    playSound('success');
  };

  // Ajuste rápido de red inline en la tarjeta
  const handleStartEditingNetwork = (branch: BranchLocation) => {
    setEditingNetworkBranchId(branch.id);
    setNetworkForm({
      ipAddress: branch.ipAddress || branch.publicIp || '127.0.0.1',
      port: branch.port || 3000,
      farmadeskId: branch.farmadeskId || '',
      farmadeskPassword: branch.farmadeskPassword || ''
    });
    setInlinePingMs(null);
    playSound('beep');
  };

  const handleSaveNetworkInline = async (branch: BranchLocation) => {
    const updated: BranchLocation = {
      ...branch,
      ipAddress: networkForm.ipAddress.trim(),
      publicIp: networkForm.ipAddress.trim(),
      port: Number(networkForm.port) || 3000,
      farmadeskId: networkForm.farmadeskId.trim(),
      farmadeskPassword: networkForm.farmadeskPassword.trim(),
      systemUrl: `http://${networkForm.ipAddress.trim()}:${networkForm.port}/wolfzonepos?branchId=${branch.id}`,
      lastSyncTimestamp: new Date().toISOString()
    };

    onSaveBranch(updated);
    setNetworkSaveSuccessId(branch.id);
    playSound('success');
    setTimeout(() => {
      setNetworkSaveSuccessId(null);
      setEditingNetworkBranchId(null);
    }, 1200);
  };

  // Al abrir el módulo, consultar la última telemetría reportada por las sucursales a la Central
  useEffect(() => {
    if (onRefreshBranches) {
      onRefreshBranches();
    }
  }, []);

  const handleQuickAutoDetectIp = async (branch: BranchLocation) => {
    setQuickDetectingBranchId(branch.id);
    playSound('beep');
    try {
      // 1. Consultar si la Central ya tiene registrada la IP Pública reportada por esta sucursal
      const telemetryList = await fetchBranchesTelemetry();
      const reported = telemetryList.find(t => t.id === branch.id || (branch.code && t.code && t.code.toUpperCase() === branch.code.toUpperCase()));
      
      let ipToUse = reported?.reportedPublicIp || reported?.publicIp;
      let domainToUse = reported?.domain || reported?.ddnsDomain;

      // Si no hay reporte previo o es la terminal local, consultar la IP pública del entorno actual
      if ((!ipToUse || ipToUse === '127.0.0.1') && branch.isCurrentBranch) {
        const detected = await detectCurrentPublicIp();
        if (detected && detected !== '127.0.0.1') {
          ipToUse = detected;
        }
      }

      if (ipToUse && ipToUse !== '127.0.0.1') {
        const port = branch.port || 3000;
        const updated: BranchLocation = {
          ...branch,
          ipAddress: domainToUse || ipToUse,
          publicIp: ipToUse,
          reportedPublicIp: ipToUse,
          domain: domainToUse || branch.domain,
          systemUrl: `http://${domainToUse || ipToUse}:${port}/wolfzonepos?branchId=${branch.id}`,
          lastSyncTimestamp: new Date().toISOString()
        };
        onSaveBranch(updated);
        playSound('success');
        setNetworkSaveSuccessId(branch.id);
        setTimeout(() => setNetworkSaveSuccessId(null), 2000);
      } else {
        // Ejecutar sondeo directo de Ping
        const host = branch.domain || branch.ddnsDomain || branch.publicIp || branch.ipAddress || '127.0.0.1';
        const pingRes = await pingSingleBranchFromCentral(branch.id, host, branch.port || 3000);
        if (pingRes.online) {
          onSaveBranch({
            ...branch,
            status: 'online',
            latencyMs: pingRes.latencyMs,
            lastSyncTimestamp: new Date().toISOString()
          });
          playSound('success');
          setNetworkSaveSuccessId(branch.id);
          setTimeout(() => setNetworkSaveSuccessId(null), 2000);
        } else {
          playSound('alert');
        }
      }
    } catch (err) {
      console.warn('Error detectando IP pública o ejecutando ping:', err);
    } finally {
      setQuickDetectingBranchId(null);
    }
  };

  const handleInlineTestPing = async () => {
    if (!networkForm.ipAddress) return;
    setInlineTestingIp(true);
    setInlinePingMs(null);
    playSound('beep');
    try {
      const res = await pingSingleBranchFromCentral(
        editingNetworkBranchId || undefined,
        networkForm.ipAddress,
        networkForm.port || 3000
      );
      if (res.online) {
        setInlinePingMs(res.latencyMs);
        playSound('success');
      } else {
        setInlinePingMs(null);
        playSound('alert');
      }
    } catch (err) {
      console.warn('Error probando conexión:', err);
      setInlinePingMs(null);
    } finally {
      setInlineTestingIp(false);
    }
  };

  const handleManualRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    playSound('beep');
    try {
      if (onRefreshBranches) {
        await onRefreshBranches();
      }
      playSound('success');
    } catch {
      // quiet fallback
    } finally {
      setIsRefreshing(false);
    }
  };

  if (!isOpen && !embedded) return null;

  return (
    <div className={embedded ? "w-full animate-in fade-in duration-150" : "fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"}>
      <div 
        id="branches-management-modal-dialog"
        className={embedded 
          ? "wz-surface rounded-[22px] border border-slate-900/[0.06] bg-white shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:bg-slate-900 dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] w-full overflow-hidden flex flex-col text-slate-900 dark:text-slate-100" 
          : "wz-surface rounded-[22px] border border-slate-900/[0.06] bg-white shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:bg-slate-900 dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] w-full max-w-7xl overflow-hidden flex flex-col max-h-[94vh] text-slate-900 dark:text-slate-100"}
      >
        {/* Encabezado Superior */}
        <div className="px-5 pt-5 pb-4 border-b border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white dark:from-slate-700 dark:to-slate-800">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                  Red de Sedes & Sucursales
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30">
                  Control Central POS
                </span>
              </div>
              <p className="text-[13px] text-slate-600 dark:text-slate-400">
                Gestión de sedes físicas, terminales de caja POS, conectividad IP y capacidad de parqueo en tiempo real.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {onOpenCentralHub && (
              <button
                type="button"
                id="btn-open-central-hub"
                onClick={() => onOpenCentralHub('analytics')}
                className="flex min-h-[44px] items-center gap-2 px-4 rounded-xl text-sm font-bold bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] transition hover:-translate-y-0.5 cursor-pointer dark:from-blue-500 dark:to-blue-600"
                title="Abrir Servidor Central / Hub Matriz para ver Consolidado Contable Nacional"
              >
                <Server className="w-4 h-4 text-sky-200" />
                <span>Servidor Central / Hub Matriz</span>
                <span className="px-2 py-0.5 rounded-full text-xs bg-white/20 text-white font-semibold">
                  Consolidado
                </span>
              </button>
            )}

            <button
              type="button"
              id="btn-quick-new-branch"
              onClick={handleOpenNewBranch}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 px-5 text-sm font-bold text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] transition hover:-translate-y-0.5 cursor-pointer disabled:opacity-50 dark:from-blue-500 dark:to-blue-600"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva Sucursal</span>
            </button>

            {!embedded && (
              <button
                type="button"
                onClick={onClose}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Cerrar módulo"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Selector de Pestañas: Sedes & Red Física vs Consolidado Contable Nacional */}
        <div className="px-5 py-3 bg-white dark:bg-slate-900 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              type="button"
              id="tab-branches-physical"
              onClick={() => setActiveMainTab('branches')}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
                activeMainTab === 'branches'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>Sedes & Red Física</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                activeMainTab === 'branches' ? 'bg-white/25 text-white dark:bg-slate-900/15 dark:text-slate-900' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
              }`}>
                {branches.length}
              </span>
            </button>

            <button
              type="button"
              id="tab-branches-consolidated"
              onClick={() => setActiveMainTab('consolidated')}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
                activeMainTab === 'consolidated'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <BarChart3 className="w-4 h-4 text-sky-400" />
              <span>Consolidado Contable</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                activeMainTab === 'consolidated' ? 'bg-white/25 text-white dark:bg-slate-900/15 dark:text-slate-900' : 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
              }`}>
                Nacional
              </span>
            </button>

            {onRefreshBranches && (
              <button
                type="button"
                id="btn-refresh-branches-telemetry"
                onClick={handleManualRefresh}
                disabled={isRefreshing}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 cursor-pointer dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                title="Sincronizar telemetría y consolidado en vivo con el Servidor Central"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-sky-600 dark:text-sky-400 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Sincronizando...' : 'Refrescar'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap text-xs">
            {onOpenWorkMode && (
              <button
                type="button"
                onClick={onOpenWorkMode}
                className="min-h-[44px] text-sm font-semibold text-amber-900 hover:bg-amber-100 dark:text-amber-200 flex items-center gap-1.5 cursor-pointer bg-amber-50 dark:bg-amber-500/10 px-4 rounded-xl border border-amber-200 dark:border-amber-500/30 transition"
                title="Configurar el rol de este equipo (Servidor Central, Sucursal o Taquilla POS)"
              >
                <Sliders className="w-3.5 h-3.5 text-amber-500" />
                <span>Modo Servidor / Nodo</span>
              </button>
            )}

            {onOpenCentralHub && (
              <button
                type="button"
                onClick={() => onOpenCentralHub('analytics')}
                className="min-h-[44px] text-sm font-semibold text-sky-800 hover:bg-sky-100 dark:text-sky-300 flex items-center gap-1.5 cursor-pointer bg-sky-50 dark:bg-sky-500/10 px-4 rounded-xl border border-sky-200 dark:border-sky-500/30 transition"
              >
                <Server className="w-3.5 h-3.5" />
                <span>Abrir Servidor Central / Hub Matriz</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* KPIs de la Red de Parqueaderos */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 bg-slate-50/60 dark:bg-slate-950/40 border-b border-slate-200/70 dark:border-slate-800 text-xs">
          <div className="wz-surface rounded-2xl border border-slate-900/[0.06] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,.05),0_10px_24px_-16px_rgba(15,23,42,.3)] dark:border-white/[0.07] dark:bg-slate-900 flex items-center justify-between">
            <div>
              <p className="text-slate-600 dark:text-slate-400 font-medium text-[13px]">Sedes Registradas</p>
              <p className="font-display text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">{totalBranches}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <Building2 className="w-5 h-5" />
            </div>
          </div>

          <div className="wz-surface rounded-2xl border border-slate-900/[0.06] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,.05),0_10px_24px_-16px_rgba(15,23,42,.3)] dark:border-white/[0.07] dark:bg-slate-900 flex items-center justify-between">
            <div>
              <p className="text-slate-600 dark:text-slate-400 font-medium text-[13px]">Sedes En Línea</p>
              <p className="font-display text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                {onlineBranches} <span className="text-xs text-slate-400 font-normal">/ {totalBranches}</span>
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Wifi className="w-5 h-5" />
            </div>
          </div>

          <div className="wz-surface rounded-2xl border border-slate-900/[0.06] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,.05),0_10px_24px_-16px_rgba(15,23,42,.3)] dark:border-white/[0.07] dark:bg-slate-900 flex items-center justify-between">
            <div>
              <p className="text-slate-600 dark:text-slate-400 font-medium text-[13px]">Cajas / Terminales POS</p>
              <p className="font-display text-xl font-bold tabular-nums text-sky-700 dark:text-sky-400 mt-0.5">{totalPosPoints}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Monitor className="w-5 h-5" />
            </div>
          </div>

          <div className="wz-surface rounded-2xl border border-slate-900/[0.06] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,.05),0_10px_24px_-16px_rgba(15,23,42,.3)] dark:border-white/[0.07] dark:bg-slate-900 flex items-center justify-between">
            <div>
              <p className="text-slate-600 dark:text-slate-400 font-medium text-[13px]">Capacidad Red (Plazas)</p>
              <p className="font-display text-xl font-bold tabular-nums text-purple-700 dark:text-purple-400 mt-0.5">
                {totalOccupiedSpots} <span className="text-xs text-slate-400 font-normal">/ {totalSpots}</span>
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
              <Car className="w-5 h-5" />
            </div>
          </div>

          <div className="col-span-2 sm:col-span-1 wz-surface rounded-2xl border border-slate-900/[0.06] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,.05),0_10px_24px_-16px_rgba(15,23,42,.3)] dark:border-white/[0.07] dark:bg-slate-900 flex items-center justify-between">
            <div>
              <p className="text-slate-600 dark:text-slate-400 font-medium text-[13px]">Recaudo Global Hoy</p>
              <p className="font-display text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                {formatCurrency(totalRevenue)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* VISTA 1: LISTADO DE SEDES Y RED FÍSICA */}
        {activeMainTab === 'branches' && (
          <>
            {/* Barra de Filtros y Búsqueda */}
            <div className="p-4 bg-white dark:bg-slate-900 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por sede, código, ciudad, dirección o IP..."
              className="w-full min-h-[48px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl pl-10 pr-3.5 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Filtro por Ciudad */}
            <div className="flex min-h-[48px] items-center gap-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl px-3.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={selectedCityFilter}
                onChange={(e) => setSelectedCityFilter(e.target.value)}
                className="bg-transparent min-h-[44px] text-sm font-semibold text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
              >
                <option value="all">Todas las Ciudades</option>
                {cities.map(city => (
                  <option key={city} value={city}>{city}</option>
                ))}
              </select>
            </div>

            {/* Filtro por Estado */}
            <div className="flex min-h-[48px] items-center gap-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl px-3.5">
              <Activity className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-transparent min-h-[44px] text-sm font-semibold text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
              >
                <option value="all">Todos los Estados</option>
                <option value="online">En Línea</option>
                <option value="offline">Desconectadas</option>
              </select>
            </div>
          </div>
        </div>

        {/* Listado Principal de Sedes */}
        <div className="flex-1 p-5 overflow-y-auto bg-slate-50/60 dark:bg-slate-950/40">
          {filteredBranches.length === 0 ? (
            <div className="text-center py-12 bg-white dark:bg-slate-900/60 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 p-8">
              <Building2 className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">No se encontraron sedes</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                No hay sucursales que coincidan con la búsqueda o filtro seleccionado.
              </p>
              <button
                type="button"
                onClick={handleOpenNewBranch}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 px-5 text-sm font-bold text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] transition hover:-translate-y-0.5 cursor-pointer disabled:opacity-50 dark:from-blue-500 dark:to-blue-600"
              >
                <Plus className="w-4 h-4" />
                <span>Registrar Sucursal</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredBranches.map(branch => {
                const branchPos = posPoints.filter(p => p.branchId === branch.id);
                const occupancyPercent = branch.totalSpots > 0 
                  ? Math.min(100, Math.round(((branch.occupiedSpots || 0) / branch.totalSpots) * 100))
                  : 0;

                return (
                  <div
                    key={branch.id}
                    className="wz-surface rounded-[22px] border border-slate-900/[0.06] bg-gradient-to-b from-white to-slate-50/60 shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:from-slate-900 dark:to-slate-900/80 dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] p-5 hover:border-blue-400/60 dark:hover:border-blue-500/50 transition flex flex-col justify-between"
                  >
                    <div>
                      {/* Cabecera de la Sede */}
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-3">
                          <div className={`p-3 rounded-xl border ${
                            branch.status === 'online'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                              : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30'
                          }`}>
                            <Building2 className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-mono font-semibold text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/10 px-2 py-0.5 rounded-lg border border-blue-200 dark:border-blue-500/30">
                                {branch.code}
                              </span>
                              <h3 className="font-display font-bold text-slate-900 dark:text-white text-lg">
                                {branch.name}
                              </h3>
                              {branch.isCurrentBranch && (
                                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30">
                                  Terminal Local
                                </span>
                              )}
                            </div>
                            <p className="text-[13px] text-slate-600 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{branch.city} • {branch.address || 'Sin dirección registrada'}</span>
                            </p>
                          </div>
                        </div>

                        {/* Insignia de Estado */}
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                            branch.status === 'online'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                              : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30'
                          }`}>
                            <span className={`w-2 h-2 rounded-full ${
                              branch.status === 'online' ? 'bg-emerald-500 motion-safe:animate-pulse' : 'bg-rose-400'
                            }`} />
                            {branch.status === 'online' ? 'En Línea' : 'Desconectada'}
                          </span>

                          <button
                            type="button"
                            onClick={() => handleQuickAutoDetectIp(branch)}
                            disabled={quickDetectingBranchId === branch.id}
                            className="inline-flex min-h-[44px] items-center gap-1 px-3 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-mono text-xs font-semibold border border-slate-300 dark:border-slate-600 cursor-pointer transition disabled:opacity-50"
                            title="Haz clic para consultar la IP Pública WAN reportada por la sede o probar ping"
                          >
                            <Globe className={`w-3 h-3 text-cyan-600 dark:text-cyan-400 ${quickDetectingBranchId === branch.id ? 'animate-spin' : ''}`} />
                            <span>WAN: {branch.domain || branch.reportedPublicIp || branch.publicIp || branch.ipAddress || '127.0.0.1'}</span>
                            {branch.latencyMs !== undefined && (
                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold ml-0.5">({branch.latencyMs}ms)</span>
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Panel de Ajuste Rápido de Red Inline */}
                      {editingNetworkBranchId === branch.id ? (
                        <div className="bg-slate-50 dark:bg-slate-950 border-2 border-blue-500/50 rounded-2xl p-4 my-3 text-xs space-y-3">
                          <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <Sliders className="w-3.5 h-3.5 text-indigo-500" />
                              <span>Configurar Conectividad de Red ({branch.code})</span>
                            </span>
                            <span className="text-xs text-blue-700 dark:text-blue-300 font-semibold">
                              Edición Rápida
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                                IP / Host de la Sede:
                              </label>
                              <input
                                type="text"
                                value={networkForm.ipAddress}
                                onChange={(e) => setNetworkForm(prev => ({ ...prev, ipAddress: e.target.value }))}
                                placeholder="Ej: 192.168.1.100 ó ip.ddns.net"
                                className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono"
                              />
                            </div>

                            <div>
                              <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                                Puerto POS:
                              </label>
                              <div className="flex gap-1.5">
                                <input
                                  type="number"
                                  value={networkForm.port}
                                  onChange={(e) => setNetworkForm(prev => ({ ...prev, port: Number(e.target.value) }))}
                                  className="w-24 min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono text-center"
                                />
                                <button
                                  type="button"
                                  onClick={() => setNetworkForm(prev => ({ ...prev, port: 3000 }))}
                                  className={`min-h-[44px] px-3 text-xs font-semibold rounded-xl cursor-pointer ${networkForm.port === 3000 ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}
                                >
                                  LAN 3000
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setNetworkForm(prev => ({ ...prev, port: 3001 }))}
                                  className={`min-h-[44px] px-3 text-xs font-semibold rounded-xl cursor-pointer ${networkForm.port === 3001 ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}
                                >
                                  WAN 3001
                                </button>
                              </div>
                            </div>

                            <div>
                              <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                                ID Soporte Remoto:
                              </label>
                              <input
                                type="text"
                                value={networkForm.farmadeskId}
                                onChange={(e) => setNetworkForm(prev => ({ ...prev, farmadeskId: e.target.value }))}
                                placeholder="891 042 150"
                                className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono"
                              />
                            </div>

                            <div>
                              <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                                Clave Soporte Remoto:
                              </label>
                              <input
                                type="text"
                                value={networkForm.farmadeskPassword}
                                onChange={(e) => setNetworkForm(prev => ({ ...prev, farmadeskPassword: e.target.value }))}
                                placeholder="Contraseña de enlace"
                                className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={handleInlineTestPing}
                                disabled={inlineTestingIp}
                                className="min-h-[44px] text-sm font-semibold text-blue-700 dark:text-blue-300 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <RefreshCw className={`w-3 h-3 ${inlineTestingIp ? 'animate-spin' : ''}`} />
                                <span>{inlineTestingIp ? 'Probando...' : 'Probar Conexión'}</span>
                              </button>
                              {inlinePingMs !== null && (
                                <span className="text-xs font-mono font-semibold text-emerald-800 bg-emerald-50 dark:bg-emerald-500/10 dark:text-emerald-300 px-2 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30">
                                  ✓ Responde ({inlinePingMs}ms)
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingNetworkBranchId(null)}
                                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 cursor-pointer dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveNetworkInline(branch)}
                                className="inline-flex min-h-[44px] items-center justify-center gap-1 px-4 rounded-xl bg-gradient-to-b from-emerald-600 to-emerald-700 text-white font-bold text-sm cursor-pointer transition hover:-translate-y-0.5 dark:from-emerald-500 dark:to-emerald-600"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Guardar</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {/* Capacidad y Ocupación de Plazas */}
                      <div className="p-4 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-slate-200 dark:border-slate-800 my-3 text-sm">
                        <div className="flex items-center justify-between font-bold mb-1.5">
                          <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                            <Car className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                            <span>Ocupación de Parqueadero:</span>
                          </span>
                          <span className="tabular-nums text-slate-900 dark:text-white">
                            {branch.occupiedSpots || 0} / {branch.totalSpots || 0} plazas ({occupancyPercent}%)
                          </span>
                        </div>
                        {/* Barra de progreso de ocupación */}
                        <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                          <div 
                            className={`h-full transition-all duration-500 ${
                              occupancyPercent > 90 
                                ? 'bg-rose-500' 
                                : occupancyPercent > 70 
                                ? 'bg-amber-500' 
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${occupancyPercent}%` }}
                          />
                        </div>
                      </div>

                      {/* Puntos de Venta (Terminales POS) */}
                      <div className="mt-3">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[13px] font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                            <Monitor className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                            <span>Cajas / Terminales ({branchPos.length})</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenNewPosPoint(branch.id)}
                            className="min-h-[44px] text-sm text-blue-700 dark:text-blue-300 hover:text-blue-800 dark:hover:text-blue-200 font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Agregar Caja POS</span>
                          </button>
                        </div>

                        {branchPos.length === 0 ? (
                          <div className="p-3 bg-slate-50 dark:bg-slate-950/40 rounded-xl border border-dashed border-slate-300 dark:border-slate-800 text-center">
                            <p className="text-[13px] text-slate-600 dark:text-slate-400">No hay terminales POS registradas en esta sede.</p>
                            <button
                              type="button"
                              onClick={() => handleOpenNewPosPoint(branch.id)}
                              className="mt-1 min-h-[44px] text-sm text-blue-700 dark:text-blue-300 hover:underline font-semibold"
                            >
                              + Registrar primera caja
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {branchPos.map(pos => (
                              <div
                                key={pos.id}
                                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 flex items-center justify-between gap-3 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50 transition"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className={`w-2 h-2 rounded-full ${
                                    pos.status === 'online' ? 'bg-emerald-500' : 'bg-slate-400'
                                  }`} />
                                  <div className="truncate">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-bold text-slate-900 dark:text-white truncate">{pos.name}</span>
                                      <span className="text-xs font-mono text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/10 px-1.5 py-0.5 rounded-lg">
                                        {pos.code}
                                      </span>
                                      {pos.isMasterNode && (
                                        <span className="text-xs font-semibold bg-purple-50 dark:bg-purple-500/10 text-purple-800 dark:text-purple-300 px-1.5 py-0.5 rounded-lg">
                                          Servidor Local
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                                      IP: {pos.ipAddress} • {pos.assignedZone || 'Patio General'} • Cajero: {pos.cashierName || 'No asignado'}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleEditPosPoint(pos)}
                                    className="flex h-11 w-11 items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                                    title="Editar caja"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (confirm(`¿Eliminar la terminal ${pos.name}?`)) {
                                        onDeletePosPoint(pos.id);
                                        playSound('beep');
                                      }
                                    }}
                                    className="flex h-11 w-11 items-center justify-center rounded-xl text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 cursor-pointer dark:text-rose-400 dark:hover:bg-rose-500/10"
                                    title="Eliminar caja"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Pie de la Tarjeta con Recaudo y Acciones Directas */}
                    <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <p className="text-[13px] text-slate-600 dark:text-slate-400 font-medium">Recaudo Acumulado Hoy</p>
                        <p className="text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(branch.todayRevenue || 0)}
                          <span className="text-[13px] text-slate-500 dark:text-slate-400 font-normal ml-1">
                            ({branch.todayVehicles || 0} vehículos)
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {/* Botón Acceso POS Web LAN (Local) */}
                        <button
                          type="button"
                          onClick={() => handleConnect(branch, 'system_lan')}
                          className="flex min-h-[44px] items-center gap-1.5 px-3 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer"
                          title={`Abrir terminal POS por red local interna (LAN: ${branch.localIp || (branch.id === 'branch_1793114761863' ? '192.168.14.227' : '192.168.1.100')}:3000)`}
                        >
                          <Home className="w-3.5 h-3.5" />
                          <span>POS Web (LAN)</span>
                        </button>

                        {/* Botón Acceso POS Web WAN (Remoto) */}
                        <button
                          type="button"
                          onClick={() => handleConnect(branch, 'system_wan')}
                          className="flex min-h-[44px] items-center gap-1.5 px-3 rounded-xl text-sm font-semibold bg-cyan-700 hover:bg-cyan-600 text-white transition cursor-pointer"
                          title={`Abrir terminal POS por internet / acceso remoto (WAN: ${branch.domain || branch.ddnsDomain || branch.publicIp || branch.reportedPublicIp || '152.200.144.62'}:${branch.port && branch.port !== 3000 ? branch.port : 3001})`}
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>POS Web (WAN)</span>
                        </button>

                        {/* Botón Escritorio Remoto */}
                        {onConnectRemoteBranch && (
                          <button
                            type="button"
                            onClick={() => handleConnect(branch, 'desktop')}
                            className="flex min-h-[44px] items-center gap-1.5 px-3 rounded-xl text-sm font-semibold bg-blue-700 hover:bg-blue-600 text-white transition cursor-pointer"
                            title="Conectar por escritorio remoto a la PC de esta sede"
                          >
                            <Monitor className="w-3.5 h-3.5" />
                            <span>Escritorio</span>
                          </button>
                        )}

                        {/* Botón Ajustar Red Inline */}
                        <button
                          type="button"
                          onClick={() => handleStartEditingNetwork(branch)}
                          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          title="Ajustar IP y conectividad de red"
                        >
                          <Sliders className="w-4 h-4" />
                        </button>

                        {/* Botón Editar Sede */}
                        <button
                          type="button"
                          onClick={() => handleEditBranch(branch)}
                          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          title="Editar información de la sede"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>

                        {/* Botón Eliminar Sede */}
                        {!branch.isCurrentBranch && (
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`¿Está seguro de eliminar la sucursal "${branch.name}" (${branch.code})?`)) {
                                onDeleteBranch(branch.id);
                                playSound('beep');
                              }
                            }}
                            className="flex h-11 w-11 items-center justify-center rounded-xl text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 cursor-pointer dark:text-rose-400 dark:hover:bg-rose-500/10"
                            title="Eliminar sucursal"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </>
    )}

    {/* VISTA 2: CONSOLIDADO CONTABLE NACIONAL */}
    {activeMainTab === 'consolidated' && (
      <div className="flex-1 p-5 overflow-y-auto space-y-6 bg-slate-50/60 dark:bg-slate-950/40">
        {/* Hero Banner Consolidado */}
        <div className="bg-gradient-to-br from-slate-800 to-slate-950 rounded-[22px] p-6 text-white shadow-[0_24px_48px_-28px_rgba(15,23,42,.6)] relative overflow-hidden">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-medium text-sky-200 mb-2 border border-white/10">
                <BarChart3 className="w-3.5 h-3.5 text-sky-300" />
                <span>Consolidado Contable & Financiero Nacional</span>
              </div>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
                Balance en Tiempo Real de Todas las Sucursales
              </h3>
              <p className="text-sm text-sky-100/90 max-w-2xl mt-1">
                Métricas acumuladas de la jornada operativa recibidas desde cada nodo de sede física. Datos sincronizados con el Servidor Central matriz.
              </p>
            </div>

            {onOpenCentralHub && (
              <button
                type="button"
                id="btn-goto-central-hub-analytics"
                onClick={() => onOpenCentralHub('analytics')}
                className="min-h-[44px] px-5 rounded-xl font-bold text-sm bg-white text-slate-900 hover:bg-slate-100 flex items-center gap-2 shrink-0 transition cursor-pointer"
              >
                <Server className="w-4 h-4 text-sky-600" />
                <span>Abrir Hub Matriz Completo</span>
                <ArrowRight className="w-4 h-4 text-sky-600" />
              </button>
            )}
          </div>

          {/* Métricas destacadas */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-white/10">
            <div>
              <span className="text-[13px] text-sky-100/80 block font-medium">Recaudo Total Red</span>
              <span className="font-display text-xl sm:text-2xl font-bold text-emerald-300 tabular-nums mt-0.5 block">
                {formatCurrency(totalRevenue)}
              </span>
            </div>
            <div>
              <span className="text-[13px] text-sky-100/80 block font-medium">Vehículos Totales</span>
              <span className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums mt-0.5 block">
                {safeBranches.reduce((sum, b) => sum + (b.todayVehicles || 0), 0)}
              </span>
            </div>
            <div>
              <span className="text-[13px] text-sky-100/80 block font-medium">Ocupación Nacional</span>
              <span className="font-display text-xl sm:text-2xl font-bold text-sky-300 tabular-nums mt-0.5 block">
                {totalSpots > 0 ? Math.round((totalOccupiedSpots / totalSpots) * 100) : 0}%
              </span>
            </div>
            <div>
              <span className="text-[13px] text-sky-100/80 block font-medium">Sedes Conectadas</span>
              <span className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums mt-0.5 block">
                {onlineBranches} <span className="text-sm font-normal text-sky-300">/ {totalBranches}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Tabla de Consolidado Financiero por Sucursal */}
        <div className="wz-surface rounded-[22px] border border-slate-900/[0.06] bg-white shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:bg-slate-900 dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] overflow-hidden">
          <div className="px-5 pt-5 pb-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
            <div>
              <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Cierres y Recaudos en Tiempo Real por Sucursal</span>
              </h4>
              <p className="text-[13px] text-slate-600 dark:text-slate-400">
                Detalle financiero de ingresos y flujo vehicular de cada punto de venta
              </p>
            </div>
            <span className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
              {safeBranches.length} Sedes Monitoreadas
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700 dark:text-slate-300">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 text-[13px] font-medium border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Sede / Código</th>
                  <th className="py-3 px-4">Ciudad</th>
                  <th className="py-3 px-4 text-center">Estado Red</th>
                  <th className="py-3 px-4 text-right">Ocupación Plazas</th>
                  <th className="py-3 px-4 text-right">Vehículos Hoy</th>
                  <th className="py-3 px-4 text-right">Recaudo Hoy</th>
                  <th className="py-3 px-4 text-right">% Cuota</th>
                  <th className="py-3 px-4 text-center">Cajero / Turno</th>
                  <th className="py-3 px-4 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {safeBranches.map(branch => {
                  const occPct = (branch.totalSpots || 0) > 0 ? Math.round(((branch.occupiedSpots || 0) / branch.totalSpots) * 100) : 0;
                  const sharePct = totalRevenue > 0 ? Math.round(((branch.todayRevenue || 0) / totalRevenue) * 100) : 0;

                  return (
                    <tr key={branch.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white font-sans">{branch.name || branch.id}</div>
                        <div className="text-xs text-blue-700 dark:text-blue-300 font-mono font-semibold">{branch.code || branch.id}</div>
                      </td>
                      <td className="py-3 px-4 font-sans text-slate-600 dark:text-slate-400">{branch.city || 'Sin ciudad'}</td>
                      <td className="py-3 px-4 text-center">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          branch.status === 'online'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                            : 'bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${branch.status === 'online' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                          {branch.status === 'online' ? 'EN LÍNEA' : 'OFFLINE'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="font-bold">{branch.occupiedSpots || 0} / {branch.totalSpots || 0}</div>
                        <div className="w-20 bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full ml-auto mt-1 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              occPct > 85 ? 'bg-rose-500' : occPct > 60 ? 'bg-amber-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(occPct, 100)}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-bold">
                        {branch.todayVehicles || 0}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-emerald-700 dark:text-emerald-400 text-sm">
                        {formatCurrency(branch.todayRevenue || 0)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-500 dark:text-slate-400">
                        {sharePct}%
                      </td>
                      <td className="py-3 px-4 text-center font-sans text-[13px]">
                        <span className="font-bold text-slate-800 dark:text-slate-200">{branch.currentCashier || 'Administrador'}</span>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">Turno #{branch.activeShiftNumber || 1}</div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {onConnectRemoteBranch && (
                          <button
                            type="button"
                            onClick={() => onConnectRemoteBranch(branch, 'desktop')}
                            className="min-h-[44px] px-3 rounded-xl text-sm font-semibold bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/10 dark:hover:bg-blue-500/20 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-500/30 transition-colors cursor-pointer"
                            title="Acceso remoto FarmaDesk"
                          >
                            FarmaDesk
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-50 dark:bg-slate-800/60 tabular-nums font-bold text-slate-900 dark:text-white border-t border-slate-300 dark:border-slate-700">
                <tr>
                  <td className="py-3 px-4" colSpan={3}>TOTAL NACIONAL CONSOLIDADO</td>
                  <td className="py-3 px-4 text-right">{totalOccupiedSpots} / {totalSpots}</td>
                  <td className="py-3 px-4 text-right">{safeBranches.reduce((sum, b) => sum + (b.todayVehicles || 0), 0)}</td>
                  <td className="py-3 px-4 text-right text-emerald-700 dark:text-emerald-400 text-sm font-bold">
                    {formatCurrency(totalRevenue)}
                  </td>
                  <td className="py-3 px-4 text-right">100%</td>
                  <td className="py-3 px-4 text-center" colSpan={2}>-</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Tarjeta de Acceso Completo al Servidor Central */}
        {onOpenCentralHub && (
          <div className="bg-gradient-to-b from-sky-50 to-blue-50/60 dark:from-sky-500/10 dark:to-blue-500/5 border border-sky-200 dark:border-sky-500/30 rounded-[22px] p-6 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 dark:from-slate-700 dark:to-slate-800 text-white flex items-center justify-center shrink-0">
                <Server className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Consola Integral del Servidor Central / Hub Matriz
                </h4>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                  Accede a las 8 consolas del servidor: Distribución de Tarifas Globales, Actualizaciones OTA de Software, Matriz de Dominios de Sincronización y Auditoría Telemetría.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenCentralHub('analytics')}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 px-5 text-sm font-bold text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] transition hover:-translate-y-0.5 cursor-pointer disabled:opacity-50 dark:from-blue-500 dark:to-blue-600 shrink-0 whitespace-nowrap"
            >
              <BarChart3 className="w-4 h-4" />
              <span>Abrir Consolidado en Hub Matriz</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    )}

        {/* ============================================================== */}
        {/* MODAL SECUNDARIO: CREAR / EDITAR SUCURSAL                     */}
        {/* ============================================================== */}
        {isBranchFormOpen && editingBranch && (
          <div className="fixed inset-0 z-60 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-3 animate-in fade-in">
            <div className="wz-surface rounded-[22px] border border-slate-900/[0.06] bg-white shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:bg-slate-900 dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] w-full max-w-2xl p-6 overflow-hidden max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200/70 dark:border-slate-800 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white dark:from-slate-700 dark:to-slate-800">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-slate-900 dark:text-white text-lg">
                      {branches.some(b => b.id === editingBranch.id) ? 'Editar Sucursal / Sede' : 'Registrar Nueva Sucursal'}
                    </h3>
                    <p className="text-[13px] text-slate-600 dark:text-slate-400">Defina la ubicación, capacidad de parqueo y parámetros de conexión.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsBranchFormOpen(false)}
                  className="flex h-11 w-11 items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveBranchSubmit} className="space-y-4 overflow-y-auto pr-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      Código de Sede *
                    </label>
                    <input
                      type="text"
                      required
                      value={editingBranch.code || ''}
                      onChange={(e) => setEditingBranch(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                      placeholder="SUC-001"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono uppercase"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      Nombre de la Sucursal *
                    </label>
                    <input
                      type="text"
                      required
                      value={editingBranch.name || ''}
                      onChange={(e) => setEditingBranch(prev => ({ ...prev, name: e.target.value }))}
                      placeholder="Ej: Sede Unicentro Norte"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      Ciudad *
                    </label>
                    <input
                      type="text"
                      required
                      value={editingBranch.city || ''}
                      onChange={(e) => setEditingBranch(prev => ({ ...prev, city: e.target.value }))}
                      placeholder="Ej: Bogotá D.C."
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      Dirección Física
                    </label>
                    <input
                      type="text"
                      value={editingBranch.address || ''}
                      onChange={(e) => setEditingBranch(prev => ({ ...prev, address: e.target.value }))}
                      placeholder="Ej: Cra 15 # 124-30"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      Capacidad Plazas *
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={editingBranch.totalSpots || 50}
                      onChange={(e) => setEditingBranch(prev => ({ ...prev, totalSpots: Number(e.target.value) }))}
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      Teléfono de Contacto
                    </label>
                    <input
                      type="text"
                      value={editingBranch.phone || ''}
                      onChange={(e) => setEditingBranch(prev => ({ ...prev, phone: e.target.value }))}
                      placeholder="Ej: (601) 745-9000"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      Administrador / Encargado
                    </label>
                    <input
                      type="text"
                      value={editingBranch.managerName || ''}
                      onChange={(e) => setEditingBranch(prev => ({ ...prev, managerName: e.target.value }))}
                      placeholder="Ej: Carlos Ramírez"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                {/* Conexión de Red & Remoto */}
                <div className="p-4 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3.5">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800/80">
                    <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 text-sm">
                      <Globe className="w-4 h-4 text-indigo-500" />
                      <span>Conectividad de Red & Acceso Remoto</span>
                    </h4>
                    <span className="text-xs text-blue-800 dark:text-blue-300 font-semibold bg-blue-50 dark:bg-blue-500/10 px-2 py-0.5 rounded-lg border border-blue-200 dark:border-blue-500/30">
                      WAN / LAN / DDNS
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                          IP / Host de Conexión:
                        </label>
                        <div className="flex items-center gap-1">
                          {/* WAN Button */}
                          <button
                            type="button"
                            onClick={() => {
                              const wan = editingBranch.publicIp || editingBranch.reportedPublicIp || '152.200.144.62';
                              setEditingBranch(prev => prev ? ({
                                ...prev,
                                ipAddress: wan,
                                systemUrl: `http://${wan}:${prev.port || 3000}/wolfzonepos?branchId=${prev.id}`
                              }) : null);
                            }}
                            className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold cursor-pointer transition ${
                              editingBranch.ipAddress === (editingBranch.publicIp || editingBranch.reportedPublicIp) && !editingBranch.ipAddress?.startsWith('192.168.') && editingBranch.ipAddress !== '127.0.0.1'
                                ? 'bg-blue-700 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                            }`}
                            title={`Seleccionar IP Pública WAN (${editingBranch.publicIp || editingBranch.reportedPublicIp || 'Detectada'})`}
                          >
                            WAN Pública
                          </button>

                          {/* LAN Button */}
                          <button
                            type="button"
                            onClick={() => {
                              const lan = editingBranch.localIp || (editingBranch.id === 'branch_1793114761863' ? '192.168.14.227' : '192.168.1.100');
                              setEditingBranch(prev => prev ? ({
                                ...prev,
                                ipAddress: lan,
                                localIp: lan,
                                systemUrl: `http://${lan}:${prev.port || 3000}/wolfzonepos?branchId=${prev.id}`
                              }) : null);
                            }}
                            className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold cursor-pointer transition ${
                              editingBranch.ipAddress === editingBranch.localIp || editingBranch.ipAddress?.startsWith('192.168.') || editingBranch.ipAddress === '127.0.0.1'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                            }`}
                            title={`Seleccionar IP Local LAN (${editingBranch.localIp || '192.168.14.227'})`}
                          >
                            LAN Local
                          </button>

                          {/* DDNS Button if available */}
                          {(editingBranch.domain || editingBranch.ddnsDomain) && (
                            <button
                              type="button"
                              onClick={() => {
                                const dom = editingBranch.domain || editingBranch.ddnsDomain!;
                                setEditingBranch(prev => prev ? ({
                                  ...prev,
                                  ipAddress: dom,
                                  systemUrl: `http://${dom}:${prev.port || 3000}/wolfzonepos?branchId=${prev.id}`
                                }) : null);
                              }}
                              className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold cursor-pointer transition ${
                                editingBranch.ipAddress === (editingBranch.domain || editingBranch.ddnsDomain)
                                  ? 'bg-purple-700 text-white'
                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                              }`}
                              title={`Seleccionar Dominio DDNS (${editingBranch.domain || editingBranch.ddnsDomain})`}
                            >
                              DDNS
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={editingBranch.ipAddress || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditingBranch(prev => {
                              if (!prev) return null;
                              const isLocal = val.startsWith('192.168.') || val.startsWith('10.') || val.startsWith('172.16.') || val === '127.0.0.1' || val === 'localhost';
                              return {
                                ...prev,
                                ipAddress: val,
                                ...(isLocal ? { localIp: val } : { publicIp: val }),
                                systemUrl: `http://${val}:${prev.port || 3000}/wolfzonepos?branchId=${prev.id}`
                              };
                            });
                          }}
                          placeholder="Ej: 152.200.144.62 ó 192.168.14.227"
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono"
                        />
                        <button
                          type="button"
                          onClick={handleDetectAndPingInBranchModal}
                          disabled={isDetectingInBranchModal}
                          className="inline-flex min-h-[48px] items-center gap-1 px-3.5 rounded-xl text-sm font-semibold bg-blue-700 hover:bg-blue-600 text-white transition cursor-pointer disabled:opacity-50 shrink-0"
                          title="Consultar la IP pública/dominio reportado por esta sucursal y ejecutar ping"
                        >
                          <Radio className={`w-3.5 h-3.5 text-white ${isDetectingInBranchModal ? 'animate-pulse' : ''}`} />
                          <span className="hidden sm:inline">{isDetectingInBranchModal ? 'Sondeando...' : 'Autodetectar'}</span>
                        </button>
                      </div>

                      <div className="mt-1 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 font-mono">
                        <span title="IP pública WAN detectada en telemetría">
                          🌐 WAN: <strong className="text-indigo-600 dark:text-indigo-400">{editingBranch.publicIp || editingBranch.reportedPublicIp || '152.200.144.62'}</strong>
                        </span>
                        <span title="IP privada de red interna LAN">
                          🏠 LAN: <strong className="text-emerald-600 dark:text-emerald-400">{editingBranch.localIp || (editingBranch.id === 'branch_1793114761863' ? '192.168.14.227' : '192.168.1.100')}</strong>
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                          Puerto Web POS (Ajuste Manual):
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBranch(prev => prev ? ({ 
                                ...prev, 
                                port: 3000,
                                systemUrl: `http://${prev.ipAddress || '127.0.0.1'}:3000/wolfzonepos?branchId=${prev.id}`
                              }) : null);
                            }}
                            className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold cursor-pointer transition ${
                              (editingBranch.port || 3000) === 3000 
                                ? 'bg-emerald-600 text-white' 
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                            }`}
                            title="Puerto local estándar de taquilla POS"
                          >
                            LAN 3000
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBranch(prev => prev ? ({ 
                                ...prev, 
                                port: 3001,
                                systemUrl: `http://${prev.ipAddress || '127.0.0.1'}:3001/wolfzonepos?branchId=${prev.id}`
                              }) : null);
                            }}
                            className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold cursor-pointer transition ${
                              editingBranch.port === 3001 
                                ? 'bg-amber-700 text-white' 
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                            }`}
                            title="Puerto WAN con reenvío de puertos NAT"
                          >
                            WAN 3001
                          </button>
                        </div>
                      </div>

                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          value={editingBranch.port || 3000}
                          onChange={(e) => {
                            const newPort = Number(e.target.value) || 3000;
                            setEditingBranch(prev => prev ? ({ 
                              ...prev, 
                              port: newPort,
                              systemUrl: `http://${prev.ipAddress || '127.0.0.1'}:${newPort}/wolfzonepos?branchId=${prev.id}`
                            }) : null);
                          }}
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono"
                        />
                        <button
                          type="button"
                          onClick={handleTestPingInBranchModal}
                          disabled={isDetectingInBranchModal || !editingBranch.ipAddress}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 cursor-pointer dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 shrink-0 disabled:opacity-50"
                          title="Probar Ping de respuesta al Host y Puerto configurados"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 text-indigo-500 ${isDetectingInBranchModal ? 'animate-spin' : ''}`} />
                          <span>Probar Ping</span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 flex items-center justify-between text-[13px] font-medium text-slate-600 dark:text-slate-400">
                        <span>ID Soporte Remoto (FarmaDesk / AnyDesk):</span>
                        <button
                          type="button"
                          onClick={() => setEditingBranch(prev => prev ? ({ ...prev, farmadeskId: generateFarmadeskId() }) : null)}
                          className="min-h-[44px] px-2 text-xs text-blue-700 dark:text-blue-300 hover:underline font-semibold"
                        >
                          Generar
                        </button>
                      </label>
                      <input
                        type="text"
                        value={editingBranch.farmadeskId || ''}
                        onChange={(e) => setEditingBranch(prev => prev ? ({ ...prev, farmadeskId: e.target.value }) : null)}
                        placeholder="770 130 282"
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono"
                      />
                    </div>

                    <div>
                      <label className="mb-1 flex items-center justify-between text-[13px] font-medium text-slate-600 dark:text-slate-400">
                        <span>Clave Soporte Remoto:</span>
                        <button
                          type="button"
                          onClick={() => setEditingBranch(prev => prev ? ({ ...prev, farmadeskPassword: generateFarmadeskPassword(prev.code || 'pass') }) : null)}
                          className="min-h-[44px] px-2 text-xs text-blue-700 dark:text-blue-300 hover:underline font-semibold"
                        >
                          Generar
                        </button>
                      </label>
                      <input
                        type="text"
                        value={editingBranch.farmadeskPassword || ''}
                        onChange={(e) => setEditingBranch(prev => prev ? ({ ...prev, farmadeskPassword: e.target.value }) : null)}
                        placeholder="Clave de enlace seguro"
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono"
                      />
                    </div>
                  </div>

                  {/* Feedback en vivo de Ping y URL */}
                  {(branchModalPingResult || branchModalDetectMessage) && (
                    <div className={`px-3.5 py-3 rounded-xl border text-sm flex items-center justify-between gap-2 ${
                      branchModalPingResult
                        ? (branchModalPingResult.online
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200'
                            : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200')
                        : 'bg-blue-50 border-blue-200 text-blue-900 dark:bg-blue-500/10 dark:border-blue-500/30 dark:text-blue-200'
                    }`}>
                      <div className="flex items-center gap-2">
                        {branchModalPingResult 
                          ? (branchModalPingResult.online ? <Wifi className="w-4 h-4 text-emerald-500 shrink-0" /> : <WifiOff className="w-4 h-4 text-amber-500 shrink-0" />)
                          : <Activity className="w-4 h-4 text-indigo-500 shrink-0" />
                        }
                        <span>{branchModalDetectMessage}</span>
                      </div>
                      {branchModalPingResult?.online && (
                        <span className="font-mono font-bold tabular-nums text-xs px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 shrink-0">
                          {branchModalPingResult.latencyMs} ms RTT
                        </span>
                      )}
                    </div>
                  )}

                  <div className="text-xs font-mono text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900/60 px-3.5 py-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-1">
                    <div className="truncate">
                      <span className="font-bold text-slate-700 dark:text-slate-300">URL Acceso POS Web: </span>
                      <span className="text-blue-700 dark:text-blue-300 font-bold">
                        http://{editingBranch.ipAddress || '127.0.0.1'}:{editingBranch.port || 3000}/?branchId={editingBranch.id}
                      </span>
                    </div>
                    {editingBranch.ipAddress && (
                      <a
                        href={`http://${editingBranch.ipAddress}:${editingBranch.port || 3000}/?branchId=${editingBranch.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          const base = `http://${editingBranch.ipAddress}:${editingBranch.port || 3000}/?branchId=${editingBranch.id}`;
                          openWithSso(sso => (sso ? `${base}&${sso}` : base)).catch(console.warn);
                        }}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[44px] items-center gap-1 text-sm text-blue-700 dark:text-blue-300 hover:underline font-semibold ml-auto"
                      >
                        <span>Probar en Navegador</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200/70 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsBranchFormOpen(false)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 cursor-pointer dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 px-5 text-sm font-bold text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] transition hover:-translate-y-0.5 cursor-pointer disabled:opacity-50 dark:from-blue-500 dark:to-blue-600"
                  >
                    Guardar Sede
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* MODAL SECUNDARIO: CREAR / EDITAR PUNTO POS (TERMINAL)         */}
        {/* ============================================================== */}
        {isPosFormOpen && editingPosPoint && (
          <div className="fixed inset-0 z-60 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-3 animate-in fade-in">
            <div className="wz-surface rounded-[22px] border border-slate-900/[0.06] bg-white shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:bg-slate-900 dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)] w-full max-w-lg p-6 overflow-hidden">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200/70 dark:border-slate-800 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white dark:from-slate-700 dark:to-slate-800">
                    <Monitor className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-slate-900 dark:text-white text-lg">
                      {posPoints.some(p => p.id === editingPosPoint.id) ? 'Editar Caja / Terminal POS' : 'Registrar Nueva Terminal POS'}
                    </h3>
                    <p className="text-[13px] text-slate-600 dark:text-slate-400">Configure los datos de la estación de cobro.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPosFormOpen(false)}
                  className="flex h-11 w-11 items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSavePosPointSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                    Sede a la que pertenece *
                  </label>
                  <select
                    value={editingPosPoint.branchId}
                    onChange={(e) => setEditingPosPoint(prev => ({ ...prev, branchId: e.target.value }))}
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    {branches.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.code} - {b.name} ({b.city})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      Código Terminal *
                    </label>
                    <input
                      type="text"
                      required
                      value={editingPosPoint.code || ''}
                      onChange={(e) => setEditingPosPoint(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                      placeholder="POS-01"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono uppercase"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      Nombre de la Caja *
                    </label>
                    <input
                      type="text"
                      required
                      value={editingPosPoint.name || ''}
                      onChange={(e) => setEditingPosPoint(prev => ({ ...prev, name: e.target.value }))}
                      placeholder="Ej: Taquilla Principal"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      IP Local de la Terminal *
                    </label>
                    <input
                      type="text"
                      required
                      value={editingPosPoint.ipAddress || ''}
                      onChange={(e) => setEditingPosPoint(prev => ({ ...prev, ipAddress: e.target.value }))}
                      placeholder="192.168.1.101"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 font-mono"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                      Zona / Patio Asignado
                    </label>
                    <input
                      type="text"
                      value={editingPosPoint.assignedZone || ''}
                      onChange={(e) => setEditingPosPoint(prev => ({ ...prev, assignedZone: e.target.value }))}
                      placeholder="Ej: Patio Automóviles"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">
                    Cajero Predeterminado
                  </label>
                  <input
                    type="text"
                    value={editingPosPoint.cashierName || ''}
                    onChange={(e) => setEditingPosPoint(prev => ({ ...prev, cashierName: e.target.value }))}
                    placeholder="Ej: Juan Pérez"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingPosPoint.isMasterNode ?? false}
                      onChange={(e) => setEditingPosPoint(prev => ({ ...prev, isMasterNode: e.target.checked }))}
                      className="w-5 h-5 text-blue-700 rounded border-slate-300 focus:ring-blue-500"
                    />
                    <span className="font-bold text-slate-900 dark:text-white">
                      Esta terminal actúa como Servidor Maestro de la Sede
                    </span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200/70 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsPosFormOpen(false)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 cursor-pointer dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 px-5 text-sm font-bold text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] transition hover:-translate-y-0.5 cursor-pointer disabled:opacity-50 dark:from-blue-500 dark:to-blue-600"
                  >
                    Guardar Terminal
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
