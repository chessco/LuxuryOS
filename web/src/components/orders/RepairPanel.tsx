import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { OrderStatus } from '../../types';
import { getStatusLabel } from '../../pages/Orders';

interface RepairPanelProps {
    order: any;
    onUpdateStatus: (data: any) => Promise<void>;
    actionPortalTarget?: HTMLElement | null;
}

const REPAIR_STEPS = [
    { status: OrderStatus.RECEIVED, label: 'Recibido', icon: 'package_2' },
    { status: OrderStatus.IN_REPAIR, label: 'En Taller', icon: 'handyman' },
    { status: OrderStatus.REPAIR_COMPLETED, label: 'Terminado', icon: 'verified' },
    { status: OrderStatus.DELIVERED, label: 'Entregado', icon: 'local_shipping' },
    { status: OrderStatus.RETURNED, label: 'Devuelto', icon: 'assignment_return' }
];

const AVAILABLE_ICONS = [
    'package_2', 'handyman', 'verified', 'local_shipping', 'brush', 'diamond',
    'bolt', 'settings_suggest', 'fact_check', 'precision_manufacturing',
    'auto_awesome', 'cut', 'palette', 'shield', 'workspace_premium', 'construction',
    'hardware', 'architecture', 'photo_camera', 'inventory_2'
];

export const RepairPanel: React.FC<RepairPanelProps> = ({ order, onUpdateStatus, actionPortalTarget }) => {
    const currentStatus = String(order.status || order.orderStatus || OrderStatus.RECEIVED).toUpperCase();
    const currentIndex = REPAIR_STEPS.findIndex(s => String(s.status).toUpperCase() === currentStatus);

    const [diagnosis, setDiagnosis] = useState(order.specifications?.diagnosis || '');
    const [partsNeeded, setPartsNeeded] = useState(order.specifications?.partsNeeded || '');
    const [isSaving, setIsSaving] = useState(false);
    const [isCompleting, setIsCompleting] = useState(false);
    const [editingStepIndex, setEditingStepIndex] = useState<number | null>(null);

    const customStepIcons: Record<number, string> = order.specifications?.customStepIcons || {};

    const handleSaveSpecs = async () => {
        setIsSaving(true);
        try {
            await onUpdateStatus({
                specifications: {
                    ...order.specifications,
                    diagnosis,
                    partsNeeded
                }
            });
        } finally {
            setIsSaving(false);
        }
    };

    const user = JSON.parse(localStorage.getItem('user') || '{}');
    const isAuthorized = 
        user.role === 'SYSTEM_ADMIN' || 
        user.role === 'TENANT_ADMIN' || 
        user.role === 'ADMIN' || 
        user.role === 'SUPER_ADMIN' ||
        user.role === 'SYSTEM' ||
        String(user.email || '').toLowerCase().includes('system');

    const isDesigner = 
        user.role === 'DISENADOR' || 
        user.role === 'DESIGNER' || 
        String(user.role || '').toUpperCase().includes('DISEN') ||
        String(user.role || '').toUpperCase().includes('DESIGN');

    const handleNextStatus = async () => {
        if (currentIndex < REPAIR_STEPS.length - 1) {
            const nextStatus = REPAIR_STEPS[currentIndex + 1].status;
            // RF-06: El Diseñador no puede marcar terminado final ni entrega
            if (isDesigner && (nextStatus === OrderStatus.REPAIR_COMPLETED || nextStatus === OrderStatus.DELIVERED)) {
                alert('El rol Diseñador no tiene permitido finalizar la orden ni realizar la entrega. Debe marcar "Diseño completado" y asignar al Joyero.');
                return;
            }
            // RF-01: Entrega física debe ser vía QR
            if (nextStatus === OrderStatus.DELIVERED && !isAuthorized) {
                alert('La entrega física al cliente debe realizarse escaneando el código QR para validar cobro y registrar la entrega.');
                return;
            }
            await onUpdateStatus({
                status: nextStatus,
                ...(nextStatus === OrderStatus.DELIVERED ? { deliveredAt: new Date().toISOString() } : {})
            });
        }
    };

    const handleStepClick = async (status: string) => {
        const targetIndex = REPAIR_STEPS.findIndex(s => String(s.status).toUpperCase() === String(status).toUpperCase());
        if (targetIndex === -1 || targetIndex === currentIndex) return;

        // Regla: El workflow puede ser modificado por todos pero no ir hacia atrás (solo ADMIN y SYSTEM)
        if (!isAuthorized && targetIndex < currentIndex) {
            alert('No está permitido retroceder el estado del flujo de trabajo.');
            return;
        }

        // RF-06: Restricción para Diseñador
        if (isDesigner && (status === OrderStatus.REPAIR_COMPLETED || status === OrderStatus.DELIVERED)) {
            alert('El rol Diseñador no tiene permitido finalizar la orden ni realizar la entrega. Debe marcar "Diseño completado" y asignar al Joyero.');
            return;
        }

        // RF-01: Entrega obligatoria vía QR
        if (status === OrderStatus.DELIVERED && !isAuthorized) {
            alert('La entrega física al cliente debe realizarse escaneando el código QR para validar cobro y registrar la entrega.');
            return;
        }

        try {
            await onUpdateStatus({ 
                status,
                ...(status === OrderStatus.DELIVERED ? { deliveredAt: new Date().toISOString() } : {})
            });
        } catch (error) {
            console.error("Failed to jump step", error);
        }
    };

    const handleSelectIcon = async (icon: string) => {
        if (editingStepIndex === null) return;
        const updatedIcons = { ...customStepIcons, [editingStepIndex]: icon };
        setEditingStepIndex(null);
        try {
            await onUpdateStatus({
                specifications: {
                    ...order.specifications,
                    customStepIcons: updatedIcons
                }
            });
        } catch (error) {
            console.error("Failed to update step icon", error);
        }
    };

    return (
        <section className="bg-card border border-border rounded-[32px] p-8 backdrop-blur-sm shadow-sm transition-colors">
            <header className="flex flex-wrap items-center justify-between gap-4 mb-10">
                <div className="flex items-center gap-3">
                    <div className="size-3 rounded-full bg-amber-500 animate-pulse shadow-[0_0_10px_rgba(245,158,11,0.5)]" />
                    <h3 className="text-foreground text-[10px] font-black uppercase tracking-widest transition-colors">
                        Mesa de Trabajo • Taller de Reparaciones
                    </h3>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-muted-foreground text-[10px] font-bold uppercase tracking-widest transition-colors">Estado Actual:</span>
                    <span className="px-3 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-[10px] font-black uppercase tracking-widest rounded-full transition-colors">
                        {REPAIR_STEPS[currentIndex]?.label || getStatusLabel(currentStatus) || currentStatus}
                    </span>
                </div>
            </header>

            {/* Stepper Header */}
            <div className="relative flex justify-between items-center mb-12 px-4">
                <div className="absolute left-0 right-0 h-px bg-border top-[20px] z-0 transition-colors">
                    <div
                        className="h-full bg-amber-500 transition-all duration-700 shadow-[0_0_10px_rgba(245,158,11,0.5)]"
                        style={{ width: `${(currentIndex / (REPAIR_STEPS.length - 1)) * 100}%` }}
                    />
                </div>
                {REPAIR_STEPS.map((step, idx) => {
                    const isCurrent = idx === currentIndex;
                    const isActive = idx <= currentIndex;
                    const iconName = customStepIcons[idx] || step.icon;

                    return (
                        <div 
                            key={step.status} 
                            className="relative z-10 flex flex-col items-center gap-2 group"
                        >
                            {/* Edit icon button */}
                            {isAuthorized && (
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setEditingStepIndex(editingStepIndex === idx ? null : idx); }}
                                    className="absolute -top-3 -right-2 size-6 rounded-full bg-card border border-border text-muted-foreground hover:text-amber-500 hover:border-amber-500/50 flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 shadow-md z-30"
                                    title="Editar icono de este paso"
                                >
                                    <span className="material-symbols-outlined text-[12px]">edit</span>
                                </button>
                            )}

                            <button 
                                type="button"
                                onClick={() => handleStepClick(step.status)}
                                className="flex flex-col items-center gap-2 cursor-pointer focus:outline-none select-none touch-manipulation active:scale-95 transition-transform"
                            >
                                <div 
                                    className={`size-11 rounded-full flex items-center justify-center transition-all duration-300 border-2 ${
                                        isCurrent ? 'bg-amber-500 border-amber-400 text-black scale-110 shadow-[0_0_20px_rgba(245,158,11,0.4)]' :
                                        isActive ? 'bg-background border-amber-500 text-amber-500 hover:border-amber-400' :
                                            'bg-background border-border text-muted-foreground/30 hover:border-zinc-500/50'
                                    }`}
                                >
                                    <span className="material-symbols-outlined text-[20px]">{iconName}</span>
                                </div>
                                <span className={`text-[9px] font-black uppercase tracking-widest transition-colors ${
                                    isActive ? 'text-foreground font-black' : 'text-muted-foreground'
                                }`}>{step.label}</span>
                            </button>
                        </div>
                    );
                })}
            </div>

            {/* Icon Picker Popover */}
            {editingStepIndex !== null && (
                <div className="mb-8 p-4 bg-muted/60 border border-border rounded-2xl animate-in fade-in zoom-in-95">
                    <div className="flex justify-between items-center mb-3">
                        <span className="text-[10px] font-black uppercase tracking-widest text-foreground">
                            Seleccionar icono para "{REPAIR_STEPS[editingStepIndex].label}":
                        </span>
                        <button onClick={() => setEditingStepIndex(null)} className="text-muted-foreground hover:text-foreground">
                            <span className="material-symbols-outlined text-sm">close</span>
                        </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {AVAILABLE_ICONS.map(icon => (
                            <button
                                key={icon}
                                type="button"
                                onClick={() => handleSelectIcon(icon)}
                                className="size-9 rounded-xl bg-card border border-border flex items-center justify-center hover:bg-amber-500 hover:text-black transition-all text-foreground shadow-sm"
                            >
                                <span className="material-symbols-outlined text-[18px]">{icon}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* Technical Diagnosis */}
                <div className="space-y-4">
                    <label className="text-muted-foreground text-[10px] font-black uppercase tracking-widest flex items-center gap-2 transition-colors">
                        <span className="material-symbols-outlined text-[16px]">biotech</span>
                        Diagnóstico Técnico
                    </label>
                    <textarea
                        value={diagnosis}
                        onChange={(e) => setDiagnosis(e.target.value)}
                        placeholder="Describe el estado de la pieza y el trabajo requerido..."
                        className="w-full min-h-[120px] bg-input border border-border rounded-2xl p-4 text-sm text-foreground placeholder-muted-foreground focus:border-amber-500/30 dark:focus:border-amber-500/50 outline-none transition-all resize-none shadow-inner"
                    />
                </div>

                {/* Parts & Resources */}
                <div className="space-y-4">
                    <label className="text-muted-foreground text-[10px] font-black uppercase tracking-widest flex items-center gap-2 transition-colors">
                        <span className="material-symbols-outlined text-[16px]">inventory_2</span>
                        Insumos y Repuestos
                    </label>
                    <textarea
                        value={partsNeeded}
                        onChange={(e) => setPartsNeeded(e.target.value)}
                        placeholder="Gemas a reponer, soldaduras, cierres..."
                        className="w-full min-h-[120px] bg-input border border-border rounded-2xl p-4 text-sm text-foreground placeholder-muted-foreground focus:border-amber-500/30 dark:focus:border-amber-500/50 outline-none transition-all resize-none shadow-inner"
                    />
                </div>
            </div>

            <footer className="mt-10 flex items-center justify-between gap-6 pt-8 border-t border-border transition-colors">
                <div className="flex items-center gap-4">
                    <button
                        onClick={handleSaveSpecs}
                        disabled={isSaving}
                        className="px-6 py-3 bg-secondary hover:bg-secondary-hover text-secondary-foreground rounded-xl text-[10px] font-black uppercase tracking-widest transition-all disabled:opacity-50 shadow-sm"
                    >
                        {isSaving ? 'Guardando...' : 'Guardar Datos Técnicos'}
                    </button>

                    {!isDesigner && currentStatus !== OrderStatus.REPAIR_COMPLETED && currentStatus !== OrderStatus.DELIVERED && currentStatus !== OrderStatus.RETURNED && (
                        <button
                            disabled={isCompleting}
                            onClick={async () => {
                                if (isCompleting) return;
                                setIsCompleting(true);
                                try { await onUpdateStatus({ status: OrderStatus.REPAIR_COMPLETED }); }
                                finally { setIsCompleting(false); }
                            }}
                            className="px-6 py-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 hover:bg-emerald-500/20 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-sm disabled:opacity-50"
                        >
                            {isCompleting ? 'Marcando…' : 'Marcar como Terminado'}
                        </button>
                    )}
                </div>

                {actionPortalTarget && currentIndex < REPAIR_STEPS.length - 1 && REPAIR_STEPS[currentIndex + 1].status !== OrderStatus.RETURNED && createPortal(
                    <button
                        onClick={handleNextStatus}
                        className="flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-black shadow-md shadow-amber-500/20 transition-all hover:bg-amber-400 active:scale-95 cursor-pointer"
                    >
                        <span>Avanzar a: {REPAIR_STEPS[currentIndex + 1].label}</span>
                        <span className="material-symbols-outlined text-[18px]">trending_flat</span>
                    </button>,
                    actionPortalTarget,
                )}
            </footer>
        </section>
    );
};
