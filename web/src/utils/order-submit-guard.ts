export type OrderSubmitOperation<T> = (idempotencyKey: string) => Promise<T>;

const createIdempotencyKey = () =>
    globalThis.crypto?.randomUUID?.() || `order-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Synchronous mutex for an order-creation attempt. The key lives for the
 * lifetime of the guard so an uncertain request can be replayed safely.
 */
export const createOrderSubmitGuard = (keyFactory: () => string = createIdempotencyKey) => {
    const idempotencyKey = keyFactory();
    let locked = false;

    return {
        isLocked: () => locked,
        run: async <T>(operation: OrderSubmitOperation<T>): Promise<T | undefined> => {
            if (locked) return undefined;
            locked = true;
            try {
                return await operation(idempotencyKey);
            } catch (error) {
                locked = false;
                throw error;
            }
        },
    };
};
