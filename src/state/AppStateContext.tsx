import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createInitialSeedData, type AppSeedData } from '../data';
import { createIdempotencyKey } from '../services';
import type {
  Allergen,
  AuditLogEntry,
  CampusContext,
  CartItem,
  ComplaintCategory,
  ComplaintPriority,
  ComplaintStatus,
  DemoSession,
  DietaryTag,
  FoodItem,
  NotificationType,
  Order,
  OrderStatus,
  PaymentMethod,
  PermissionCode,
  PickupSlot,
  Stall,
  Student,
  StudentPreferences,
  SystemSettings,
  ToastMessage,
  UserRole,
} from '../types';
import { demoPinDigest, formatCurrency, formatToken, isActiveOrderStatus } from '../utils';

const STORAGE_KEY = 'namma_canteen_demo_state_v1';

interface PersistedState extends AppSeedData {
  session: DemoSession;
  cart: CartItem[];
  selectedSlotId: string;
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  message: string;
  data?: T;
}

function loadInitialState(): PersistedState {
  const fallback = (): PersistedState => {
    const seed = createInitialSeedData();
    return {
      ...seed,
      session: { userId: seed.students[0].id, role: 'student', isAuthenticated: true },
      cart: [],
      selectedSlotId: seed.pickupSlots[2]?.id ?? seed.pickupSlots[0]?.id ?? '',
    };
  };

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback();
    const parsed = JSON.parse(raw) as Partial<PersistedState> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.menuItems) ||
      !Array.isArray(parsed.orders) ||
      !Array.isArray(parsed.payments) ||
      !Array.isArray(parsed.students) ||
      parsed.students.length === 0 ||
      !Array.isArray(parsed.staff) ||
      parsed.staff.length === 0 ||
      !Array.isArray(parsed.stalls) ||
      parsed.stalls.length === 0 ||
      !parsed.admin ||
      !parsed.canteen ||
      !parsed.wallets ||
      !parsed.session ||
      typeof parsed.session.role !== 'string'
    ) {
      return fallback();
    }
    const fb = fallback();
    return {
      ...fb,
      ...parsed,
      settings: { ...fb.settings, ...(parsed.settings ?? {}) },
      campusContext: { ...fb.campusContext, ...(parsed.campusContext ?? {}) },
    };
  } catch {
    return fallback();
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export interface AppStateContextValue extends PersistedState {
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (message: string, tone?: ToastMessage['tone']) => void;
  activeStudent: Student | null;
  activeActorLabel: string;
  cartItemCount: number;
  getUnreadNotificationCount: (role: UserRole) => number;
  isLunchCheckInValid: (student: Student | null) => boolean;
  getNextAllowedStatuses: (order: Order) => OrderStatus[];

  // Auth & session
  loginDemo: (email: string, password: string) => ActionResult<{ role: UserRole }>;
  loginAsRole: (role: UserRole, userId?: string) => void;
  registerStudent: (input: {
    name: string;
    email: string;
    rollNumber: string;
    department: string;
    password: string;
    pin: string;
  }) => ActionResult;
  logout: () => void;
  updateStudentProfile: (input: {
    name: string;
    department: string;
    dietaryPreferences: DietaryTag[];
    preferences: StudentPreferences;
  }) => ActionResult;

  // Context
  setCampusContext: (patch: Partial<CampusContext>) => void;
  setSelectedSlotId: (slotId: string) => void;

  // ID Card (FR-H01..H04)
  tapInCard: (pin: string) => ActionResult;
  freezeCard: () => ActionResult;
  unfreezeCard: (pin: string) => ActionResult;

  // Cart
  addToCart: (foodItemId: string, quantity?: number, notes?: string) => ActionResult;
  updateCartQty: (foodItemId: string, quantity: number) => void;
  updateCartNote: (foodItemId: string, notes: string) => void;
  removeFromCart: (foodItemId: string) => void;
  clearCart: () => void;
  reorderFromOrder: (orderId: string) => ActionResult;

  // Orders & checkout
  placeOrder: (input: {
    paymentMethod: 'wallet' | 'upi_demo' | 'cash_counter';
    pickupSlotId: string;
    idempotencyKey?: string;
  }) => ActionResult<{ order: Order }>;
  placeWalkInOrder: (input: {
    customerName: string;
    studentId?: string | null;
    items: Array<{ foodItemId: string; quantity: number; notes?: string }>;
    paymentMethod: 'cash_counter' | 'card_counter' | 'wallet';
    pickupSlotId?: string;
  }) => ActionResult<{ order: Order }>;
  advanceOrderStatus: (orderId: string, nextStatus: OrderStatus) => ActionResult;
  cancelOrder: (orderId: string, reasonCode: string, note?: string) => ActionResult;
  expireReadyOrder: (orderId: string, forceDemo: boolean) => ActionResult;
  verifyAndCollectToken: (
    tokenInput: string,
    recordCashIfPending?: boolean,
  ) => ActionResult<{ order?: Order; state: 'collected' | 'invalid' | 'already_used' | 'not_ready' | 'inactive' }>;

  // Wallet & payments
  topUpWallet: (amount: number) => ActionResult;
  adjustWallet: (studentId: string, delta: number, reason: string) => ActionResult;
  recordCounterPayment: (paymentId: string, method?: 'cash_counter' | 'card_counter') => ActionResult;

  // Menu & pricing
  toggleItemAvailability: (itemId: string) => ActionResult;
  saveMenuItem: (input: {
    id?: string;
    name: string;
    tamilName: string;
    description: string;
    stallId: string;
    categoryId: string;
    imageUrl: string;
    prepMinutes: number;
    isRestockEligible: boolean;
    requiresLunchCheckIn: boolean;
    dietaryTags: DietaryTag[];
    allergens: Allergen[];
    price?: number;
    stockCount?: number;
  }) => ActionResult;
  updateMenuItemPrice: (itemId: string, newPrice: number) => ActionResult;
  updateMenuItemStock: (itemId: string, deltaOrAbsolute: number, mode: 'add' | 'set', reason: string) => ActionResult;
  archiveMenuItem: (itemId: string) => ActionResult;

  // Stalls & slots
  saveStall: (stall: Omit<Stall, 'id' | 'canteenId' | 'popularityScore' | 'historicalDemandIndex'> & { id?: string }) => ActionResult;
  toggleStallActive: (stallId: string) => void;
  savePickupSlot: (slot: Omit<PickupSlot, 'id' | 'canteenId' | 'portionsBooked'> & { id?: string }) => ActionResult;
  toggleSlotActive: (slotId: string) => void;

  // Inventory & wastage
  addIngredient: (input: {
    name: string;
    unit: string;
    currentStock: number;
    minThreshold: number;
    supplier: string;
  }) => ActionResult;
  adjustIngredientStock: (ingredientId: string, delta: number, reason: string, type: 'delivery' | 'adjustment') => ActionResult;
  recordWastage: (foodItemId: string, portions: number, reason: string) => ActionResult;

  // Users & permissions
  toggleUserStatus: (role: 'student' | 'staff', userId: string) => ActionResult;
  addStaffMember: (input: { name: string; email: string; assignedStallIds: string[] }) => ActionResult;
  assignStaffStall: (staffId: string, stallId: string) => void;
  toggleStaffPermission: (staffId: string, code: PermissionCode) => ActionResult;

  // Complaints, feedback, notifications, announcements
  submitComplaint: (input: {
    category: ComplaintCategory;
    description: string;
    orderId?: string;
    stallId?: string;
  }) => ActionResult;
  updateComplaint: (
    complaintId: string,
    patch: { status: ComplaintStatus; priority: ComplaintPriority; resolution?: string; internalNote?: string; assigneeName?: string },
  ) => ActionResult;
  submitFeedback: (input: { orderId: string; rating: 1 | 2 | 3 | 4 | 5; comment: string }) => ActionResult;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: (role: UserRole) => void;
  publishAnnouncement: (input: { title: string; message: string; audience: 'all' | 'students' | 'staff' }) => ActionResult;

  // Settings
  updateSettings: (patch: Partial<SystemSettings>) => void;
  resetDemoData: () => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in constrained environments
    }
  }, [state]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message: string, tone: ToastMessage['tone'] = 'info') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const activeStudent = useMemo(
    () =>
      state.students.find((s) => s.id === state.session.userId) ??
      state.students[0] ??
      null,
    [state.session.userId, state.students],
  );

  const activeActorLabel = useMemo(() => {
    if (state.session.role === 'admin') return state.admin.name;
    if (state.session.role === 'staff') {
      return state.staff.find((s) => s.id === state.session.userId)?.name ?? state.staff[0]?.name ?? 'Staff';
    }
    return activeStudent?.name ?? 'Student';
  }, [activeStudent?.name, state.admin.name, state.session.role, state.session.userId, state.staff]);

  const cartItemCount = useMemo(
    () => state.cart.reduce((sum, item) => sum + item.quantity, 0),
    [state.cart],
  );

  const resolveActorLabel = (s: PersistedState): string => {
    if (s.session.role === 'admin') return s.admin.name;
    if (s.session.role === 'staff') {
      return s.staff.find((m) => m.id === s.session.userId)?.name ?? s.staff[0]?.name ?? 'Staff';
    }
    return s.students.find((m) => m.id === s.session.userId)?.name ?? s.students[0]?.name ?? 'Student';
  };

  const pushAudit = (
    prev: PersistedState,
    action: string,
    entity: string,
    entityId: string,
    details: Record<string, string | number | boolean | null>,
    actor?: { id: string; label: string },
  ): AuditLogEntry => ({
    id: makeId('aud'),
    actorId: actor?.id ?? prev.session.userId,
    actorLabel: actor?.label ?? resolveActorLabel(prev),
    action,
    entity,
    entityId,
    details,
    createdAt: new Date().toISOString(),
  });

  const makeNotification = (
    targetRole: UserRole | 'all',
    type: NotificationType,
    title: string,
    message: string,
    userId?: string,
  ) => ({
    id: makeId('not'),
    targetRole,
    userId,
    type,
    title,
    message,
    isRead: false,
    createdAt: new Date().toISOString(),
  });

  const getUnreadNotificationCount = useCallback(
    (role: UserRole) =>
      state.notifications.filter(
        (n) =>
          !n.isRead &&
          (n.targetRole === 'all' || n.targetRole === role) &&
          (!n.userId || (role === 'student' && n.userId === activeStudent?.id)),
      ).length,
    [activeStudent?.id, state.notifications],
  );

  const isLunchCheckInValid = useCallback(
    (student: Student | null) => {
      if (!student?.idCard.lastCheckInAt) return false;
      const diffHours = (Date.now() - new Date(student.idCard.lastCheckInAt).getTime()) / 3_600_000;
      return diffHours >= 0 && diffHours <= state.settings.lunchCheckInWindowHours;
    },
    [state.settings.lunchCheckInWindowHours],
  );

  const getNextAllowedStatuses = useCallback((order: Order): OrderStatus[] => {
    switch (order.status) {
      case 'received':
        return ['accepted'];
      case 'accepted': {
        const allRestock = order.items.length > 0 && order.items.every((i) => i.isRestockEligible);
        return allRestock ? ['preparing', 'ready'] : ['preparing'];
      }
      case 'preparing':
        return ['ready'];
      case 'ready':
        return ['collected'];
      default:
        return [];
    }
  }, []);

  const loginDemo = useCallback(
    (email: string, password: string): ActionResult<{ role: UserRole }> => {
      const normalized = email.trim().toLowerCase();
      if (!normalized || password.trim().length < 4) {
        return { ok: false, message: 'Enter your campus email and a password (at least 4 characters).' };
      }
      if (state.admin.email.toLowerCase() === normalized) {
        setState((prev) => ({
          ...prev,
          session: { userId: prev.admin.id, role: 'admin', isAuthenticated: true },
        }));
        notify(`Signed in as ${state.admin.name} (Admin demo).`, 'success');
        return { ok: true, message: 'Signed in as Admin.', data: { role: 'admin' } };
      }
      const staffMatch = state.staff.find((s) => s.email.toLowerCase() === normalized);
      if (staffMatch) {
        if (staffMatch.status !== 'active') {
          return { ok: false, message: 'This staff account is currently suspended or offboarded.' };
        }
        setState((prev) => ({
          ...prev,
          session: { userId: staffMatch.id, role: 'staff', isAuthenticated: true },
        }));
        notify(`Signed in as ${staffMatch.name} (Staff demo).`, 'success');
        return { ok: true, message: 'Signed in as Staff.', data: { role: 'staff' } };
      }
      const studentMatch = state.students.find((s) => s.email.toLowerCase() === normalized);
      if (studentMatch) {
        if (studentMatch.status !== 'active') {
          return { ok: false, message: 'This student account is currently suspended.' };
        }
        setState((prev) => ({
          ...prev,
          session: { userId: studentMatch.id, role: 'student', isAuthenticated: true },
          cart: [],
        }));
        notify(`Welcome back, ${studentMatch.name}.`, 'success');
        return { ok: true, message: 'Signed in as Student.', data: { role: 'student' } };
      }
      return { ok: false, message: 'No demonstration account matched that email. Try a quick-select demo account below.' };
    },
    [notify, state.admin, state.staff, state.students],
  );

  const loginAsRole = useCallback(
    (role: UserRole, userId?: string) => {
      setState((prev) => {
        if (role === 'admin') {
          return { ...prev, session: { userId: prev.admin.id, role: 'admin', isAuthenticated: true } };
        }
        if (role === 'staff') {
          const target = prev.staff.find((s) => s.id === userId) ?? prev.staff[0];
          return { ...prev, session: { userId: target.id, role: 'staff', isAuthenticated: true } };
        }
        const target = prev.students.find((s) => s.id === userId) ?? prev.students[0];
        const switchingStudent = prev.session.role === 'student' && prev.session.userId !== target.id;
        return {
          ...prev,
          session: { userId: target.id, role: 'student', isAuthenticated: true },
          cart: switchingStudent ? [] : prev.cart,
        };
      });
    },
    [],
  );

  const registerStudent: AppStateContextValue['registerStudent'] = useCallback(
    ({ name, email, rollNumber, department, password, pin }) => {
      const cleanEmail = email.trim().toLowerCase();
      if (name.trim().length < 2) return { ok: false, message: 'Enter your full name.' };
      if (!cleanEmail.includes('@')) return { ok: false, message: 'Enter a valid university email address.' };
      if (password.trim().length < 6) return { ok: false, message: 'Choose a password of at least 6 characters.' };
      if (!/^\d{4,6}$/.test(pin.trim())) return { ok: false, message: 'Card PIN must be 4 to 6 digits.' };
      if (state.students.some((s) => s.email.toLowerCase() === cleanEmail)) {
        return { ok: false, message: 'An account with this email already exists in the demo directory.' };
      }

      const id = makeId('stu');
      const cardUid = `NC-CARD-${Math.floor(2000 + Math.random() * 7900)}`;
      const nowIso = new Date().toISOString();
      const newStudent: Student = {
        id,
        name: name.trim(),
        email: cleanEmail,
        role: 'student',
        status: 'active',
        rollNumber: rollNumber.trim() || 'UG25B001',
        department: department.trim() || 'General Studies',
        dietaryPreferences: [],
        preferences: {
          spiceLevel: 'medium',
          defaultPaymentMethod: 'wallet',
          notifyOrderUpdates: true,
          notifyAnnouncements: true,
          notifyPromos: false,
        },
        idCard: {
          id: makeId('card'),
          studentId: id,
          cardUid,
          demoPinDigest: demoPinDigest(pin.trim()),
          isFrozen: false,
          lastCheckInAt: null,
          failedPinAttempts: 0,
          lockedUntil: null,
        },
        createdAt: nowIso,
      };

      setState((prev) => ({
        ...prev,
        students: [newStudent, ...prev.students],
        wallets: {
          ...prev.wallets,
          [id]: { studentId: id, balance: 250, maxBalance: prev.settings.maxWalletBalance, version: 1 },
        },
        walletTransactions: [
          {
            id: makeId('wt'),
            studentId: id,
            type: 'top_up',
            amount: 250,
            balanceAfter: 250,
            reference: 'WELCOME-DEMO',
            reason: 'Initial demonstration wallet balance',
            createdAt: nowIso,
          },
          ...prev.walletTransactions,
        ],
        session: { userId: id, role: 'student', isAuthenticated: true },
        cart: [],
        auditLogs: [
          pushAudit(prev, 'STUDENT_REGISTERED', 'student', id, { cardUid }, { id, label: newStudent.name }),
          ...prev.auditLogs,
        ],
      }));
      notify(`Account created with demo card ${cardUid}.`, 'success');
      return { ok: true, message: `Registered with card ${cardUid}.` };
    },
    [notify, state.students],
  );

  const logout = useCallback(() => {
    setState((prev) => ({
      ...prev,
      session: { ...prev.session, isAuthenticated: false },
      cart: [],
    }));
    notify('Signed out of the demonstration session.', 'info');
  }, [notify]);

  const updateStudentProfile: AppStateContextValue['updateStudentProfile'] = useCallback(
    (input) => {
      if (!activeStudent) return { ok: false, message: 'No active student profile.' };
      if (input.name.trim().length < 2) return { ok: false, message: 'Name cannot be empty.' };
      setState((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === activeStudent.id
            ? {
                ...s,
                name: input.name.trim(),
                department: input.department.trim(),
                dietaryPreferences: input.dietaryPreferences,
                preferences: input.preferences,
              }
            : s,
        ),
      }));
      notify('Profile preferences saved (demo).', 'success');
      return { ok: true, message: 'Profile saved.' };
    },
    [activeStudent, notify],
  );

  const setCampusContext = useCallback((patch: Partial<CampusContext>) => {
    setState((prev) => ({ ...prev, campusContext: { ...prev.campusContext, ...patch } }));
  }, []);

  const setSelectedSlotId = useCallback((slotId: string) => {
    setState((prev) => ({ ...prev, selectedSlotId: slotId }));
  }, []);

  const tapInCard = useCallback(
    (pin: string): ActionResult => {
      if (!activeStudent) return { ok: false, message: 'No active student.' };
      const card = activeStudent.idCard;
      if (card.isFrozen) return { ok: false, message: 'Your ID card is frozen. Unfreeze it with your PIN first.' };
      if (card.lockedUntil && new Date(card.lockedUntil).getTime() > Date.now()) {
        return { ok: false, message: 'Tap-in is temporarily locked for 10 minutes after 5 failed PIN attempts.' };
      }
      if (demoPinDigest(pin.trim()) !== card.demoPinDigest) {
        const nextAttempts = card.failedPinAttempts + 1;
        const lockedUntil = nextAttempts >= 5 ? new Date(Date.now() + 10 * 60_000).toISOString() : null;
        setState((prev) => ({
          ...prev,
          students: prev.students.map((s) =>
            s.id === activeStudent.id
              ? { ...s, idCard: { ...s.idCard, failedPinAttempts: lockedUntil ? 0 : nextAttempts, lockedUntil } }
              : s,
          ),
          auditLogs: [
            pushAudit(prev, 'CARD_PIN_FAILED', 'id_card', card.cardUid, { attempt: nextAttempts, locked: Boolean(lockedUntil) }),
            ...prev.auditLogs,
          ],
        }));
        const msg = lockedUntil
          ? '5 incorrect PINs entered. Tap-in blocked for 10 minutes.'
          : `Incorrect PIN (${nextAttempts}/5 attempts). Demo PIN is 1234.`;
        notify(msg, 'error');
        return { ok: false, message: msg };
      }

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === activeStudent.id
            ? { ...s, idCard: { ...s.idCard, lastCheckInAt: nowIso, failedPinAttempts: 0, lockedUntil: null } }
            : s,
        ),
        auditLogs: [
          pushAudit(prev, 'CARD_CHECK_IN', 'id_card', card.cardUid, { method: 'simulated_pin' }),
          ...prev.auditLogs,
        ],
      }));
      notify('Canteen tap-in recorded (valid for 3 hours).', 'success');
      return { ok: true, message: 'Tap-in recorded.' };
    },
    [activeStudent, notify],
  );

  const freezeCard = useCallback((): ActionResult => {
    if (!activeStudent) return { ok: false, message: 'No active student.' };
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === activeStudent.id ? { ...s, idCard: { ...s.idCard, isFrozen: true } } : s,
      ),
      auditLogs: [
        pushAudit(prev, 'CARD_FROZEN', 'id_card', activeStudent.idCard.cardUid, {}),
        ...prev.auditLogs,
      ],
    }));
    notify('ID card frozen. Tap-in and wallet payments are now blocked.', 'warning');
    return { ok: true, message: 'Card frozen.' };
  }, [activeStudent, notify]);

  const unfreezeCard = useCallback(
    (pin: string): ActionResult => {
      if (!activeStudent) return { ok: false, message: 'No active student.' };
      if (demoPinDigest(pin.trim()) !== activeStudent.idCard.demoPinDigest) {
        setState((prev) => ({
          ...prev,
          auditLogs: [
            pushAudit(prev, 'CARD_PIN_FAILED', 'id_card', activeStudent.idCard.cardUid, { action: 'unfreeze' }),
            ...prev.auditLogs,
          ],
        }));
        return { ok: false, message: 'Incorrect PIN. Unfreezing requires your 4–6 digit card PIN (demo: 1234).' };
      }
      setState((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === activeStudent.id
            ? { ...s, idCard: { ...s.idCard, isFrozen: false, failedPinAttempts: 0, lockedUntil: null } }
            : s,
        ),
        auditLogs: [
          pushAudit(prev, 'CARD_UNFROZEN', 'id_card', activeStudent.idCard.cardUid, {}),
          ...prev.auditLogs,
        ],
      }));
      notify('ID card unfrozen.', 'success');
      return { ok: true, message: 'Card unfrozen.' };
    },
    [activeStudent, notify],
  );

  const addToCart = useCallback(
    (foodItemId: string, quantity = 1, notes = ''): ActionResult => {
      const item = state.menuItems.find((m) => m.id === foodItemId && !m.isArchived);
      if (!item || !item.manualAvailable || item.stockCount <= 0) {
        notify('This item is currently unavailable.', 'error');
        return { ok: false, message: 'Item unavailable.' };
      }
      const existing = state.cart.find((c) => c.foodItemId === foodItemId);
      const nextQty = (existing?.quantity ?? 0) + quantity;
      if (nextQty > item.stockCount) {
        notify(`Only ${item.stockCount} portion(s) of ${item.name} left.`, 'warning');
        return { ok: false, message: `Only ${item.stockCount} left in stock.` };
      }
      setState((prev) => {
        const has = prev.cart.some((c) => c.foodItemId === foodItemId);
        return {
          ...prev,
          cart: has
            ? prev.cart.map((c) =>
                c.foodItemId === foodItemId
                  ? { ...c, quantity: c.quantity + quantity, notes: notes.trim() || c.notes }
                  : c,
              )
            : [...prev.cart, { foodItemId, quantity, notes: notes.trim() }],
        };
      });
      notify(`Added ${item.name} to cart.`, 'success');
      return { ok: true, message: 'Added to cart.' };
    },
    [notify, state.cart, state.menuItems],
  );

  const updateCartQty = useCallback((foodItemId: string, quantity: number) => {
    setState((prev) => ({
      ...prev,
      cart:
        quantity <= 0
          ? prev.cart.filter((c) => c.foodItemId !== foodItemId)
          : prev.cart.map((c) => (c.foodItemId === foodItemId ? { ...c, quantity } : c)),
    }));
  }, []);

  const updateCartNote = useCallback((foodItemId: string, notes: string) => {
    setState((prev) => ({
      ...prev,
      cart: prev.cart.map((c) => (c.foodItemId === foodItemId ? { ...c, notes } : c)),
    }));
  }, []);

  const removeFromCart = useCallback((foodItemId: string) => {
    setState((prev) => ({ ...prev, cart: prev.cart.filter((c) => c.foodItemId !== foodItemId) }));
  }, []);

  const clearCart = useCallback(() => {
    setState((prev) => ({ ...prev, cart: [] }));
  }, []);

  const reorderFromOrder = useCallback(
    (orderId: string): ActionResult => {
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, message: 'Order not found.' };
      const nextCart: CartItem[] = [];
      const skipped: string[] = [];
      for (const item of order.items) {
        const menu = state.menuItems.find((m) => m.id === item.foodItemId && !m.isArchived);
        if (menu && menu.manualAvailable && menu.stockCount >= item.quantity) {
          nextCart.push({ foodItemId: menu.id, quantity: item.quantity, notes: item.notes ?? '' });
        } else {
          skipped.push(item.nameSnapshot);
        }
      }
      if (nextCart.length === 0) {
        notify('None of the items from this order are currently available.', 'warning');
        return { ok: false, message: 'No available items to reorder.' };
      }
      setState((prev) => ({ ...prev, cart: nextCart }));
      const msg =
        skipped.length > 0
          ? `Added available items to cart. Skipped: ${skipped.join(', ')}.`
          : `Added ${nextCart.length} item(s) to cart.`;
      notify(msg, 'success');
      return { ok: true, message: msg };
    },
    [notify, state.menuItems, state.orders],
  );

  const placeOrder: AppStateContextValue['placeOrder'] = useCallback(
    ({ paymentMethod, pickupSlotId, idempotencyKey }) => {
      if (!activeStudent) return { ok: false, message: 'Sign in as a student to place an order.' };
      if (state.settings.isCanteenClosed) {
        return { ok: false, message: state.settings.closureNotice || 'Canteen is currently closed for pre-orders.' };
      }
      if (state.cart.length === 0) return { ok: false, message: 'Your cart is empty.' };

      const key = idempotencyKey || createIdempotencyKey('ord');
      const existingByKey = state.orders.find((o) => o.idempotencyKey === key);
      if (existingByKey) {
        return { ok: true, message: 'Order already placed (idempotency check).', data: { order: existingByKey } };
      }

      const activeCount = state.orders.filter(
        (o) => o.studentId === activeStudent.id && isActiveOrderStatus(o.status),
      ).length;
      if (activeCount >= 3) {
        return { ok: false, message: 'You already have 3 active orders (maximum allowed per BR-03).' };
      }

      if (state.nextTokenSequence > Math.min(999, state.settings.dailyTokenLimit)) {
        return { ok: false, message: 'Daily token limit has been reached for this canteen.' };
      }

      const resolved = state.cart.map((c) => ({
        cart: c,
        item: state.menuItems.find((m) => m.id === c.foodItemId && !m.isArchived),
      }));

      for (const entry of resolved) {
        if (!entry.item || !entry.item.manualAvailable) {
          return { ok: false, message: `${entry.item?.name ?? 'An item'} is no longer available.` };
        }
        if (entry.item.stockCount < entry.cart.quantity) {
          return { ok: false, message: `Only ${entry.item.stockCount} left of ${entry.item.name}.` };
        }
      }

      const needsLunchTapIn = resolved.some((r) => r.item?.requiresLunchCheckIn);
      if (needsLunchTapIn && !isLunchCheckInValid(activeStudent)) {
        return {
          ok: false,
          message: `Lunch items require a campus ID card tap-in within the last ${state.settings.lunchCheckInWindowHours} hours (BR-22).`,
        };
      }

      const subtotal = resolved.reduce((sum, r) => sum + (r.item?.price ?? 0) * r.cart.quantity, 0);
      const taxAmount = Math.round(subtotal * (state.settings.taxRatePercent / 100) * 100) / 100;
      const total = Math.round((subtotal + taxAmount) * 100) / 100;
      const wallet = state.wallets[activeStudent.id];

      if (paymentMethod === 'wallet') {
        if (activeStudent.idCard.isFrozen) {
          return { ok: false, message: 'Your ID card is frozen. Unfreeze it before paying by wallet.' };
        }
        if (!wallet || wallet.balance < total) {
          return { ok: false, message: 'Insufficient demo wallet balance. Top up or choose another method.' };
        }
      }

      const slot = state.pickupSlots.find((s) => s.id === pickupSlotId);
      const totalPortions = resolved.reduce((sum, r) => sum + r.cart.quantity, 0);
      if (slot && (!slot.isActive || slot.portionsBooked + totalPortions > slot.maxPortions)) {
        return { ok: false, message: 'Selected pickup slot does not have enough remaining capacity.' };
      }

      const nowIso = new Date().toISOString();
      const orderId = makeId('ord');
      const token = formatToken(state.canteen.code, state.nextTokenSequence);
      const primaryStallId = resolved[0].item?.stallId ?? state.stalls[0].id;
      const paymentStatus = paymentMethod === 'cash_counter' ? 'pending' : 'paid';

      const newOrder: Order = {
        id: orderId,
        token,
        canteenId: state.canteen.id,
        stallId: primaryStallId,
        studentId: activeStudent.id,
        studentName: activeStudent.name,
        pickupSlotId: slot?.id,
        pickupLabel: slot?.label ?? 'Counter pickup',
        status: 'received',
        paymentMethod,
        paymentStatus,
        subtotal,
        taxAmount,
        total,
        prepStarted: false,
        readyAt: null,
        expiryProcessed: false,
        idempotencyKey: key,
        onBehalf: false,
        items: resolved.map((r) => ({
          id: makeId('oi'),
          orderId,
          foodItemId: r.item!.id,
          nameSnapshot: r.item!.name,
          quantity: r.cart.quantity,
          unitPrice: r.item!.price,
          isRestockEligible: r.item!.isRestockEligible,
          notes: r.cart.notes || undefined,
        })),
        timeline: [{ status: 'received', at: nowIso, actorLabel: activeStudent.name }],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setState((prev) => {
        const nextMenu = prev.menuItems.map((m) => {
          const hit = prev.cart.find((c) => c.foodItemId === m.id);
          if (!hit) return m;
          const nextStock = Math.max(0, m.stockCount - hit.quantity);
          return { ...m, stockCount: nextStock, manualAvailable: nextStock > 0 ? m.manualAvailable : false };
        });

        const nextSlots = slot
          ? prev.pickupSlots.map((s) =>
              s.id === slot.id ? { ...s, portionsBooked: s.portionsBooked + totalPortions } : s,
            )
          : prev.pickupSlots;

        const nextWallets = { ...prev.wallets };
        const nextWalletTx = [...prev.walletTransactions];
        if (paymentMethod === 'wallet' && nextWallets[activeStudent.id]) {
          const nextBal = Math.round((nextWallets[activeStudent.id].balance - total) * 100) / 100;
          nextWallets[activeStudent.id] = {
            ...nextWallets[activeStudent.id],
            balance: nextBal,
            version: nextWallets[activeStudent.id].version + 1,
          };
          nextWalletTx.unshift({
            id: makeId('wt'),
            studentId: activeStudent.id,
            type: 'payment',
            amount: -total,
            balanceAfter: nextBal,
            reference: token,
            reason: 'Order payment (demo wallet)',
            idempotencyKey: key,
            createdAt: nowIso,
          });
        }

        const newMovements = newOrder.items.map((oi) => ({
          id: makeId('sm'),
          targetType: 'menu_item' as const,
          targetId: oi.foodItemId,
          targetName: oi.nameSnapshot,
          type: 'order_deduction' as const,
          delta: -oi.quantity,
          unit: 'portions',
          reason: `Order ${token} placed`,
          actorLabel: activeStudent.name,
          orderId,
          createdAt: nowIso,
        }));

        const lowAlerts = nextMenu
          .filter((m) => prev.cart.some((c) => c.foodItemId === m.id) && m.stockCount <= prev.settings.lowStockThreshold)
          .map((m) =>
            makeNotification(
              'staff',
              'stock',
              m.stockCount === 0 ? `Sold out: ${m.name}` : `Low stock: ${m.name} (${m.stockCount} left)`,
              `Updated automatically after token ${token}.`,
            ),
          );

        return {
          ...prev,
          menuItems: nextMenu,
          pickupSlots: nextSlots,
          orders: [newOrder, ...prev.orders],
          payments: [
            {
              id: makeId('pay'),
              orderId,
              tokenSnapshot: token,
              studentName: activeStudent.name,
              method: paymentMethod,
              amount: total,
              status: paymentStatus,
              reference:
                paymentMethod === 'wallet'
                  ? `WAL-DEMO-${token}`
                  : paymentMethod === 'upi_demo'
                    ? `UPI-DEMO-${Math.floor(1000 + Math.random() * 9000)}`
                    : `CASH-PEND-${token}`,
              isSimulated: true,
              note: paymentMethod === 'upi_demo' ? 'Demo UPI payment — no money moved' : undefined,
              createdAt: nowIso,
            },
            ...prev.payments,
          ],
          wallets: nextWallets,
          walletTransactions: nextWalletTx,
          stockMovements: [...newMovements, ...prev.stockMovements],
          notifications: [
            makeNotification('student', 'order', `Order ${token} placed`, `Your order (${formatCurrency(total)}) has been added to the demo queue.`, activeStudent.id),
            makeNotification('staff', 'order', `New order ${token}`, `${activeStudent.name} · ${totalPortions} item(s) · ${newOrder.pickupLabel}.`),
            ...lowAlerts,
            ...prev.notifications,
          ],
          auditLogs: [
            pushAudit(prev, 'ORDER_PLACED', 'order', token, { total, paymentMethod, onBehalf: false }),
            ...prev.auditLogs,
          ],
          cart: [],
          nextTokenSequence: prev.nextTokenSequence + 1,
        };
      });

      notify(`Order ${token} placed (demo).`, 'success');
      return { ok: true, message: `Token ${token} issued.`, data: { order: newOrder } };
    },
    [activeStudent, isLunchCheckInValid, notify, state],
  );

  const placeWalkInOrder: AppStateContextValue['placeWalkInOrder'] = useCallback(
    ({ customerName, studentId, items, paymentMethod, pickupSlotId }) => {
      if (items.length === 0) return { ok: false, message: 'Add at least one menu item.' };
      const labelName = customerName.trim() || 'Walk-in Guest';
      const resolved = items.map((i) => ({
        req: i,
        item: state.menuItems.find((m) => m.id === i.foodItemId && !m.isArchived),
      }));
      for (const r of resolved) {
        if (!r.item || !r.item.manualAvailable || r.item.stockCount < r.req.quantity) {
          return { ok: false, message: `${r.item?.name ?? 'Item'} has insufficient stock.` };
        }
      }
      const subtotal = resolved.reduce((s, r) => s + r.item!.price * r.req.quantity, 0);
      const total = subtotal;
      if (paymentMethod === 'wallet') {
        const wallet = studentId ? state.wallets[studentId] : undefined;
        if (!wallet || wallet.balance < total) {
          return { ok: false, message: 'Selected student has insufficient demo wallet balance.' };
        }
      }

      const nowIso = new Date().toISOString();
      const orderId = makeId('ord');
      const token = formatToken(state.canteen.code, state.nextTokenSequence);
      const slot = state.pickupSlots.find((s) => s.id === pickupSlotId);
      const newOrder: Order = {
        id: orderId,
        token,
        canteenId: state.canteen.id,
        stallId: resolved[0].item!.stallId,
        studentId: studentId ?? null,
        studentName: labelName,
        pickupSlotId: slot?.id,
        pickupLabel: slot?.label ?? 'Walk-in · Immediate',
        status: 'received',
        paymentMethod,
        paymentStatus: 'paid',
        subtotal,
        taxAmount: 0,
        total,
        prepStarted: false,
        readyAt: null,
        expiryProcessed: false,
        idempotencyKey: createIdempotencyKey('walkin'),
        onBehalf: true,
        items: resolved.map((r) => ({
          id: makeId('oi'),
          orderId,
          foodItemId: r.item!.id,
          nameSnapshot: r.item!.name,
          quantity: r.req.quantity,
          unitPrice: r.item!.price,
          isRestockEligible: r.item!.isRestockEligible,
          notes: r.req.notes,
        })),
        timeline: [{ status: 'received', at: nowIso, actorLabel: activeActorLabel, note: 'Walk-in order' }],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setState((prev) => {
        const nextWallets = { ...prev.wallets };
        const nextWalletTx = [...prev.walletTransactions];
        if (paymentMethod === 'wallet' && studentId && nextWallets[studentId]) {
          const nextBal = Math.round((nextWallets[studentId].balance - total) * 100) / 100;
          nextWallets[studentId] = { ...nextWallets[studentId], balance: nextBal };
          nextWalletTx.unshift({
            id: makeId('wt'),
            studentId,
            type: 'payment',
            amount: -total,
            balanceAfter: nextBal,
            reference: token,
            reason: 'Walk-in counter order (demo)',
            createdAt: nowIso,
          });
        }
        return {
          ...prev,
          menuItems: prev.menuItems.map((m) => {
            const hit = items.find((i) => i.foodItemId === m.id);
            if (!hit) return m;
            const nextStock = Math.max(0, m.stockCount - hit.quantity);
            return { ...m, stockCount: nextStock, manualAvailable: nextStock > 0 ? m.manualAvailable : false };
          }),
          orders: [newOrder, ...prev.orders],
          payments: [
            {
              id: makeId('pay'),
              orderId,
              tokenSnapshot: token,
              studentName: labelName,
              method: paymentMethod,
              amount: total,
              status: 'paid',
              reference: `WALKIN-${token}`,
              recordedBy: activeActorLabel,
              isSimulated: true,
              createdAt: nowIso,
            },
            ...prev.payments,
          ],
          wallets: nextWallets,
          walletTransactions: nextWalletTx,
          auditLogs: [
            pushAudit(prev, 'ORDER_PLACED', 'order', token, { total, paymentMethod, onBehalf: true }),
            ...prev.auditLogs,
          ],
          nextTokenSequence: prev.nextTokenSequence + 1,
        };
      });

      notify(`Walk-in token ${token} created.`, 'success');
      return { ok: true, message: `Walk-in token ${token} created.`, data: { order: newOrder } };
    },
    [activeActorLabel, notify, state],
  );

  const advanceOrderStatus = useCallback(
    (orderId: string, nextStatus: OrderStatus): ActionResult => {
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, message: 'Order not found.' };
      const allowed = getNextAllowedStatuses(order);
      if (!allowed.includes(nextStatus)) {
        return { ok: false, message: `Invalid status transition from ${order.status} to ${nextStatus}.` };
      }
      const nowIso = new Date().toISOString();
      const isDirectSnackReady = order.status === 'accepted' && nextStatus === 'ready';

      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: nextStatus,
                prepStarted: nextStatus === 'preparing' ? true : o.prepStarted,
                readyAt: nextStatus === 'ready' ? nowIso : o.readyAt,
                timeline: [
                  ...o.timeline,
                  {
                    status: nextStatus,
                    at: nowIso,
                    actorLabel: activeActorLabel,
                    note: isDirectSnackReady ? 'Packaged snack direct to Ready (prep_started = false)' : undefined,
                  },
                ],
                updatedAt: nowIso,
              }
            : o,
        ),
        notifications:
          order.studentId && (nextStatus === 'accepted' || nextStatus === 'ready' || nextStatus === 'collected')
            ? [
                makeNotification(
                  'student',
                  nextStatus === 'ready' ? 'pickup' : 'order',
                  nextStatus === 'ready'
                    ? `Order ${order.token} is ready for pickup`
                    : `Order ${order.token} ${nextStatus === 'accepted' ? 'confirmed' : 'collected'}`,
                  nextStatus === 'ready'
                    ? `Please collect within ${prev.settings.gracePeriodMinutes} minutes.`
                    : `Updated by ${activeActorLabel}.`,
                  order.studentId,
                ),
                ...prev.notifications,
              ]
            : prev.notifications,
        auditLogs: [
          pushAudit(prev, 'ORDER_STATUS_UPDATED', 'order', order.token, { from: order.status, to: nextStatus }),
          ...prev.auditLogs,
        ],
      }));
      notify(`${order.token} moved to ${nextStatus.replace('_', ' ')}.`, 'success');
      return { ok: true, message: 'Status updated.' };
    },
    [activeActorLabel, getNextAllowedStatuses, notify, state.orders],
  );

  const cancelOrder = useCallback(
    (orderId: string, reasonCode: string, note?: string): ActionResult => {
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, message: 'Order not found.' };
      if (!isActiveOrderStatus(order.status)) {
        return { ok: false, message: 'Only active orders can be cancelled.' };
      }
      if (state.session.role === 'student' && order.status !== 'received' && order.status !== 'accepted') {
        return { ok: false, message: 'Orders can only be cancelled by students before preparation starts (BR-04).' };
      }
      if (!reasonCode.trim()) return { ok: false, message: 'Please select a cancellation reason.' };

      const nowIso = new Date().toISOString();
      setState((prev) => {
        const nextWallets = { ...prev.wallets };
        const nextWalletTx = [...prev.walletTransactions];
        if (order.studentId && order.paymentMethod === 'wallet' && order.paymentStatus === 'paid' && nextWallets[order.studentId]) {
          const nextBal = Math.round((nextWallets[order.studentId].balance + order.total) * 100) / 100;
          nextWallets[order.studentId] = { ...nextWallets[order.studentId], balance: nextBal };
          nextWalletTx.unshift({
            id: makeId('wt'),
            studentId: order.studentId,
            type: 'refund',
            amount: order.total,
            balanceAfter: nextBal,
            reference: order.token,
            reason: `Cancellation refund (${reasonCode})`,
            createdAt: nowIso,
          });
        }

        const nextMenu = [...prev.menuItems];
        const nextWastage = [...prev.wastageRecords];
        const nextMovements = [...prev.stockMovements];

        for (const oi of order.items) {
          if (!order.prepStarted) {
            const idx = nextMenu.findIndex((m) => m.id === oi.foodItemId);
            if (idx >= 0) {
              nextMenu[idx] = { ...nextMenu[idx], stockCount: nextMenu[idx].stockCount + oi.quantity };
            }
            nextMovements.unshift({
              id: makeId('sm'),
              targetType: 'menu_item',
              targetId: oi.foodItemId,
              targetName: oi.nameSnapshot,
              type: 'restock',
              delta: oi.quantity,
              unit: 'portions',
              reason: `Cancelled ${order.token} before prep`,
              actorLabel: activeActorLabel,
              orderId,
              createdAt: nowIso,
            });
          } else {
            nextWastage.unshift({
              id: makeId('wst'),
              date: nowIso.slice(0, 10),
              foodItemId: oi.foodItemId,
              foodItemName: oi.nameSnapshot,
              portions: oi.quantity,
              estimatedCost: oi.unitPrice * oi.quantity,
              reason: `Cancelled ${order.token} after prep (${reasonCode})`,
              actorId: prev.session.userId,
              actorLabel: activeActorLabel,
              createdAt: nowIso,
            });
          }
        }

        return {
          ...prev,
          menuItems: nextMenu,
          wastageRecords: nextWastage,
          stockMovements: nextMovements,
          wallets: nextWallets,
          walletTransactions: nextWalletTx,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: 'cancelled',
                  paymentStatus: o.paymentMethod === 'wallet' && o.paymentStatus === 'paid' ? 'refunded' : o.paymentStatus,
                  cancelReasonCode: reasonCode,
                  cancelNote: note,
                  timeline: [...o.timeline, { status: 'cancelled', at: nowIso, actorLabel: activeActorLabel, note: reasonCode }],
                  updatedAt: nowIso,
                }
              : o,
          ),
          payments: prev.payments.map((p) =>
            p.orderId === orderId && p.status === 'paid' && p.method === 'wallet'
              ? { ...p, status: 'refunded', note: `Full refund on cancellation (${reasonCode})` }
              : p,
          ),
          notifications: order.studentId
            ? [
                makeNotification('student', 'order', `Order ${order.token} cancelled`, `Reason: ${reasonCode}.`, order.studentId),
                ...prev.notifications,
              ]
            : prev.notifications,
          auditLogs: [
            pushAudit(prev, 'ORDER_CANCELLED', 'order', order.token, { reasonCode, prepStarted: order.prepStarted }),
            ...prev.auditLogs,
          ],
        };
      });

      notify(`Order ${order.token} cancelled.`, 'warning');
      return { ok: true, message: 'Order cancelled.' };
    },
    [activeActorLabel, notify, state.orders, state.session.role],
  );

  const expireReadyOrder = useCallback(
    (orderId: string, forceDemo: boolean): ActionResult => {
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, message: 'Order not found.' };
      if (order.status !== 'ready' || order.expiryProcessed) {
        return { ok: false, message: 'Only un-expired Ready orders can be processed.' };
      }
      if (forceDemo && !state.settings.demoMode) {
        return { ok: false, message: 'Demo expiry override is disabled. Turn on Demo Mode in Admin Settings (FR-H08).' };
      }
      const elapsedMins = order.readyAt ? (Date.now() - new Date(order.readyAt).getTime()) / 60_000 : 0;
      if (!forceDemo && elapsedMins < state.settings.gracePeriodMinutes) {
        return {
          ok: false,
          message: `Grace period (${state.settings.gracePeriodMinutes} min) has not elapsed yet (${Math.floor(elapsedMins)} min).`,
        };
      }

      const nowIso = new Date().toISOString();
      const refundAmount = Math.round(order.total * 0.8 * 100) / 100;
      const retainedAmount = Math.round((order.total - refundAmount) * 100) / 100;

      setState((prev) => {
        const nextWallets = { ...prev.wallets };
        const nextWalletTx = [...prev.walletTransactions];
        const shouldRefundWallet =
          Boolean(order.studentId) &&
          order.paymentMethod === 'wallet' &&
          order.paymentStatus === 'paid' &&
          Boolean(order.studentId && nextWallets[order.studentId]);

        if (shouldRefundWallet && order.studentId) {
          const nextBal = Math.round((nextWallets[order.studentId].balance + refundAmount) * 100) / 100;
          nextWallets[order.studentId] = { ...nextWallets[order.studentId], balance: nextBal };
          nextWalletTx.unshift({
            id: makeId('wt'),
            studentId: order.studentId,
            type: 'refund',
            amount: refundAmount,
            balanceAfter: nextBal,
            reference: order.token,
            reason: `80% missed-pickup refund; ${formatCurrency(retainedAmount)} retained (FR-H07)`,
            createdAt: nowIso,
          });
        }

        const nextMenu = [...prev.menuItems];
        const nextWastage = [...prev.wastageRecords];
        const nextMovements = [...prev.stockMovements];
        let anyRestocked = false;

        for (const oi of order.items) {
          if (!order.prepStarted && oi.isRestockEligible) {
            anyRestocked = true;
            const idx = nextMenu.findIndex((m) => m.id === oi.foodItemId);
            if (idx >= 0) {
              nextMenu[idx] = { ...nextMenu[idx], stockCount: nextMenu[idx].stockCount + oi.quantity };
            }
            nextMovements.unshift({
              id: makeId('sm'),
              targetType: 'menu_item',
              targetId: oi.foodItemId,
              targetName: oi.nameSnapshot,
              type: 'restock',
              delta: oi.quantity,
              unit: 'portions',
              reason: `Expired unprepped snack ${order.token} returned (BR-20)`,
              actorLabel: activeActorLabel,
              orderId,
              createdAt: nowIso,
            });
          } else {
            nextWastage.unshift({
              id: makeId('wst'),
              date: nowIso.slice(0, 10),
              foodItemId: oi.foodItemId,
              foodItemName: oi.nameSnapshot,
              portions: oi.quantity,
              estimatedCost: oi.unitPrice * oi.quantity,
              reason: `Missed pickup ${order.token}`,
              actorId: prev.session.userId,
              actorLabel: activeActorLabel,
              createdAt: nowIso,
            });
          }
        }

        return {
          ...prev,
          menuItems: nextMenu,
          wastageRecords: nextWastage,
          stockMovements: nextMovements,
          wallets: nextWallets,
          walletTransactions: nextWalletTx,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: 'missed_pickup',
                  expiryProcessed: true,
                  paymentStatus: shouldRefundWallet ? 'refunded' : o.paymentStatus,
                  missedResolution: shouldRefundWallet ? 'refunded_80' : anyRestocked ? 'restocked' : 'wastage_logged',
                  timeline: [
                    ...o.timeline,
                    {
                      status: 'missed_pickup',
                      at: nowIso,
                      actorLabel: activeActorLabel,
                      note: shouldRefundWallet
                        ? `80% refunded (${formatCurrency(refundAmount)}), 20% retained`
                        : forceDemo
                          ? 'Expired via Demo Mode'
                          : 'Grace period expired',
                    },
                  ],
                  updatedAt: nowIso,
                }
              : o,
          ),
          payments: prev.payments.map((p) =>
            p.orderId === orderId && shouldRefundWallet
              ? { ...p, status: 'refunded', note: `${formatCurrency(refundAmount)} refunded (80%), ${formatCurrency(retainedAmount)} retained` }
              : p,
          ),
          notifications: order.studentId
            ? [
                makeNotification(
                  'student',
                  'pickup',
                  `Order ${order.token} marked missed pickup`,
                  shouldRefundWallet
                    ? `${formatCurrency(refundAmount)} (80%) returned to demo wallet. Contact support to appeal.`
                    : 'Not collected within the pickup window. Contact support if you need help.',
                  order.studentId,
                ),
                ...prev.notifications,
              ]
            : prev.notifications,
          auditLogs: [
            pushAudit(prev, 'ORDER_EXPIRED', 'order', order.token, { forceDemo, refundAmount, restocked: anyRestocked }),
            ...prev.auditLogs,
          ],
        };
      });

      notify(`Processed expiry for ${order.token}.`, 'warning');
      return { ok: true, message: `Order ${order.token} expired.` };
    },
    [activeActorLabel, notify, state.orders, state.settings.demoMode, state.settings.gracePeriodMinutes],
  );

  const verifyAndCollectToken: AppStateContextValue['verifyAndCollectToken'] = useCallback(
    (tokenInput, recordCashIfPending = false) => {
      const normalized = tokenInput.trim().toUpperCase();
      if (!normalized) {
        return { ok: false, message: 'Enter or scan a token number.', data: { state: 'invalid' } };
      }
      const order = state.orders.find((o) => o.token.toUpperCase() === normalized);
      if (!order) {
        return { ok: false, message: `Token ${normalized} was not found.`, data: { state: 'invalid' } };
      }
      if (order.status === 'collected') {
        return { ok: false, message: `Token ${order.token} was already collected.`, data: { order, state: 'already_used' } };
      }
      if (order.status === 'cancelled' || order.status === 'missed_pickup' || order.status === 'failed') {
        return { ok: false, message: `Token ${order.token} is ${order.status.replace('_', ' ')} and cannot be collected.`, data: { order, state: 'inactive' } };
      }
      if (order.status !== 'ready') {
        return { ok: false, message: `Token ${order.token} is currently "${order.status}", not Ready for Pickup yet.`, data: { order, state: 'not_ready' } };
      }

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: 'collected',
                paymentStatus: recordCashIfPending && o.paymentStatus === 'pending' ? 'paid' : o.paymentStatus,
                timeline: [...o.timeline, { status: 'collected', at: nowIso, actorLabel: activeActorLabel, note: 'Token verified (demo)' }],
                updatedAt: nowIso,
              }
            : o,
        ),
        payments:
          recordCashIfPending
            ? prev.payments.map((p) =>
                p.orderId === order.id && p.status === 'pending'
                  ? { ...p, status: 'paid', recordedBy: activeActorLabel }
                  : p,
              )
            : prev.payments,
        auditLogs: [
          pushAudit(prev, 'TOKEN_VERIFIED', 'order', order.token, { recordCashIfPending }),
          ...prev.auditLogs,
        ],
      }));
      notify(`Token ${order.token} verified and marked Collected.`, 'success');
      return { ok: true, message: `Token ${order.token} marked Collected.`, data: { order, state: 'collected' } };
    },
    [activeActorLabel, notify, state.orders],
  );

  const topUpWallet = useCallback(
    (amount: number): ActionResult => {
      if (!activeStudent) return { ok: false, message: 'No active student.' };
      if (!Number.isFinite(amount) || amount < 10) return { ok: false, message: 'Minimum demo top-up is ₹10.' };
      const wallet = state.wallets[activeStudent.id];
      const current = wallet?.balance ?? 0;
      if (current + amount > state.settings.maxWalletBalance) {
        return { ok: false, message: `Balance cannot exceed maximum cap of ${formatCurrency(state.settings.maxWalletBalance)} (FR-51).` };
      }
      const nextBal = Math.round((current + amount) * 100) / 100;
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        wallets: {
          ...prev.wallets,
          [activeStudent.id]: {
            studentId: activeStudent.id,
            balance: nextBal,
            maxBalance: prev.settings.maxWalletBalance,
            version: (prev.wallets[activeStudent.id]?.version ?? 0) + 1,
          },
        },
        walletTransactions: [
          {
            id: makeId('wt'),
            studentId: activeStudent.id,
            type: 'top_up',
            amount,
            balanceAfter: nextBal,
            reference: `TOPUP-DEMO-${Math.floor(100 + Math.random() * 899)}`,
            reason: 'Simulated wallet top-up (no real money moved)',
            createdAt: nowIso,
          },
          ...prev.walletTransactions,
        ],
        notifications: [
          makeNotification('student', 'payment', `Demo wallet topped up ${formatCurrency(amount)}`, `New demo balance: ${formatCurrency(nextBal)}.`, activeStudent.id),
          ...prev.notifications,
        ],
        auditLogs: [
          pushAudit(prev, 'WALLET_TOPUP_DEMO', 'wallet', activeStudent.id, { amount }),
          ...prev.auditLogs,
        ],
      }));
      notify(`Added ${formatCurrency(amount)} to demo wallet.`, 'success');
      return { ok: true, message: 'Demo top-up added.' };
    },
    [activeStudent, notify, state.settings.maxWalletBalance, state.wallets],
  );

  const adjustWallet = useCallback(
    (studentId: string, delta: number, reason: string): ActionResult => {
      if (!reason.trim()) return { ok: false, message: 'A reason is required for manual wallet adjustments (FR-54).' };
      const wallet = state.wallets[studentId];
      if (!wallet) return { ok: false, message: 'Wallet not found.' };
      const nextBal = Math.round((wallet.balance + delta) * 100) / 100;
      if (nextBal < 0 || nextBal > state.settings.maxWalletBalance) {
        return { ok: false, message: 'Adjustment violates wallet min (₹0) or max balance limit.' };
      }
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        wallets: { ...prev.wallets, [studentId]: { ...wallet, balance: nextBal } },
        walletTransactions: [
          {
            id: makeId('wt'),
            studentId,
            type: 'adjustment',
            amount: delta,
            balanceAfter: nextBal,
            reference: `ADJ-${Date.now().toString(36).toUpperCase()}`,
            reason: reason.trim(),
            createdAt: nowIso,
          },
          ...prev.walletTransactions,
        ],
        auditLogs: [
          pushAudit(prev, 'WALLET_ADJUSTED', 'wallet', studentId, { delta, reason: reason.trim() }),
          ...prev.auditLogs,
        ],
      }));
      notify('Wallet adjustment recorded.', 'success');
      return { ok: true, message: 'Adjusted.' };
    },
    [notify, state.settings.maxWalletBalance, state.wallets],
  );

  const recordCounterPayment = useCallback(
    (paymentId: string, method: 'cash_counter' | 'card_counter' = 'cash_counter'): ActionResult => {
      const payment = state.payments.find((p) => p.id === paymentId);
      if (!payment) return { ok: false, message: 'Payment record not found.' };
      if (payment.status === 'paid') return { ok: false, message: 'Payment is already marked Paid.' };
      setState((prev) => ({
        ...prev,
        payments: prev.payments.map((p) =>
          p.id === paymentId
            ? { ...p, status: 'paid', method, recordedBy: activeActorLabel, note: 'Recorded at counter (demo)' }
            : p,
        ),
        orders: prev.orders.map((o) =>
          o.id === payment.orderId ? { ...o, paymentStatus: 'paid', paymentMethod: method } : o,
        ),
        auditLogs: [
          pushAudit(prev, 'COUNTER_PAYMENT_RECORDED', 'payment', payment.tokenSnapshot, { method, amount: payment.amount }),
          ...prev.auditLogs,
        ],
      }));
      notify(`Counter payment recorded for ${payment.tokenSnapshot}.`, 'success');
      return { ok: true, message: 'Payment recorded.' };
    },
    [activeActorLabel, notify, state.payments],
  );

  const toggleItemAvailability = useCallback(
    (itemId: string): ActionResult => {
      const item = state.menuItems.find((m) => m.id === itemId);
      if (!item) return { ok: false, message: 'Item not found.' };
      const next = !item.manualAvailable;
      setState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) =>
          m.id === itemId ? { ...m, manualAvailable: next, stockCount: next && m.stockCount === 0 ? 10 : m.stockCount } : m,
        ),
        auditLogs: [
          pushAudit(prev, 'AVAILABILITY_TOGGLED', 'menu_item', item.id, { name: item.name, available: next }),
          ...prev.auditLogs,
        ],
      }));
      notify(`${item.name} marked ${next ? 'available' : 'sold out'}.`, 'info');
      return { ok: true, message: 'Updated.' };
    },
    [notify, state.menuItems],
  );

  const saveMenuItem: AppStateContextValue['saveMenuItem'] = useCallback(
    (input) => {
      if (!input.name.trim()) return { ok: false, message: 'Item name is required.' };
      if (input.id) {
        setState((prev) => ({
          ...prev,
          menuItems: prev.menuItems.map((m) =>
            m.id === input.id
              ? {
                  ...m,
                  name: input.name.trim(),
                  tamilName: input.tamilName.trim() || undefined,
                  description: input.description.trim(),
                  stallId: input.stallId,
                  categoryId: input.categoryId,
                  imageUrl: input.imageUrl,
                  prepMinutes: Math.max(1, input.prepMinutes),
                  isRestockEligible: input.isRestockEligible,
                  requiresLunchCheckIn: input.requiresLunchCheckIn,
                  dietaryTags: input.dietaryTags,
                  allergens: input.allergens,
                  version: m.version + 1,
                }
              : m,
          ),
          auditLogs: [
            pushAudit(prev, 'MENU_ITEM_UPDATED', 'menu_item', input.id!, { name: input.name.trim() }),
            ...prev.auditLogs,
          ],
        }));
        notify(`Updated details for ${input.name.trim()}.`, 'success');
        return { ok: true, message: 'Item updated.' };
      }

      const id = makeId('item');
      const price = Math.max(1, Number(input.price ?? 30));
      const stockCount = Math.max(0, Number(input.stockCount ?? 15));
      const created: FoodItem = {
        id,
        name: input.name.trim(),
        tamilName: input.tamilName.trim() || undefined,
        description: input.description.trim(),
        stallId: input.stallId,
        categoryId: input.categoryId,
        imageUrl: input.imageUrl,
        price,
        prepMinutes: Math.max(1, input.prepMinutes),
        stockCount,
        manualAvailable: stockCount > 0,
        isRestockEligible: input.isRestockEligible,
        requiresLunchCheckIn: input.requiresLunchCheckIn,
        dietaryTags: input.dietaryTags,
        allergens: input.allergens,
        version: 1,
      };
      setState((prev) => ({
        ...prev,
        menuItems: [created, ...prev.menuItems],
        auditLogs: [
          pushAudit(prev, 'MENU_ITEM_CREATED', 'menu_item', id, { name: created.name, price, stockCount }),
          ...prev.auditLogs,
        ],
      }));
      notify(`Added ${created.name} to the menu.`, 'success');
      return { ok: true, message: 'Item added.' };
    },
    [notify],
  );

  const updateMenuItemPrice = useCallback(
    (itemId: string, newPrice: number): ActionResult => {
      const item = state.menuItems.find((m) => m.id === itemId);
      if (!item) return { ok: false, message: 'Item not found.' };
      if (!Number.isFinite(newPrice) || newPrice <= 0) return { ok: false, message: 'Enter a valid positive price.' };
      if (newPrice === item.price) return { ok: false, message: 'New price matches current price.' };
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) => (m.id === itemId ? { ...m, price: newPrice, version: m.version + 1 } : m)),
        priceHistory: [
          {
            id: makeId('ph'),
            foodItemId: item.id,
            foodItemName: item.name,
            oldPrice: item.price,
            newPrice,
            changedBy: activeActorLabel,
            approvedBy: activeActorLabel,
            source: 'direct',
            effectiveAt: nowIso,
          },
          ...prev.priceHistory,
        ],
        auditLogs: [
          pushAudit(prev, 'PRICE_UPDATED', 'menu_item', item.id, { name: item.name, oldPrice: item.price, newPrice }),
          ...prev.auditLogs,
        ],
      }));
      notify(`Price for ${item.name} updated to ${formatCurrency(newPrice)} (new orders only).`, 'success');
      return { ok: true, message: 'Price updated.' };
    },
    [activeActorLabel, notify, state.menuItems],
  );

  const updateMenuItemStock = useCallback(
    (itemId: string, value: number, mode: 'add' | 'set', reason: string): ActionResult => {
      const item = state.menuItems.find((m) => m.id === itemId);
      if (!item) return { ok: false, message: 'Item not found.' };
      const nextStock = Math.max(0, mode === 'add' ? item.stockCount + value : value);
      const delta = nextStock - item.stockCount;
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) =>
          m.id === itemId ? { ...m, stockCount: nextStock, manualAvailable: nextStock > 0 ? m.manualAvailable : false } : m,
        ),
        stockMovements: [
          {
            id: makeId('sm'),
            targetType: 'menu_item',
            targetId: item.id,
            targetName: item.name,
            type: delta >= 0 ? 'delivery' : 'adjustment',
            delta,
            unit: 'portions',
            reason: reason.trim() || 'Manual stock update',
            actorLabel: activeActorLabel,
            createdAt: nowIso,
          },
          ...prev.stockMovements,
        ],
      }));
      notify(`Stock for ${item.name} set to ${nextStock}.`, 'success');
      return { ok: true, message: 'Stock updated.' };
    },
    [activeActorLabel, notify, state.menuItems],
  );

  const archiveMenuItem = useCallback(
    (itemId: string): ActionResult => {
      const item = state.menuItems.find((m) => m.id === itemId);
      if (!item) return { ok: false, message: 'Item not found.' };
      setState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) => (m.id === itemId ? { ...m, isArchived: true, manualAvailable: false } : m)),
        auditLogs: [
          pushAudit(prev, 'MENU_ITEM_ARCHIVED', 'menu_item', item.id, { name: item.name }),
          ...prev.auditLogs,
        ],
      }));
      notify(`${item.name} deactivated from the menu.`, 'warning');
      return { ok: true, message: 'Item archived.' };
    },
    [notify, state.menuItems],
  );

  const saveStall: AppStateContextValue['saveStall'] = useCallback(
    (input) => {
      if (!input.name.trim()) return { ok: false, message: 'Stall name is required.' };
      if (input.id) {
        setState((prev) => ({
          ...prev,
          stalls: prev.stalls.map((s) => (s.id === input.id ? { ...s, ...input, name: input.name.trim() } : s)),
        }));
        notify(`Saved changes to ${input.name.trim()}.`, 'success');
        return { ok: true, message: 'Stall updated.' };
      }
      const created: Stall = {
        ...input,
        id: makeId('stall'),
        canteenId: state.canteen.id,
        name: input.name.trim(),
        popularityScore: 75,
        historicalDemandIndex: 1.0,
      };
      setState((prev) => ({ ...prev, stalls: [...prev.stalls, created] }));
      notify(`Created stall ${created.name}.`, 'success');
      return { ok: true, message: 'Stall created.' };
    },
    [notify, state.canteen.id],
  );

  const toggleStallActive = useCallback((stallId: string) => {
    setState((prev) => ({
      ...prev,
      stalls: prev.stalls.map((s) => (s.id === stallId ? { ...s, isActive: !s.isActive } : s)),
    }));
  }, []);

  const savePickupSlot: AppStateContextValue['savePickupSlot'] = useCallback(
    (input) => {
      if (!input.label.trim() || !input.slotTime.trim()) return { ok: false, message: 'Slot time and label are required.' };
      if (input.id) {
        setState((prev) => ({
          ...prev,
          pickupSlots: prev.pickupSlots.map((s) => (s.id === input.id ? { ...s, ...input } : s)),
        }));
        notify('Pickup slot updated.', 'success');
        return { ok: true, message: 'Updated.' };
      }
      setState((prev) => ({
        ...prev,
        pickupSlots: [
          ...prev.pickupSlots,
          { ...input, id: makeId('slot'), canteenId: prev.canteen.id, portionsBooked: 0 },
        ],
      }));
      notify('Pickup slot created.', 'success');
      return { ok: true, message: 'Created.' };
    },
    [notify],
  );

  const toggleSlotActive = useCallback((slotId: string) => {
    setState((prev) => ({
      ...prev,
      pickupSlots: prev.pickupSlots.map((s) => (s.id === slotId ? { ...s, isActive: !s.isActive } : s)),
    }));
  }, []);

  const addIngredient: AppStateContextValue['addIngredient'] = useCallback(
    (input) => {
      if (!input.name.trim()) return { ok: false, message: 'Ingredient name is required.' };
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        ingredients: [
          {
            id: makeId('ing'),
            name: input.name.trim(),
            unit: input.unit.trim() || 'kg',
            currentStock: Math.max(0, input.currentStock),
            reservedStock: 0,
            minThreshold: Math.max(1, input.minThreshold),
            supplier: input.supplier.trim() || 'Campus Supplier',
            updatedAt: nowIso,
          },
          ...prev.ingredients,
        ],
      }));
      notify(`Added ingredient ${input.name.trim()}.`, 'success');
      return { ok: true, message: 'Added.' };
    },
    [notify],
  );

  const adjustIngredientStock: AppStateContextValue['adjustIngredientStock'] = useCallback(
    (ingredientId, delta, reason, type) => {
      const ing = state.ingredients.find((i) => i.id === ingredientId);
      if (!ing) return { ok: false, message: 'Ingredient not found.' };
      if (!reason.trim()) return { ok: false, message: 'Provide a reason for the stock movement.' };
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        ingredients: prev.ingredients.map((i) =>
          i.id === ingredientId ? { ...i, currentStock: Math.max(0, Math.round((i.currentStock + delta) * 10) / 10), updatedAt: nowIso } : i,
        ),
        stockMovements: [
          {
            id: makeId('sm'),
            targetType: 'ingredient',
            targetId: ing.id,
            targetName: ing.name,
            type,
            delta,
            unit: ing.unit,
            reason: reason.trim(),
            actorLabel: activeActorLabel,
            createdAt: nowIso,
          },
          ...prev.stockMovements,
        ],
      }));
      notify(`Recorded ${type} for ${ing.name}.`, 'success');
      return { ok: true, message: 'Recorded.' };
    },
    [activeActorLabel, notify, state.ingredients],
  );

  const recordWastage = useCallback(
    (foodItemId: string, portions: number, reason: string): ActionResult => {
      const item = state.menuItems.find((m) => m.id === foodItemId);
      if (!item) return { ok: false, message: 'Item not found.' };
      if (portions <= 0 || !reason.trim()) return { ok: false, message: 'Enter portions and a wastage reason.' };
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) =>
          m.id === foodItemId ? { ...m, stockCount: Math.max(0, m.stockCount - portions) } : m,
        ),
        wastageRecords: [
          {
            id: makeId('wst'),
            date: nowIso.slice(0, 10),
            foodItemId: item.id,
            foodItemName: item.name,
            portions,
            estimatedCost: item.price * portions,
            reason: reason.trim(),
            actorId: prev.session.userId,
            actorLabel: activeActorLabel,
            createdAt: nowIso,
          },
          ...prev.wastageRecords,
        ],
        stockMovements: [
          {
            id: makeId('sm'),
            targetType: 'menu_item',
            targetId: item.id,
            targetName: item.name,
            type: 'wastage',
            delta: -portions,
            unit: 'portions',
            reason: reason.trim(),
            actorLabel: activeActorLabel,
            createdAt: nowIso,
          },
          ...prev.stockMovements,
        ],
      }));
      notify(`Logged wastage of ${portions} × ${item.name}.`, 'warning');
      return { ok: true, message: 'Wastage logged.' };
    },
    [activeActorLabel, notify, state.menuItems],
  );

  const toggleUserStatus = useCallback(
    (role: 'student' | 'staff', userId: string): ActionResult => {
      setState((prev) => {
        if (role === 'student') {
          return {
            ...prev,
            students: prev.students.map((s) =>
              s.id === userId ? { ...s, status: s.status === 'active' ? 'suspended' : 'active' } : s,
            ),
            auditLogs: [pushAudit(prev, 'USER_STATUS_CHANGED', 'student', userId, {}), ...prev.auditLogs],
          };
        }
        return {
          ...prev,
          staff: prev.staff.map((s) =>
            s.id === userId ? { ...s, status: s.status === 'active' ? 'suspended' : 'active' } : s,
          ),
          auditLogs: [pushAudit(prev, 'USER_STATUS_CHANGED', 'staff', userId, {}), ...prev.auditLogs],
        };
      });
      notify('Account status updated.', 'info');
      return { ok: true, message: 'Updated.' };
    },
    [notify],
  );

  const addStaffMember: AppStateContextValue['addStaffMember'] = useCallback(
    ({ name, email, assignedStallIds }) => {
      if (!name.trim() || !email.includes('@')) return { ok: false, message: 'Enter valid name and email.' };
      const id = makeId('staff');
      setState((prev) => ({
        ...prev,
        staff: [
          ...prev.staff,
          {
            id,
            name: name.trim(),
            email: email.trim().toLowerCase(),
            role: 'staff',
            status: 'active',
            canteenId: prev.canteen.id,
            assignedStallIds,
            permissions: ['ORDER_STATUS', 'CASH_RECORD', 'AVAILABILITY_TOGGLE', 'MENU_EDIT', 'STOCK_EDIT'],
            createdAt: new Date().toISOString(),
          },
        ],
        auditLogs: [pushAudit(prev, 'STAFF_CREATED', 'staff', id, { name: name.trim() }), ...prev.auditLogs],
      }));
      notify(`Added staff member ${name.trim()}.`, 'success');
      return { ok: true, message: 'Staff added.' };
    },
    [notify],
  );

  const assignStaffStall = useCallback((staffId: string, stallId: string) => {
    setState((prev) => ({
      ...prev,
      staff: prev.staff.map((s) => {
        if (s.id !== staffId) return s;
        const has = s.assignedStallIds.includes(stallId);
        return {
          ...s,
          assignedStallIds: has ? s.assignedStallIds.filter((id) => id !== stallId) : [...s.assignedStallIds, stallId],
        };
      }),
    }));
  }, []);

  const toggleStaffPermission = useCallback(
    (staffId: string, code: PermissionCode): ActionResult => {
      setState((prev) => {
        const target = prev.staff.find((s) => s.id === staffId);
        if (!target) return prev;
        const has = target.permissions.includes(code);
        return {
          ...prev,
          staff: prev.staff.map((s) =>
            s.id === staffId
              ? { ...s, permissions: has ? s.permissions.filter((p) => p !== code) : [...s.permissions, code] }
              : s,
          ),
          auditLogs: [
            pushAudit(prev, 'PERMISSION_CHANGED', 'staff', staffId, { code, granted: !has }),
            ...prev.auditLogs,
          ],
        };
      });
      notify(`Updated permission ${code}.`, 'info');
      return { ok: true, message: 'Updated.' };
    },
    [notify],
  );

  const submitComplaint: AppStateContextValue['submitComplaint'] = useCallback(
    ({ category, description, orderId, stallId }) => {
      if (!activeStudent) return { ok: false, message: 'Sign in as a student.' };
      if (description.trim().length < 8) return { ok: false, message: 'Please describe the issue (at least 8 characters).' };
      const order = orderId ? state.orders.find((o) => o.id === orderId) : undefined;
      const nowIso = new Date().toISOString();
      const id = makeId('cmp');
      setState((prev) => ({
        ...prev,
        complaints: [
          {
            id,
            studentId: activeStudent.id,
            studentName: activeStudent.name,
            orderId: order?.id,
            tokenSnapshot: order?.token,
            stallId: stallId ?? order?.stallId,
            category,
            priority: category === 'hygiene' || category === 'payment' ? 'high' : 'medium',
            description: description.trim(),
            status: 'open',
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          ...prev.complaints,
        ],
        notifications: [
          makeNotification('admin', 'complaint', `New complaint from ${activeStudent.name}`, `Category: ${category.replace('_', ' ')}.`),
          ...prev.notifications,
        ],
      }));
      notify('Complaint submitted (demo).', 'success');
      return { ok: true, message: 'Submitted.' };
    },
    [activeStudent, notify, state.orders],
  );

  const updateComplaint: AppStateContextValue['updateComplaint'] = useCallback(
    (complaintId, patch) => {
      const target = state.complaints.find((c) => c.id === complaintId);
      if (!target) return { ok: false, message: 'Complaint not found.' };
      setState((prev) => ({
        ...prev,
        complaints: prev.complaints.map((c) =>
          c.id === complaintId ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c,
        ),
        notifications: [
          makeNotification('student', 'complaint', `Complaint updated to ${patch.status.replace('_', ' ')}`, patch.resolution || 'An administrator updated your ticket.', target.studentId),
          ...prev.notifications,
        ],
      }));
      notify('Complaint ticket updated.', 'success');
      return { ok: true, message: 'Updated.' };
    },
    [notify, state.complaints],
  );

  const submitFeedback: AppStateContextValue['submitFeedback'] = useCallback(
    ({ orderId, rating, comment }) => {
      if (!activeStudent) return { ok: false, message: 'Sign in as a student.' };
      const order = state.orders.find((o) => o.id === orderId && o.studentId === activeStudent.id);
      if (!order || order.status !== 'collected') {
        return { ok: false, message: 'Only collected orders can be rated (BR-11).' };
      }
      if (state.feedback.some((f) => f.orderId === orderId)) {
        return { ok: false, message: 'You have already rated this order (FR-84).' };
      }
      setState((prev) => ({
        ...prev,
        feedback: [
          {
            id: makeId('fb'),
            orderId: order.id,
            tokenSnapshot: order.token,
            studentId: activeStudent.id,
            studentName: activeStudent.name,
            stallId: order.stallId,
            rating,
            comment: comment.trim(),
            createdAt: new Date().toISOString(),
          },
          ...prev.feedback,
        ],
      }));
      notify('Thank you for your feedback.', 'success');
      return { ok: true, message: 'Feedback submitted.' };
    },
    [activeStudent, notify, state.feedback, state.orders],
  );

  const markNotificationRead = useCallback((notificationId: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n)),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(
    (role: UserRole) => {
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          (n.targetRole === 'all' || n.targetRole === role) && (!n.userId || n.userId === activeStudent?.id)
            ? { ...n, isRead: true }
            : n,
        ),
      }));
    },
    [activeStudent?.id],
  );

  const publishAnnouncement: AppStateContextValue['publishAnnouncement'] = useCallback(
    ({ title, message, audience }) => {
      if (!title.trim() || !message.trim()) return { ok: false, message: 'Title and message are required.' };
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        announcements: [
          { id: makeId('ann'), title: title.trim(), message: message.trim(), audience, publishedBy: activeActorLabel, publishedAt: nowIso },
          ...prev.announcements,
        ],
        notifications: [
          makeNotification(audience === 'students' ? 'student' : audience === 'staff' ? 'staff' : 'all', 'system', title.trim(), message.trim()),
          ...prev.notifications,
        ],
      }));
      notify('Announcement published (demo).', 'success');
      return { ok: true, message: 'Published.' };
    },
    [activeActorLabel, notify],
  );

  const updateSettings = useCallback(
    (patch: Partial<SystemSettings>) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
        auditLogs: [
          pushAudit(prev, 'SETTINGS_UPDATED', 'system_settings', 'global', patch as Record<string, string | number | boolean | null>),
          ...prev.auditLogs,
        ],
      }));
      notify('System settings updated.', 'success');
    },
    [notify],
  );

  const resetDemoData = useCallback(() => {
    const seed = createInitialSeedData();
    setState({
      ...seed,
      session: { userId: seed.students[0].id, role: 'student', isAuthenticated: true },
      cart: [],
      selectedSlotId: seed.pickupSlots[2]?.id ?? '',
    });
    window.localStorage.removeItem(STORAGE_KEY);
    notify('Demonstration data reset to initial state.', 'info');
  }, [notify]);

  const value: AppStateContextValue = {
    ...state,
    toasts,
    dismissToast,
    notify,
    activeStudent,
    activeActorLabel,
    cartItemCount,
    getUnreadNotificationCount,
    isLunchCheckInValid,
    getNextAllowedStatuses,
    loginDemo,
    loginAsRole,
    registerStudent,
    logout,
    updateStudentProfile,
    setCampusContext,
    setSelectedSlotId,
    tapInCard,
    freezeCard,
    unfreezeCard,
    addToCart,
    updateCartQty,
    updateCartNote,
    removeFromCart,
    clearCart,
    reorderFromOrder,
    placeOrder,
    placeWalkInOrder,
    advanceOrderStatus,
    cancelOrder,
    expireReadyOrder,
    verifyAndCollectToken,
    topUpWallet,
    adjustWallet,
    recordCounterPayment,
    toggleItemAvailability,
    saveMenuItem,
    updateMenuItemPrice,
    updateMenuItemStock,
    archiveMenuItem,
    saveStall,
    toggleStallActive,
    savePickupSlot,
    toggleSlotActive,
    addIngredient,
    adjustIngredientStock,
    recordWastage,
    toggleUserStatus,
    addStaffMember,
    assignStaffStall,
    toggleStaffPermission,
    submitComplaint,
    updateComplaint,
    submitFeedback,
    markNotificationRead,
    markAllNotificationsRead,
    publishAnnouncement,
    updateSettings,
    resetDemoData,
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}

export type { PaymentMethod };
