import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    DEFAULT_PRINTERS_CONFIG,
    loadPrintersConfigFromServer,
    PrinterConnectionType,
    PrinterPaperSize,
    PrinterProfile,
    PrintersConfig,
    readLocalPrintersConfig,
    savePrintersConfigToServer,
} from '../utils/printersConfig';

const EMPTY_FORM: Omit<PrinterProfile, 'id'> = {
    name: '',
    connectionType: 'AIRPRINT',
    paperSize: '62mm',
    ipAddress: '',
    port: 9100,
    columns: 32,
    isDefault: false,
};

const PrintersSettings: React.FC = () => {
    const [config, setConfig] = useState<PrintersConfig>(() => readLocalPrintersConfig());
    const [editingId, setEditingId] = useState<string | null>(null);
    const [isAdding, setIsAdding] = useState(false);
    const [form, setForm] = useState<Omit<PrinterProfile, 'id'>>(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    useEffect(() => {
        let mounted = true;
        loadPrintersConfigFromServer().then((loaded) => {
            if (mounted) setConfig(loaded);
        });
        return () => {
            mounted = false;
        };
    }, []);

    const persistConfig = async (next: PrintersConfig, successText = 'Configuración de impresoras guardada.') => {
        setSaving(true);
        setFeedback(null);
        try {
            const saved = await savePrintersConfigToServer(next);
            setConfig(saved);
            setFeedback({ type: 'ok', text: successText });
        } catch (err: any) {
            setFeedback({
                type: 'err',
                text: err?.response?.data?.message || 'No se pudo guardar la configuración en el servidor.',
            });
        } finally {
            setSaving(false);
        }
    };

    const startAdd = () => {
        setEditingId(null);
        setForm({ ...EMPTY_FORM });
        setIsAdding(true);
    };

    const startEdit = (printer: PrinterProfile) => {
        setIsAdding(false);
        setEditingId(printer.id);
        setForm({
            name: printer.name,
            connectionType: printer.connectionType,
            paperSize: printer.paperSize,
            ipAddress: printer.ipAddress || '',
            port: printer.port || 9100,
            columns: printer.columns || 32,
            isDefault: Boolean(printer.isDefault),
        });
    };

    const cancelEdit = () => {
        setIsAdding(false);
        setEditingId(null);
        setForm(EMPTY_FORM);
    };

    const handleSavePrinter = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedName = form.name.trim();
        if (!trimmedName) return;

        let nextPrinters: PrinterProfile[];
        if (editingId) {
            nextPrinters = config.printers.map((p) =>
                p.id === editingId
                    ? {
                          ...p,
                          name: trimmedName,
                          connectionType: form.connectionType,
                          paperSize: form.paperSize,
                          ipAddress: form.connectionType === 'IP_TCP' ? (form.ipAddress || '').trim() : '',
                          port: form.connectionType === 'IP_TCP' ? Number(form.port) || 9100 : 9100,
                          columns: Number(form.columns) || (form.paperSize === '80mm' ? 42 : 32),
                      }
                    : p,
            );
        } else {
            const id = `printer-${Date.now()}`;
            nextPrinters = [
                ...config.printers,
                {
                    id,
                    name: trimmedName,
                    connectionType: form.connectionType,
                    paperSize: form.paperSize,
                    ipAddress: form.connectionType === 'IP_TCP' ? (form.ipAddress || '').trim() : '',
                    port: form.connectionType === 'IP_TCP' ? Number(form.port) || 9100 : 9100,
                    columns: Number(form.columns) || (form.paperSize === '80mm' ? 42 : 32),
                    isDefault: config.printers.length === 0,
                },
            ];
        }

        await persistConfig(
            { ...config, printers: nextPrinters },
            editingId ? 'Impresora actualizada.' : 'Impresora agregada.',
        );
        cancelEdit();
    };

    const handleSetDefault = async (id: string) => {
        const nextPrinters = config.printers.map((p) => ({
            ...p,
            isDefault: p.id === id,
        }));
        await persistConfig({ ...config, printers: nextPrinters }, 'Impresora predeterminada actualizada.');
    };

    const handleDeletePrinter = async (id: string) => {
        if (config.printers.length <= 1) return;
        const remaining = config.printers.filter((p) => p.id !== id);
        if (!remaining.some((p) => p.isDefault) && remaining[0]) {
            remaining[0] = { ...remaining[0], isDefault: true };
        }
        const nextStations = { ...config.stations };
        if (nextStations.workshopLabelPrinterId === id) nextStations.workshopLabelPrinterId = remaining[0]?.id || '';
        if (nextStations.posTicketPrinterId === id) nextStations.posTicketPrinterId = '';
        if (nextStations.kioskTicketPrinterId === id) nextStations.kioskTicketPrinterId = '';
        await persistConfig({ ...config, printers: remaining, stations: nextStations }, 'Impresora eliminada.');
    };

    return (
        <div className="flex-1 flex flex-col max-w-4xl mx-auto w-full pb-10 space-y-6">
            <header className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Link
                        to="/settings"
                        className="p-2 -ml-2 rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    >
                        <span className="material-symbols-outlined">arrow_back</span>
                    </Link>
                    <div>
                        <h1 className="text-foreground text-2xl sm:text-3xl font-black tracking-tight font-display">
                            Impresoras
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                            Configura tus impresoras inalámbricas (AirPrint) o térmicas de red sin afectar la impresión actual.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={startAdd}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-black uppercase tracking-wider shadow-sm hover:opacity-90 transition-all cursor-pointer"
                >
                    <span className="material-symbols-outlined text-[18px]">add</span>
                    <span>Agregar impresora</span>
                </button>
            </header>

            {feedback && (
                <div
                    className={`rounded-2xl border px-4 py-3 text-xs font-bold ${
                        feedback.type === 'ok'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    }`}
                >
                    {feedback.text}
                </div>
            )}

            {/* Lista de impresoras */}
            <section className="rounded-3xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-sm">
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-primary">print</span>
                    <h2 className="text-sm font-black uppercase tracking-wider text-foreground">
                        Impresoras configuradas
                    </h2>
                </div>

                <div className="space-y-3">
                    {config.printers.map((printer) => (
                        <div
                            key={printer.id}
                            className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                                printer.isDefault
                                    ? 'border-primary/60 bg-primary/5'
                                    : 'border-border bg-background/60'
                            }`}
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="size-10 rounded-xl bg-muted border border-border flex items-center justify-center shrink-0">
                                    <span className="material-symbols-outlined text-[20px] text-foreground">
                                        {printer.connectionType === 'IP_TCP' ? 'wifi' : 'print'}
                                    </span>
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-sm font-black text-foreground truncate">
                                            {printer.name}
                                        </span>
                                        {printer.isDefault && (
                                            <span className="px-2 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-black uppercase tracking-wider">
                                                Predeterminada
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-0.5">
                                        {printer.connectionType === 'IP_TCP'
                                            ? `Red (IP/TCP) · ${printer.ipAddress || 'Sin IP'}:${printer.port || 9100}`
                                            : 'AirPrint / Sistema (Inalámbrico iPad/iPhone y Chrome)'}{' '}
                                        · {printer.paperSize} · {printer.columns || 32} columnas
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                                {!printer.isDefault && (
                                    <button
                                        type="button"
                                        onClick={() => void handleSetDefault(printer.id)}
                                        title="Marcar como predeterminada"
                                        className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                    >
                                        <span className="material-symbols-outlined text-[18px]">star</span>
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => startEdit(printer)}
                                    title="Editar impresora"
                                    className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                >
                                    <span className="material-symbols-outlined text-[18px]">edit</span>
                                </button>
                                {config.printers.length > 1 && (
                                    <button
                                        type="button"
                                        onClick={() => void handleDeletePrinter(printer.id)}
                                        title="Eliminar impresora"
                                        className="p-2 rounded-xl hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 transition-colors cursor-pointer"
                                    >
                                        <span className="material-symbols-outlined text-[18px]">delete</span>
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>

                {(isAdding || editingId) && (
                    <form
                        onSubmit={handleSavePrinter}
                        className="mt-4 rounded-2xl border border-border bg-muted/30 p-4 sm:p-5 space-y-4"
                    >
                        <h3 className="text-xs font-black uppercase tracking-wider text-foreground">
                            {editingId ? 'Editar impresora' : 'Nueva impresora'}
                        </h3>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-foreground">Nombre de la impresora *</label>
                                <input
                                    type="text"
                                    required
                                    value={form.name}
                                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                                    placeholder="Ej. Brother QL-810W Taller"
                                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-foreground">Tipo de conexión</label>
                                <select
                                    value={form.connectionType}
                                    onChange={(e) =>
                                        setForm((f) => ({
                                            ...f,
                                            connectionType: e.target.value as PrinterConnectionType,
                                        }))
                                    }
                                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                                >
                                    <option value="AIRPRINT">AirPrint / Sistema (Inalámbrico iPad/iPhone)</option>
                                    <option value="IP_TCP">Red (IP/TCP · requiere puente local)</option>
                                </select>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-foreground">Ancho / Formato de papel</label>
                                <select
                                    value={form.paperSize}
                                    onChange={(e) =>
                                        setForm((f) => ({
                                            ...f,
                                            paperSize: e.target.value as PrinterPaperSize,
                                            columns: e.target.value === '80mm' ? 42 : 32,
                                        }))
                                    }
                                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                                >
                                    <option value="62mm">62 mm — Etiqueta Brother QL (Actual)</option>
                                    <option value="80mm">80 mm — Ticket térmico estándar</option>
                                    <option value="58mm">58 mm — Ticket térmico compacto</option>
                                </select>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-foreground">Columnas imprimibles</label>
                                <input
                                    type="number"
                                    min={24}
                                    max={64}
                                    value={form.columns || 32}
                                    onChange={(e) => setForm((f) => ({ ...f, columns: Number(e.target.value) || 32 }))}
                                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                                />
                            </div>

                            {form.connectionType === 'IP_TCP' && (
                                <>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-foreground">Dirección IP *</label>
                                        <input
                                            type="text"
                                            required
                                            value={form.ipAddress || ''}
                                            onChange={(e) => setForm((f) => ({ ...f, ipAddress: e.target.value }))}
                                            placeholder="192.168.100.71"
                                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-foreground">Puerto</label>
                                        <input
                                            type="number"
                                            min={1}
                                            max={65535}
                                            value={form.port || 9100}
                                            onChange={(e) => setForm((f) => ({ ...f, port: Number(e.target.value) || 9100 }))}
                                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                                        />
                                    </div>
                                </>
                            )}
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                            <button
                                type="submit"
                                disabled={saving}
                                className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-black uppercase tracking-wider shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                            >
                                {editingId ? 'Actualizar' : 'Guardar impresora'}
                            </button>
                            <button
                                type="button"
                                onClick={cancelEdit}
                                className="px-4 py-2.5 rounded-xl border border-border bg-background text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                                Cancelar
                            </button>
                        </div>
                    </form>
                )}

                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-foreground">
                    <strong>Modo AirPrint activo por defecto:</strong> En iPad y iPhone se conserva intacta la impresión inalámbrica actual de etiquetas de 62 mm (Brother QL-810W) sin requerir puente local ni cable USB.
                </div>
            </section>

            {/* Impresora por estación */}
            <section className="rounded-3xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-sm">
                <div>
                    <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-[20px] text-primary">tune</span>
                        <h2 className="text-sm font-black uppercase tracking-wider text-foreground">
                            Impresora por estación
                        </h2>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                        Elige qué impresora y formato utiliza cada módulo. Déjalo en predeterminada para usar la configuración actual.
                    </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold text-foreground">Etiquetas de taller (62 mm)</label>
                        <select
                            value={config.stations.workshopLabelPrinterId}
                            onChange={(e) =>
                                setConfig((c) => ({
                                    ...c,
                                    stations: { ...c.stations, workshopLabelPrinterId: e.target.value },
                                }))
                            }
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                        >
                            <option value="">Impresora predeterminada</option>
                            {config.printers.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-bold text-foreground">Tickets de Caja POS / Mostrador</label>
                        <select
                            value={config.stations.posTicketPrinterId}
                            onChange={(e) =>
                                setConfig((c) => ({
                                    ...c,
                                    stations: { ...c.stations, posTicketPrinterId: e.target.value },
                                }))
                            }
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                        >
                            <option value="">Impresora predeterminada</option>
                            {config.printers.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-bold text-foreground">Tickets de Kiosco</label>
                        <select
                            value={config.stations.kioskTicketPrinterId}
                            onChange={(e) =>
                                setConfig((c) => ({
                                    ...c,
                                    stations: { ...c.stations, kioskTicketPrinterId: e.target.value },
                                }))
                            }
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                        >
                            <option value="">Impresora predeterminada</option>
                            {config.printers.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border/60">
                    <label className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-background/60 px-4 py-3 cursor-pointer">
                        <div>
                            <span className="block text-xs font-bold text-foreground">
                                Abrir etiqueta automáticamente al crear orden
                            </span>
                            <span className="block text-[11px] text-muted-foreground">
                                Mantiene el comportamiento actual al guardar pedidos de taller.
                            </span>
                        </div>
                        <input
                            type="checkbox"
                            checked={config.options.autoOpenLabelModalOnOrderCreate}
                            onChange={(e) =>
                                setConfig((c) => ({
                                    ...c,
                                    options: { ...c.options, autoOpenLabelModalOnOrderCreate: e.target.checked },
                                }))
                            }
                            className="size-4 accent-primary"
                        />
                    </label>

                    <div className="rounded-2xl border border-border bg-background/60 px-4 py-3 flex items-center justify-between gap-3">
                        <div>
                            <span className="block text-xs font-bold text-foreground">Copias por defecto</span>
                            <span className="block text-[11px] text-muted-foreground">Etiquetas sugeridas (1–5)</span>
                        </div>
                        <input
                            type="number"
                            min={1}
                            max={5}
                            value={config.options.defaultLabelCopies}
                            onChange={(e) =>
                                setConfig((c) => ({
                                    ...c,
                                    options: {
                                        ...c.options,
                                        defaultLabelCopies: Math.min(5, Math.max(1, Number(e.target.value) || 1)),
                                    },
                                }))
                            }
                            className="w-20 rounded-xl border border-border bg-background px-3 py-1.5 text-sm font-bold text-center text-foreground outline-none focus:border-primary"
                        />
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                        type="button"
                        onClick={() => void persistConfig(DEFAULT_PRINTERS_CONFIG, 'Configuración restablecida a valores predeterminados.')}
                        disabled={saving}
                        className="text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                        Restablecer predeterminados
                    </button>
                    <button
                        type="button"
                        onClick={() => void persistConfig(config)}
                        disabled={saving}
                        className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-black uppercase tracking-wider shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                        {saving ? 'Guardando...' : 'Guardar preferencias'}
                    </button>
                </div>
            </section>
        </div>
    );
};

export default PrintersSettings;
