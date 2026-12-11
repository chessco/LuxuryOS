# CARED-LTY-001 — Loyalty & Rewards Management v2.0.0

## 1. Reglas de Negocio Implementadas

### Economía de Puntos (Porcentaje Directo)
- **Equivalencia base**: Configurable vía `LoyaltyProgram.pointValueMxn` (inicial: `$1.00 MXN`).
- **Fórmula con precisión decimal (`Prisma.Decimal`)**:
  - `rewardAmount = eligibleAmount × rewardRatePercent / 100`
  - `earnedPoints = floor(rewardAmount / pointValueMxn)`
- **Método compatible (`accrualMethod`)**:
  - `PERCENTAGE`: Acumulación por porcentaje directo según la membresía vigente.
  - `SPEND_BLOCK`: Conservado para programas históricos/otros tenants que aún operen por bloque fijo (`$20 MXN`).

### Membresías Iniciales Editables
| Membresía | Gasto acumulado mínimo | Recompensa | Identidad visual |
|---|---:|---:|---|
| **Silver** | `$0 MXN` | `5%` | Fondo gris claro, texto gris oscuro, icono diamante |
| **Gold** | `$30,000 MXN` | `10%` | Fondo dorado claro, texto dorado oscuro, icono diamante |
| **Black Diamond** | `$75,000 MXN` | `15%` | Fondo negro, texto dorado, icono corona/VIP |

- Los niveles se administran dinámicamente (agregar, editar, desactivar, reordenar) y nunca se eliminan físicamente cuando existen referencias previas (`isActive = false`).

### Reglas de Acumulación, Canje y Reversión
1. **Acumulación**: Solo sobre ventas `PAID` con `creditedAmount <= 0` e `isActive = true`.
2. **Importe elegible**: Excluye automáticamente el importe cubierto por puntos canjeados (`totalAmount = originalTotalAmount - redemption.discount`).
3. **Evaluación de membresía**: Se toma el nivel vigente **antes** de la compra para calcular los puntos; luego se actualiza `lifetimeSpend` y `currentTierName` para **compras posteriores**.
4. **Titular único por cliente**: `LoyaltyAccount` soporta `clientId` único por `(tenantId, programId, clientId)` (con respaldo por `resellerId` cuando una venta no tiene cliente asociado).
5. **Idempotencia y concurrencia**: `eventKey` único por `(tenantId, programId, eventKey)` y bloqueo optimista por `version` + `pointsBalance >= points`.
6. **Reversión en cancelaciones/devoluciones pagadas (`reverseSaleInTx`)**:
   - Revierte los puntos ganados de forma total o proporcional (`LoyaltyLedgerType.REVERSAL`).
   - **Política de saldo no negativo**: Si el cliente ya había canjeado parte de los puntos generados por la venta devuelta, el saldo se deduce hasta `0` (nunca negativo) y el déficit (`shortfall`) queda auditado en `CommerceAuditLog` (`LOYALTY_REVERSAL_SHORTFALL`).

---

## 2. Reporte de Compatibilidad, Impacto Histórico y Riesgos

- **Programas existentes**: La migración `20261211120000_upgrade_loyalty_percentage_engine` mantiene `accrualMethod = 'SPEND_BLOCK'` como default en DB para no alterar programas existentes de otros tenants hasta que un administrador guarde su nueva configuración en `/pos/loyalty`.
- **Cuentas con membresías anteriores (`Bronce`, `Plata`, `Oro`, `Diamante`)**:
  - **Impacto**: Las cuentas existentes conservan intactos sus `pointsBalance`, `lifetimePoints`, `lifetimeSpend`, `currentTierName` y sus `LoyaltyLedgerEntry` históricos.
  - **Propuesta de transición**: Al guardar los nuevos niveles (`Silver`, `Gold`, `Black Diamond`) desde `/pos/loyalty`, los niveles anteriores quedan marcados `isActive = false` (sin borrado físico) y las cuentas se re-evaluarán de acuerdo con su `lifetimeSpend` acumulado al registrar su próxima compra (o mediante script controlado tras aprobación comercial).
- **Comisiones, Promociones, Inventario y Taller**: Intactos. `priceResellerLines` no fue modificado.

---

## 3. Instrucciones de Rollback

1. **Rollback de aplicación**: Revertir el commit de código en `main` (`git revert <commit>`).
2. **Rollback de base de datos (no destructivo)**:
   - Dado que la migración `20261211120000_upgrade_loyalty_percentage_engine` es **100% aditiva**, el código anterior puede seguir operando sin necesidad de eliminar columnas ni perder datos.
   - Si se desea desactivar temporalmente el programa en producción sin rollback de código: desmarcar **Programa activo** en `/pos/loyalty` o ejecutar `UPDATE LoyaltyProgram SET isActive = false WHERE name = '40 Aniversario';`.
