const ORDER_KEY_STEP = 1024;
const ORDER_KEY_WIDTH = 12;

function decodeOrderKey(orderKey: string) {
  return Number.parseInt(orderKey, 10);
}

function encodeOrderKey(value: number) {
  return value.toString().padStart(ORDER_KEY_WIDTH, "0");
}

export function getOrderKeyBetween(
  previousOrderKey: string | null,
  nextOrderKey: string | null
) {
  if (!previousOrderKey && !nextOrderKey) {
    return encodeOrderKey(ORDER_KEY_STEP);
  }

  if (!previousOrderKey && nextOrderKey) {
    const nextValue = decodeOrderKey(nextOrderKey);
    const candidate = Math.floor(nextValue / 2);

    if (candidate <= 0 || candidate === nextValue) {
      return null;
    }

    return encodeOrderKey(candidate);
  }

  if (previousOrderKey && !nextOrderKey) {
    return encodeOrderKey(decodeOrderKey(previousOrderKey) + ORDER_KEY_STEP);
  }

  const previousValue = decodeOrderKey(previousOrderKey ?? "");
  const nextValue = decodeOrderKey(nextOrderKey ?? "");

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
    orderKey: encodeOrderKey((index + 1) * ORDER_KEY_STEP)
  }));
}
