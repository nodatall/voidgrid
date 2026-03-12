const ORDER_KEY_STEP = 1024;
const ORDER_KEY_WIDTH = 12;

function decodeOrderKey(orderKey: string) {
  if (!/^\d+$/.test(orderKey)) {
    return null;
  }

  const value = Number.parseInt(orderKey, 10);

  if (!Number.isSafeInteger(value) || value <= 0) {
    return null;
  }

  return value;
}

function encodeOrderKey(value: number) {
  return value.toString().padStart(ORDER_KEY_WIDTH, "0");
}

function isSafeOrderKeyValue(value: number) {
  return Number.isSafeInteger(value) && value > 0;
}

export function getRebalancedOrderKey(index: number) {
  return encodeOrderKey((index + 1) * ORDER_KEY_STEP);
}

export function buildTemporaryOrderKey(id: string, index: number) {
  return `tmp-${String(index + 1).padStart(4, "0")}-${id}`;
}

export function getOrderKeyBetween(
  previousOrderKey: string | null,
  nextOrderKey: string | null
) {
  if (!previousOrderKey && !nextOrderKey) {
    return getRebalancedOrderKey(0);
  }

  if (!previousOrderKey && nextOrderKey) {
    const nextValue = decodeOrderKey(nextOrderKey);

    if (nextValue === null) {
      return null;
    }

    const candidate = Math.floor(nextValue / 2);

    if (!isSafeOrderKeyValue(candidate) || candidate === nextValue) {
      return null;
    }

    return encodeOrderKey(candidate);
  }

  if (previousOrderKey && !nextOrderKey) {
    const previousValue = decodeOrderKey(previousOrderKey);

    if (previousValue === null) {
      return null;
    }

    const candidate = previousValue + ORDER_KEY_STEP;

    if (!isSafeOrderKeyValue(candidate)) {
      return null;
    }

    return encodeOrderKey(candidate);
  }

  const previousValue = decodeOrderKey(previousOrderKey ?? "");
  const nextValue = decodeOrderKey(nextOrderKey ?? "");

  if (previousValue === null || nextValue === null) {
    return null;
  }

  if (previousValue >= nextValue) {
    return null;
  }

  const candidate = Math.floor((previousValue + nextValue) / 2);

  if (candidate <= previousValue || candidate >= nextValue) {
    return null;
  }

  return encodeOrderKey(candidate);
}

export function rebalanceOrderKeys<T extends { id: string }>(items: T[]) {
  return items.map((item, index) => ({
    id: item.id,
    orderKey: getRebalancedOrderKey(index)
  }));
}
