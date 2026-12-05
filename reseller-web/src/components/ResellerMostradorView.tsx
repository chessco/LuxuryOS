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
  status: string;
  totalAmount?: number | string;
  total?: number | string;
  createdAt: string;
  payments?: Array<{ method?: string; amount?: number | string }>;
}

const formatMxn = (val: number): string =>
  new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(val);

export const ResellerMostradorView: React.FC<{ operatorName: string }> = ({ operatorName }) => {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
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
        api.get('/commerce/products'),
        api.get('/commerce/sales'),
      ]);
      const list: ProductItem[] = Array.isArray(prodRes.data) ? prodRes.data : [];
      setProducts(list.filter((p) => p.status !== 'ARCHIVED' && p.status !== 'INACTIVE'));
      setSales(Array.isArray(salesRes.data) ? salesRes.data : []);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo cargar el catálogo de mostrador.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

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
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.response?.data?.message || 'No se pudo completar el cobro en mostrador.' });
    } finally {
      setSubmitting(false);
    }
  };

  const changeDue = paymentMethod === 'EFECTIVO' && cashReceived ? Math.max(0, Number(cashReceived) - total) : 0;

  return (
    <section className="cared-pos-shell" aria-label="Mostrador Touch Cared">
      <div className="cared-pos-banner">
        <div>
          <strong>Mostrador Touch Cared Joyería</strong>
          <span>Operador: {operatorName}</span>
        </div>
        <div className="cared-pos-banner-actions">
          <button type="button" className="cared-btn-outline" onClick={() => setShowCutModal(true)}>
            Corte Diario ({formatMxn(dailyCut.totalDay)})
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`cared-feedback ${feedback.type === 'ok' ? 'ok' : 'err'}`}>{feedback.text}</div>
      )}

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
