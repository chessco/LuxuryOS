import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, resolveMediaUrl } from '../services/api';

interface ProductItem {
  id: string;
  sku: string;
  name: string;
  category?: string | null;
  imageUrl?: string | null;
  unitPrice: number | string;
  stockOnHand?: number;
  availableQty?: number;
  availableQuantity?: number;
  status?: string;
}

interface TicketLine {
  product: ProductItem;
  quantity: number;
  customUnitPrice?: number;
}

interface SaleRecord {
  id: string;
  handoffCode?: string;
  resellerName?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  salesChannel?: string;
  status: string;
  totalAmount?: number | string;
  total?: number | string;
  paidAmount?: number | string;
  balanceDue?: number | string;
  expiresAt?: string | null;
  createdAt: string;
  items?: Array<{
    id: string;
    skuSnapshot?: string;
    nameSnapshot?: string;
    quantity: number;
    unitPrice?: number | string;
    lineTotal?: number | string;
  }>;
  payments?: Array<{ method?: string; amount?: number | string }>;
}

const formatMxn = (val: number): string =>
  new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(val);

export const ResellerMostradorView: React.FC<{
  operatorName: string;
  initialOrderCode?: string | null;
  onOpenQrScanner?: () => void;
  onSaleSettled?: () => void;
}> = ({ operatorName, initialOrderCode, onOpenQrScanner, onSaleSettled }) => {
  const [mostradorMode, setMostradorMode] = useState<'reseller_orders' | 'direct_sale'>('reseller_orders');
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [resellerOrderQuery, setResellerOrderQuery] = useState('');
  const [selectedResellerOrderId, setSelectedResellerOrderId] = useState<string | null>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [ticket, setTicket] = useState<TicketLine[]>([]);
  const [promoCode, setPromoCode] = useState('');
  const [discountPct, setDiscountPct] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'TARJETA' | 'EFECTIVO' | 'TRANSFERENCIA'>('EFECTIVO');
  const [cashReceived, setCashReceived] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientWhatsapp, setClientWhatsapp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showCutModal, setShowCutModal] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, salesRes] = await Promise.all([
        api.get('/commerce/products').catch(() => api.get('/commerce/catalog')),
        api.get('/commerce/sales'),
      ]);
      const rawProducts = Array.isArray(prodRes.data)
        ? prodRes.data
        : Array.isArray(prodRes.data?.items)
          ? prodRes.data.items
          : [];
      const list: ProductItem[] = rawProducts;
      setProducts(list.filter((p) => p.status !== 'ARCHIVED' && p.status !== 'INACTIVE'));
      setSales(Array.isArray(salesRes.data) ? salesRes.data : []);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo cargar el mostrador.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const code = (initialOrderCode || '').trim();
    if (!code) return;
    setMostradorMode('reseller_orders');
    setResellerOrderQuery(code);
    const upper = code.toUpperCase();
    const match = sales.find(
      (s) =>
        s.salesChannel === 'RESELLER_POS' &&
        s.status === 'PENDING_PAYMENT' &&
        (String(s.handoffCode || '').toUpperCase() === upper || s.id.toUpperCase() === upper),
    );
    if (match) {
      setSelectedResellerOrderId(match.id);
      setFeedback({ type: 'ok', text: `Orden ${match.handoffCode || code} cargada desde QR.` });
    } else if (!loading) {
      setFeedback({
        type: 'err',
        text: `No se encontró una orden pendiente de cobro con el código "${code}".`,
      });
    }
  }, [initialOrderCode, sales, loading]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      const c = (p.category || '').trim();
      if (c) set.add(c);
    });
    return ['Todas', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'es'))];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const catOk = selectedCategory === 'Todas' || (p.category || '').trim() === selectedCategory;
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [products, search, selectedCategory]);

  const addToTicket = (product: ProductItem) => {
    setTicket((prev) => {
      const idx = prev.findIndex((l) => l.product.id === product.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setTicket((prev) =>
      prev
        .map((l) => (l.product.id === productId ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  };

  const subtotal = useMemo(
    () => ticket.reduce((acc, l) => acc + Number(l.customUnitPrice ?? l.product.unitPrice ?? 0) * l.quantity, 0),
    [ticket]
  );
  const discountAmount = Math.round(subtotal * (discountPct / 100) * 100) / 100;
  const total = Math.max(0, subtotal - discountAmount);
  const totalPieces = ticket.reduce((acc, l) => acc + l.quantity, 0);

  const dailyCut = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const paidToday = sales.filter(
      (s) => String(s.status).toUpperCase() === 'PAID' && String(s.createdAt || '').slice(0, 10) === today
    );
    let totalDay = 0;
    let tarjeta = 0;
    let efectivo = 0;
    let transferencia = 0;
    for (const s of paidToday) {
      const amt = Number(s.totalAmount ?? s.total ?? 0);
      totalDay += amt;
      const pays = Array.isArray(s.payments) && s.payments.length > 0 ? s.payments : null;
      if (pays) {
        for (const p of pays) {
          const m = String(p.method || '').toUpperCase();
          const pAmt = Number(p.amount || 0);
          if (m.includes('TARJETA') || m.includes('CLIP')) tarjeta += pAmt;
          else if (m.includes('TRANS') || m.includes('SPEI')) transferencia += pAmt;
          else efectivo += pAmt;
        }
      } else {
        efectivo += amt;
      }
    }
    return { count: paidToday.length, totalDay, tarjeta, efectivo, transferencia };
  }, [sales]);

  const handleCheckout = async () => {
    if (ticket.length === 0) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const saleRes = await api.post(
        '/commerce/sales',
        {
          items: ticket.map((l) => ({
            productId: l.product.id,
            quantity: l.quantity,
          })),
          notes: [
            'Mostrador Touch Cared',
            promoCode.trim() ? `Promo: ${promoCode.trim().toUpperCase()}` : '',
            discountPct > 0 ? `Descuento ${discountPct}%` : '',
            clientName.trim() ? `Cliente: ${clientName.trim()}` : '',
            clientWhatsapp.trim() ? `WA: ${clientWhatsapp.trim()}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
        },
        { headers: { 'Idempotency-Key': `mostrador-${Date.now()}` } }
      );
      const saleId = saleRes.data?.id;
      const saleTotal = Number(saleRes.data?.totalAmount ?? saleRes.data?.total ?? total);
      if (saleId) {
        await api.post(
          `/commerce/sales/${saleId}/settle`,
          {
            payments: [{ method: paymentMethod, amount: saleTotal }],
          },
          { headers: { 'Idempotency-Key': `mostrador-settle-${saleId}` } }
        );
      }
      setTicket([]);
      setPromoCode('');
      setDiscountPct(0);
      setCashReceived('');
      setClientName('');
      setClientWhatsapp('');
      setFeedback({ type: 'ok', text: `Cobro registrado por ${formatMxn(saleTotal)} (${paymentMethod}).` });
      await loadData();
      onSaleSettled?.();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo completar el cobro en mostrador.' });
    } finally {
      setSubmitting(false);
    }
  };

  const pendingResellerOrders = useMemo(() => {
    const q = resellerOrderQuery.trim().toLowerCase();
    return sales
      .filter((s) => s.salesChannel === 'RESELLER_POS' && s.status === 'PENDING_PAYMENT')
      .filter((s) => {
        if (!q) return true;
        const itemsText = (s.items || []).map((i) => `${i.skuSnapshot || ''} ${i.nameSnapshot || ''}`).join(' ');
        const blob = `${s.handoffCode || ''} ${s.resellerName || ''} ${s.customerName || ''} ${s.customerPhone || ''} ${itemsText}`.toLowerCase();
        return blob.includes(q);
      });
  }, [sales, resellerOrderQuery]);

  const selectedResellerOrder = useMemo(
    () => pendingResellerOrders.find((o) => o.id === selectedResellerOrderId) || pendingResellerOrders[0] || null,
    [pendingResellerOrders, selectedResellerOrderId],
  );

  const selectedOrderBalance = useMemo(() => {
    if (!selectedResellerOrder) return 0;
    const balance = Number(selectedResellerOrder.balanceDue ?? selectedResellerOrder.totalAmount ?? selectedResellerOrder.total ?? 0);
    return Number.isFinite(balance) ? Math.max(0, balance) : 0;
  }, [selectedResellerOrder]);

  const handleSettleResellerOrder = async () => {
    if (!selectedResellerOrder || selectedOrderBalance <= 0) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `mostrador-reseller-${selectedResellerOrder.id}-${Date.now()}`;
      await api.post(
        `/commerce/sales/${selectedResellerOrder.id}/settle`,
        {
          payments: [
            {
              method: paymentMethod,
              amount: selectedOrderBalance,
              ...(paymentReference.trim() ? { reference: paymentReference.trim() } : {}),
            },
          ],
        },
        { headers: { 'Idempotency-Key': idempotencyKey } },
      );
      setPaymentReference('');
      setCashReceived('');
      setSelectedResellerOrderId(null);
      setFeedback({
        type: 'ok',
        text: `Venta completada · Folio ${selectedResellerOrder.handoffCode || selectedResellerOrder.id} cobrado por ${formatMxn(selectedOrderBalance)} (${paymentMethod}).`,
      });
      await loadData();
      onSaleSettled?.();
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.response?.data?.message || 'No se pudo completar el cobro de la orden.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const changeDue = paymentMethod === 'EFECTIVO' && cashReceived ? Math.max(0, Number(cashReceived) - total) : 0;
  const orderChangeDue =
    paymentMethod === 'EFECTIVO' && cashReceived ? Math.max(0, Number(cashReceived) - selectedOrderBalance) : 0;

  return (
    <section className="cared-pos-shell" aria-label="Mostrador">
      <div className="cared-pos-banner">
        <div>
          <strong>Mostrador · Cobro y Ventas</strong>
          <span>Operador: {operatorName}</span>
        </div>
        <div className="cared-pos-banner-actions">
          <button
            type="button"
            className={`cared-btn-pill ${mostradorMode === 'reseller_orders' ? 'active' : ''}`}
            onClick={() => setMostradorMode('reseller_orders')}
          >
            Órdenes de revendedores ({pendingResellerOrders.length})
          </button>
          <button
            type="button"
            className={`cared-btn-pill ${mostradorMode === 'direct_sale' ? 'active' : ''}`}
            onClick={() => setMostradorMode('direct_sale')}
          >
            Venta directa
          </button>
          <button type="button" className="cared-btn-outline" onClick={() => void loadData()} disabled={loading}>
            Actualizar
          </button>
          <button type="button" className="cared-btn-outline" onClick={() => setShowCutModal(true)}>
            Corte Diario ({formatMxn(dailyCut.totalDay)})
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`cared-feedback ${feedback.type === 'ok' ? 'ok' : 'err'}`}>{feedback.text}</div>
      )}

      {mostradorMode === 'reseller_orders' ? (
        <div className="cared-mostrador-grid">
          <div className="cared-mostrador-catalog">
            <div
              className="cared-mostrador-filters"
              style={{ display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', gap: 8, alignItems: 'center' }}
            >
              <input
                type="search"
                value={resellerOrderQuery}
                onChange={(e) => setResellerOrderQuery(e.target.value)}
                placeholder="Buscar por folio (REV1-001), revendedor, cliente o teléfono..."
                className="cared-input"
                style={{ flex: 1, minWidth: 0 }}
              />
              {onOpenQrScanner && (
                <button
                  type="button"
                  className="cared-btn-pill active"
                  style={{ flexShrink: 0 }}
                  onClick={onOpenQrScanner}
                >
                  Escanear QR
                </button>
              )}
            </div>

            {loading ? (
              <p className="empty-state">Cargando órdenes pendientes de revendedores…</p>
            ) : pendingResellerOrders.length === 0 ? (
              <div className="order-drawer-empty">
                <span className="material-symbols-outlined" aria-hidden="true">receipt_long</span>
                <p>No hay órdenes de revendedores pendientes de cobro.</p>
              </div>
            ) : (
              <div className="notion-table-wrap">
                <table className="notion-orders-table">
                  <thead>
                    <tr>
                      <th>Folio</th>
                      <th>Revendedor / Cliente</th>
                      <th>Piezas</th>
                      <th className="num">Por cobrar</th>
                      <th>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingResellerOrders.map((order) => {
                      const isSelected = selectedResellerOrder?.id === order.id;
                      const balance = Number(order.balanceDue ?? order.totalAmount ?? order.total ?? 0);
                      const firstItem = order.items?.[0];
                      return (
                        <tr
                          key={order.id}
                          style={isSelected ? { background: 'color-mix(in srgb, var(--primary) 14%, transparent)' } : undefined}
                        >
                          <td>
                            <code className="notion-folio">{order.handoffCode || order.id.slice(0, 8)}</code>
                          </td>
                          <td>
                            <div className="notion-client-cell">
                              <strong>{order.customerName || 'Sin cliente'}</strong>
                              <small>
                                {order.resellerName ? `Rev: ${order.resellerName}` : 'Revendedor'}
                                {order.customerPhone ? ` · ${order.customerPhone}` : ''}
                              </small>
                            </div>
                          </td>
                          <td>
                            <div className="notion-items-cell">
                              <span>
                                {firstItem
                                  ? `${firstItem.quantity} × ${firstItem.nameSnapshot || firstItem.skuSnapshot}`
                                  : 'Sin artículos'}
                              </span>
                              {(order.items?.length || 0) > 1 && (
                                <small>+{(order.items?.length || 0) - 1} más</small>
                              )}
                            </div>
                          </td>
                          <td className="num notion-total-cell">{formatMxn(balance)}</td>
                          <td>
                            <button
                              type="button"
                              className="cared-btn-action-sm"
                              onClick={() => {
                                setSelectedResellerOrderId(order.id);
                                setCashReceived('');
                              }}
                            >
                              {isSelected ? 'Seleccionada' : 'Cobrar'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <aside className="cared-mostrador-ticket">
            <div className="cared-ticket-header">
              <div>
                <h3>Cobrar orden</h3>
                <small>
                  {selectedResellerOrder
                    ? `Folio ${selectedResellerOrder.handoffCode || selectedResellerOrder.id}`
                    : 'Selecciona una orden pendiente'}
                </small>
              </div>
            </div>

            {!selectedResellerOrder ? (
              <p className="cared-muted-center">
                Selecciona una orden de revendedor de la lista para completar la venta y recibir el pago.
              </p>
            ) : (
              <>
                <div className="cared-ticket-section">
                  <div className="notion-client-cell">
                    <strong>Cliente: {selectedResellerOrder.customerName || 'Sin especificar'}</strong>
                    {selectedResellerOrder.customerPhone && <small>Tel: {selectedResellerOrder.customerPhone}</small>}
                    {selectedResellerOrder.resellerName && <small>Revendedor: {selectedResellerOrder.resellerName}</small>}
                  </div>
                </div>

                <div className="cared-ticket-lines">
                  {(selectedResellerOrder.items || []).map((item) => (
                    <div key={item.id} className="cared-ticket-line">
                      <div>
                        <strong>{item.nameSnapshot || item.skuSnapshot}</strong>
                        <small>{item.skuSnapshot} · {item.quantity} pza(s)</small>
                      </div>
                      <strong>{formatMxn(Number(item.lineTotal ?? Number(item.unitPrice || 0) * item.quantity))}</strong>
                    </div>
                  ))}
                </div>

                <div className="cared-ticket-section">
                  <span className="cared-section-label">Método de pago</span>
                  <div className="cared-btn-group-3">
                    {([
                      { id: 'TARJETA', label: 'Tarjeta / Pinpad' },
                      { id: 'EFECTIVO', label: 'Efectivo' },
                      { id: 'TRANSFERENCIA', label: 'SPEI' },
                    ] as const).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        className={`cared-toggle-btn ${paymentMethod === m.id ? 'active' : ''}`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {paymentMethod === 'EFECTIVO' ? (
                  <div className="cared-ticket-section">
                    <label className="cared-section-label">Efectivo recibido (MXN)</label>
                    <input
                      type="number"
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      placeholder={String(selectedOrderBalance)}
                      className="cared-input"
                    />
                    {orderChangeDue > 0 && <small className="cared-change-hint">Cambio: {formatMxn(orderChangeDue)}</small>}
                  </div>
                ) : (
                  <div className="cared-ticket-section">
                    <input
                      type="text"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder="Referencia / últimos 4 dígitos (opcional)"
                      className="cared-input"
                    />
                  </div>
                )}

                <div className="cared-ticket-totals">
                  <div className="total">
                    <span>Total a cobrar</span>
                    <strong>{formatMxn(selectedOrderBalance)}</strong>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={submitting || selectedOrderBalance <= 0}
                  onClick={() => void handleSettleResellerOrder()}
                  className="cared-btn-primary-full"
                >
                  {submitting
                    ? 'Registrando cobro…'
                    : `Completar venta y recibir pago (${formatMxn(selectedOrderBalance)})`}
                </button>
              </>
            )}
          </aside>
        </div>
      ) : (
      <div className="cared-mostrador-grid">
        {/* Left catalog */}
        <div className="cared-mostrador-catalog">
          <div className="cared-mostrador-filters">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar pieza, categoría o SKU..."
              className="cared-input"
            />
            <div className="cared-chip-row">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`cared-chip ${selectedCategory === cat ? 'active' : ''}`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <p className="empty-state">Cargando catálogo de mostrador…</p>
          ) : (
            <div className="cared-mostrador-cards">
              {filteredProducts.map((p) => {
                const stock = Number(p.stockOnHand ?? p.availableQty ?? p.availableQuantity ?? 0);
                const price = Number(p.unitPrice || 0);
                const img = resolveMediaUrl(p.imageUrl);
                return (
                  <article key={p.id} className="cared-pos-card">
                    <div className="cared-pos-card-media">
                      {img ? <img src={img} alt={p.name} /> : <span>{p.sku}</span>}
                    </div>
                    <div className="cared-pos-card-body">
                      <small>{p.category || 'Joyería'} · Stock: {stock}</small>
                      <h4>{p.name}</h4>
                      <div className="cared-pos-card-footer">
                        <strong>{formatMxn(price)}</strong>
                        <button
                          type="button"
                          disabled={stock <= 0}
                          onClick={() => addToTicket(p)}
                          className="cared-btn-dark-sm"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right ticket */}
        <aside className="cared-mostrador-ticket">
          <div className="cared-ticket-header">
            <div>
              <h3>Ticket actual</h3>
              <small>{totalPieces} pieza(s) en cobro</small>
            </div>
            {ticket.length > 0 && (
              <button type="button" className="cared-link-btn" onClick={() => setTicket([])}>
                Limpiar
              </button>
            )}
          </div>

          <div className="cared-ticket-lines">
            {ticket.length === 0 ? (
              <p className="cared-muted-center">Selecciona piezas del catálogo para iniciar el cobro.</p>
            ) : (
              ticket.map((l) => (
                <div key={l.product.id} className="cared-ticket-line">
                  <div>
                    <strong>{l.product.name}</strong>
                    <small>{l.product.sku} · {formatMxn(Number(l.product.unitPrice || 0))}</small>
                  </div>
                  <div className="cared-qty-controls">
                    <button type="button" onClick={() => updateQty(l.product.id, -1)}>−</button>
                    <span>{l.quantity}</span>
                    <button type="button" onClick={() => updateQty(l.product.id, 1)}>+</button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="cared-ticket-section">
            <input
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              placeholder="CÓDIGO PROMO / VENDEDOR"
              className="cared-input"
            />
          </div>

          <div className="cared-ticket-section">
            <div className="cared-section-label">
              <span>Descuento rápido mostrador</span>
              <strong>{discountPct}%</strong>
            </div>
            <div className="cared-btn-group-4">
              {[0, 5, 10, 15].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setDiscountPct(pct)}
                  className={`cared-toggle-btn ${discountPct === pct ? 'active' : ''}`}
                >
                  {pct === 0 ? 'Sin desc.' : `-${pct}%`}
                </button>
              ))}
            </div>
          </div>

          <div className="cared-ticket-section">
            <span className="cared-section-label">Método de cobro</span>
            <div className="cared-btn-group-3">
              {([
                { id: 'TARJETA', label: 'Tarjeta / Pinpad' },
                { id: 'EFECTIVO', label: 'Efectivo' },
                { id: 'TRANSFERENCIA', label: 'SPEI' },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`cared-toggle-btn ${paymentMethod === m.id ? 'active' : ''}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {paymentMethod === 'EFECTIVO' && (
            <div className="cared-ticket-section">
              <label className="cared-section-label">Efectivo recibido (MXN)</label>
              <input
                type="number"
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                placeholder={String(total)}
                className="cared-input"
              />
              <div className="cared-btn-group-4" style={{ marginTop: 6 }}>
                <button type="button" className="cared-toggle-btn" onClick={() => setCashReceived(String(total))}>Exacto</button>
                {[500, 1000, 2000].map((v) => (
                  <button key={v} type="button" className="cared-toggle-btn" onClick={() => setCashReceived(String(v))}>${v}</button>
                ))}
              </div>
              {changeDue > 0 && <small className="cared-change-hint">Cambio: {formatMxn(changeDue)}</small>}
            </div>
          )}

          <div className="cared-ticket-row-2">
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Cliente (opcional)"
              className="cared-input"
            />
            <input
              type="text"
              value={clientWhatsapp}
              onChange={(e) => setClientWhatsapp(e.target.value)}
              placeholder="WhatsApp recibo"
              className="cared-input"
            />
          </div>

          <div className="cared-ticket-totals">
            <div><span>Subtotal</span><span>{formatMxn(subtotal)}</span></div>
            {discountAmount > 0 && <div><span>Descuento</span><span>-{formatMxn(discountAmount)}</span></div>}
            <div className="total"><span>Total</span><strong>{formatMxn(total)}</strong></div>
          </div>

          <button
            type="button"
            disabled={submitting || ticket.length === 0}
            onClick={handleCheckout}
            className="cared-btn-primary-full"
          >
            {submitting ? 'Procesando...' : `Cobrar ${formatMxn(total)} (${paymentMethod})`}
          </button>
        </aside>
      </div>
      )}

      {showCutModal && (
        <div className="cared-modal-backdrop" onClick={() => setShowCutModal(false)}>
          <div className="cared-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cared-modal-head">
              <h3>Corte Diario de Mostrador</h3>
              <button type="button" onClick={() => setShowCutModal(false)}>✕</button>
            </div>
            <p className="cared-muted">Ventas liquidadas hoy ({dailyCut.count} ops.): <strong>{formatMxn(dailyCut.totalDay)}</strong></p>
            <div className="cared-cut-list">
              <div><span>Tarjeta / Pinpad</span><strong>{formatMxn(dailyCut.tarjeta)}</strong></div>
              <div><span>Efectivo</span><strong>{formatMxn(dailyCut.efectivo)}</strong></div>
              <div><span>Transferencia SPEI</span><strong>{formatMxn(dailyCut.transferencia)}</strong></div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
