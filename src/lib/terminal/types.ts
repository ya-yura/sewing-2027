export type Operator = {
  scope: string; shared: boolean; code: string; expiresAt: number;
};

export type Closed = { by: string; time: string };
export type Task = {
  operationKey: string; name: string; amount: string; done?: Closed;
};
export type Card = {
  code: string; model: string; color: string; size: string; qty: number; tasks: Task[];
};
export type Scan = {
  clientEventId: string; qrToken: string; operationKeys: string[];
};
export type Pending = Scan & { scope: string; queuedAt: number };
export type Payment = { name: string; amount: string; detail: string };
export type Period = {
  label: string; total: string; bundles: Payment[]; adjustments: Payment[];
};
