"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

type Section =
  | "overview"
  | "orders"
  | "restaurants"
  | "captains"
  | "customers"
  | "applications"
  | "finance"
  | "settings";

type OrderStatus =
  | "draft"
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready_for_pickup"
  | "assigned_to_captain"
  | "picked_up"
  | "on_the_way"
  | "delivered"
  | "cancelled"
  | "rejected"
  | "refunded";

type ApplicationStatus = "PENDING" | "APPROVED" | "REJECTED";

interface Order {
  id: string;
  customer: string;
  restaurant: string;
  amount: number;
  status: OrderStatus;
  time: string;
}

interface Application {
  id: string;
  name: string;
  kind: "مطعم" | "كابتن";
  contact: string;
  submittedAt: string;
  status: ApplicationStatus;
  documents: ApplicationDocument[];
  rejectionReason: string | null;
}

interface ApplicationDocument {
  id: string;
  documentType: string;
  originalName: string;
  mimeType: string;
  fileSizeBytes: number;
}

interface ApiApplication {
  id: string | number;
  applicantType: "restaurant" | "captain";
  fullName: string;
  phone: string;
  email: string | null;
  createdAt: string;
  status: string;
  details?: {
    restaurantName?: string;
    city?: string;
    addressLine?: string;
    vehicleType?: string;
    plateNumber?: string;
    vehicleMake?: string;
    vehicleModel?: string;
    vehicleYear?: number | null;
    vehicleColor?: string | null;
    deliveryZoneName?: string;
    latitude?: number;
    longitude?: number;
    deliveryRadiusKm?: number;
    openingTime?: string;
    closingTime?: string;
  };
  documents?: ApplicationDocument[];
  rejectionReason?: string | null;
}

const ADMIN_API_UNAVAILABLE_MESSAGE =
  "واجهة GitHub Pages للعرض فقط حاليًا؛ يلزم ربط Backend API عام لتسجيل الدخول وتحميل البيانات.";

async function readAdminApiResponse(response: Response) {
  if (!(response.headers.get("content-type") ?? "").includes("application/json")) {
    throw new Error(ADMIN_API_UNAVAILABLE_MESSAGE);
  }
  try {
    return (await response.json()) as { data?: unknown; message?: string };
  } catch {
    throw new Error("استجابة خادم الإدارة غير صالحة.");
  }
}

function mapApplications(rows: unknown): Application[] {
  if (!Array.isArray(rows)) {
    throw new Error("استجابة طلبات التسجيل غير صالحة");
  }
  return (rows as ApiApplication[]).map((item) => ({
    id: String(item.id),
    name: item.applicantType === "restaurant"
      ? item.details?.restaurantName ?? item.fullName
      : item.fullName,
    kind: item.applicantType === "restaurant" ? "مطعم" : "كابتن",
    contact: [
      item.phone,
      item.email,
      item.details?.city,
      item.details?.addressLine,
      item.details?.vehicleType,
      item.details?.plateNumber,
      item.details?.vehicleMake,
      item.details?.vehicleModel,
      item.details?.vehicleYear,
      item.details?.vehicleColor,
      item.details?.deliveryZoneName,
      item.details?.deliveryRadiusKm && `${item.details.deliveryRadiusKm} كم`,
      item.details?.openingTime && `${item.details.openingTime}–${item.details.closingTime}`,
    ].filter(Boolean).join(" · "),
    submittedAt: new Date(item.createdAt).toLocaleString("ar"),
    status: item.status === "approved"
      ? "APPROVED"
      : item.status === "rejected"
        ? "REJECTED"
        : "PENDING",
    documents: (item.documents ?? []).map((document) => ({
      ...document,
      id: String(document.id),
    })),
    rejectionReason: item.rejectionReason ?? null,
  }));
}

async function fetchApplications(): Promise<Application[] | null> {
  const response = await fetch("/api/applications", { cache: "no-store" });
  const payload = await readAdminApiResponse(response);
  if (response.status === 401) return null;
  if (!response.ok) {
    throw new Error(payload.message ?? "تعذر تحميل طلبات التسجيل");
  }
  return mapApplications(payload.data);
}

interface BranchHour {
  weekday: number;
  opensAt: string;
  closesAt: string;
  isClosed: boolean;
}

interface DeliveryZone {
  id?: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  deliveryFee: number;
  minimumOrderAmount: number;
  isActive: boolean;
}

interface RestaurantBranch {
  id: string;
  name: string;
  addressLine: string;
  city: string;
  latitude: number;
  longitude: number;
  deliveryRadiusKm: number;
  isOpen: boolean;
  isActive: boolean;
  openingHours: BranchHour[];
  deliveryZones: DeliveryZone[];
}

interface AdminRestaurant {
  id: string;
  name: string;
  status: string;
  branches: RestaurantBranch[];
}

interface BranchPayload {
  name: string;
  addressLine: string;
  city: string;
  latitude: number;
  longitude: number;
  deliveryRadiusKm: number;
  isOpen: boolean;
  isActive: boolean;
  openingHours: BranchHour[];
  deliveryZones: Omit<DeliveryZone, "id">[];
}

function mapAdminRestaurants(rows: unknown): AdminRestaurant[] {
  if (!Array.isArray(rows)) {
    throw new Error("استجابة المطاعم غير صالحة");
  }
  return rows.map((row) => ({
    ...row,
    id: String(row.id),
    branches: (row.branches ?? []).map((branch: RestaurantBranch) => ({
      ...branch,
      id: String(branch.id),
      latitude: Number(branch.latitude ?? 0),
      longitude: Number(branch.longitude ?? 0),
      deliveryRadiusKm: Number(branch.deliveryRadiusKm ?? 10),
      openingHours: (branch.openingHours ?? []).map((hour) => ({
        ...hour,
        opensAt: hour.opensAt?.slice(0, 5) ?? "",
        closesAt: hour.closesAt?.slice(0, 5) ?? "",
      })),
      deliveryZones: (branch.deliveryZones ?? []).map((zone) => ({
        ...zone,
        id: zone.id === undefined ? undefined : String(zone.id),
        latitude: Number(zone.latitude ?? 0),
        longitude: Number(zone.longitude ?? 0),
        radiusMeters: Number(zone.radiusMeters ?? 1000),
        deliveryFee: Number(zone.deliveryFee ?? 0),
        minimumOrderAmount: Number(zone.minimumOrderAmount ?? 0),
      })),
    })),
  })) as AdminRestaurant[];
}

async function fetchAdminRestaurants(): Promise<AdminRestaurant[] | null> {
  const response = await fetch("/api/operations/restaurants", { cache: "no-store" });
  const payload = await readAdminApiResponse(response);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(payload.message ?? "تعذر تحميل بيانات المطاعم");
  return mapAdminRestaurants(payload.data);
}

interface AdminOverview {
  orders?: {
    totalOrders?: number;
    pendingOrders?: number;
    activeOrders?: number;
    deliveredOrders?: number;
    gmvDelivered?: string | number;
  };
  entities?: {
    activeRestaurants?: number;
    availableCaptains?: number;
    busyCaptains?: number;
    totalCustomers?: number;
  };
  pendingApplications?: number;
  openComplaints?: number;
}

interface AdminCaptain {
  id: string;
  fullName: string;
  phone: string;
  vehiclesCount?: number;
  deliveredOrdersCount?: number;
  availabilityStatus: string;
  verificationStatus: string;
}

interface AdminUser {
  id: string;
  fullName: string;
  phone: string;
  email?: string | null;
  status: string;
  ordersCount?: number;
  totalSpent?: string | number;
  createdAt?: string;
}

interface TrialBalanceAccount {
  code: string;
  name: string;
  accountType?: string;
  normalBalance?: string;
  totalDebit: string | number;
  totalCredit: string | number;
  netBalance: string | number;
}

interface CodCustodyRow {
  captainId: string;
  codCustodyBalance: string | number;
  captainPayableBalance: string | number;
  captainShortageBalance?: string | number;
  netOwedToPlatform: string | number;
}

interface AdminProduct {
  id: string;
  restaurantId: string;
  restaurantName: string;
  contractCommissionRate: string | number;
  name: string;
  appPrice: string | number;
  merchantPrice: string | number;
  currencyCode: string;
}

interface SettlementItem {
  id: string;
  restaurantId?: string | null;
  captainId?: string | null;
  totalAmount: string | number;
  currencyCode: string;
  status: string;
  createdAt?: string;
}

interface AdminCoupon {
  id: string;
  code: string;
  discountType: string;
  discountValue: number;
  isActive: boolean;
  endsAt?: string;
}

interface AdminComplaint {
  id: string;
  category?: string;
  description?: string;
  status: string;
  resolution?: string | null;
  createdAt?: string;
}

type IconName =
  | "overview"
  | "orders"
  | "restaurants"
  | "captains"
  | "customers"
  | "applications"
  | "finance"
  | "settings"
  | "search"
  | "bell"
  | "menu"
  | "close"
  | "trend"
  | "download"
  | "check"
  | "reject"
  | "arrow";

const navigation: { id: Section; label: string; icon: IconName }[] = [
  { id: "overview", label: "نظرة عامة", icon: "overview" },
  { id: "orders", label: "الطلبات", icon: "orders" },
  { id: "restaurants", label: "المطاعم والفروع", icon: "restaurants" },
  { id: "captains", label: "الكباتن", icon: "captains" },
  { id: "customers", label: "العملاء", icon: "customers" },
  { id: "applications", label: "طلبات التسجيل", icon: "applications" },
  { id: "finance", label: "العمولات والتقارير", icon: "finance" },
  { id: "settings", label: "الإعدادات", icon: "settings" },
];

const sectionTitles: Record<Section, string> = {
  overview: "نظرة عامة",
  orders: "إدارة الطلبات",
  restaurants: "المطاعم والفروع",
  captains: "إدارة الكباتن",
  customers: "العملاء",
  applications: "طلبات التسجيل",
  finance: "العمولات والتقارير",
  settings: "إعدادات المنظومة",
};

const statusLabels: Record<OrderStatus, string> = {
  draft: "مسودة",
  pending: "بانتظار قبول المطعم",
  confirmed: "تم قبول الطلب",
  preparing: "قيد التحضير",
  ready_for_pickup: "جاهز للاستلام",
  assigned_to_captain: "تم إسناده لكابتن",
  picked_up: "استلمه الكابتن",
  on_the_way: "في الطريق",
  delivered: "تم التوصيل",
  cancelled: "ملغي",
  rejected: "مرفوض",
  refunded: "مسترد",
};

const statusStyles: Record<OrderStatus, string> = {
  draft: "bg-slate-50 text-slate-700 ring-slate-200",
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  confirmed: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  preparing: "bg-blue-50 text-blue-700 ring-blue-200",
  ready_for_pickup: "bg-violet-50 text-violet-700 ring-violet-200",
  assigned_to_captain: "bg-purple-50 text-purple-700 ring-purple-200",
  picked_up: "bg-cyan-50 text-cyan-700 ring-cyan-200",
  on_the_way: "bg-cyan-50 text-cyan-700 ring-cyan-200",
  delivered: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  cancelled: "bg-slate-50 text-slate-600 ring-slate-200",
  rejected: "bg-rose-50 text-rose-700 ring-rose-200",
  refunded: "bg-orange-50 text-orange-700 ring-orange-200",
};

function mapBackendOrder(raw: Record<string, unknown>): Order {
  const id = String(raw.id ?? "");
  const createdAt = typeof raw.createdAt === "string" ? raw.createdAt : "";
  const formattedTime = createdAt
    ? new Date(createdAt).toLocaleString("ar-JO", { dateStyle: "short", timeStyle: "short" })
    : "—";
  return {
    id,
    customer: String(raw.customerName ?? raw.customer ?? "عميل"),
    restaurant: String(raw.restaurantName ?? raw.restaurant ?? "مطعم"),
    amount: Number(raw.totalPrice ?? raw.totalAmount ?? raw.amount ?? 0),
    status: (typeof raw.status === "string" ? raw.status : "pending") as OrderStatus,
    time: formattedTime,
  };
}

function Icon({
  name,
  className = "size-5",
}: {
  name: IconName;
  className?: string;
}) {
  const paths: Record<IconName, ReactNode> = {
    overview: (
      <>
        <rect x="3" y="3" width="8" height="8" rx="2" />
        <rect x="13" y="3" width="8" height="5" rx="2" />
        <rect x="13" y="10" width="8" height="11" rx="2" />
        <rect x="3" y="13" width="8" height="8" rx="2" />
      </>
    ),
    orders: (
      <>
        <path d="M9 6h11M9 12h11M9 18h11" />
        <path d="M4 6h.01M4 12h.01M4 18h.01" />
      </>
    ),
    restaurants: (
      <>
        <path d="M3 10h18l-2-6H5l-2 6Z" />
        <path d="M5 10v10h14V10M9 20v-6h6v6" />
      </>
    ),
    captains: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
      </>
    ),
    customers: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="10" cy="7" r="4" />
        <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    applications: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6M8 13h8M8 17h8" />
      </>
    ),
    finance: (
      <>
        <path d="M3 3v18h18" />
        <path d="m19 9-5 5-4-4-5 5" />
        <path d="M15 9h4v4" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    bell: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
        <path d="M10 21h4" />
      </>
    ),
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    close: <path d="m18 6-12 12M6 6l12 12" />,
    trend: (
      <>
        <path d="m3 17 6-6 4 4 8-8" />
        <path d="M15 7h6v6" />
      </>
    ),
    download: (
      <>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <path d="m7 10 5 5 5-5M12 15V3" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    reject: <path d="m18 6-12 12M6 6l12 12" />,
    arrow: <path d="m9 18 6-6-6-6" />,
  };

  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusStyles[status]}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {statusLabels[status]}
    </span>
  );
}

function OrderTable({
  orders,
  editable = false,
  onStatusChange,
}: {
  orders: Order[];
  editable?: boolean;
  onStatusChange?: (id: string, status: OrderStatus) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[700px] text-right text-sm">
        <thead className="border-b border-slate-100 text-xs font-semibold text-slate-500">
          <tr>
            <th className="px-5 py-3">رقم الطلب</th>
            <th className="px-5 py-3">العميل</th>
            <th className="px-5 py-3">المطعم</th>
            <th className="px-5 py-3">الإجمالي</th>
            <th className="px-5 py-3">الحالة</th>
            <th className="px-5 py-3">وقت الإنشاء</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {orders.map((order) => (
            <tr key={order.id} className="transition hover:bg-slate-50/80">
              <td className="px-5 py-4 font-semibold text-slate-800">
                {order.id}
              </td>
              <td className="px-5 py-4 text-slate-700">{order.customer}</td>
              <td className="px-5 py-4 text-slate-600">{order.restaurant}</td>
              <td className="px-5 py-4 font-semibold text-slate-800">
                {order.amount.toFixed(3)} د.أ
              </td>
              <td className="px-5 py-4">
                {editable && onStatusChange ? (
                  <select
                    aria-label={`تغيير حالة الطلب ${order.id}`}
                    className={`rounded-full border-0 px-3 py-1.5 text-xs font-semibold outline-none ring-1 ring-inset ${statusStyles[order.status]}`}
                    value={order.status}
                    onChange={(event) =>
                      onStatusChange(order.id, event.target.value as OrderStatus)
                    }
                  >
                    {Object.entries(statusLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <StatusBadge status={order.status} />
                )}
              </td>
              <td className="px-5 py-4 text-slate-500">{order.time}</td>
            </tr>
          ))}
          {orders.length === 0 && (
            <tr>
              <td colSpan={6} className="px-5 py-12 text-center text-slate-500">
                لا توجد نتائج تطابق البحث.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  const style =
    status === "PENDING"
      ? "bg-amber-50 text-amber-700"
      : status === "APPROVED"
        ? "bg-emerald-50 text-emerald-700"
        : "bg-rose-50 text-rose-700";
  const label =
    status === "PENDING"
      ? "بانتظار المراجعة"
      : status === "APPROVED"
        ? "مقبول"
        : "مرفوض";

  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>
      {label}
    </span>
  );
}

export default function AdminDashboard() {
  const [activeSection, setActiveSection] = useState<Section>("overview");
  const [orders, setOrders] = useState<Order[]>([]);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [restaurants, setRestaurants] = useState<AdminRestaurant[]>([]);
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [applicationsError, setApplicationsError] = useState("");
  const [restaurantsError, setRestaurantsError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus>("all");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [commissionRate, setCommissionRate] = useState("12");
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [captains, setCaptains] = useState<AdminCaptain[]>([]);
  const [customers, setCustomers] = useState<AdminUser[]>([]);
  const [trialBalance, setTrialBalance] = useState<TrialBalanceAccount[]>([]);
  const [codCustody, setCodCustody] = useState<CodCustodyRow[]>([]);
  const [adminProducts, setAdminProducts] = useState<AdminProduct[]>([]);
  const [settlements, setSettlements] = useState<SettlementItem[]>([]);
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [complaints, setComplaints] = useState<AdminComplaint[]>([]);

  const loadApplications = useCallback(async () => {
    const [applicationRows, restaurantRows] = await Promise.all([
      fetchApplications(),
      fetchAdminRestaurants(),
    ]);
    if (applicationRows === null || restaurantRows === null) {
      setAuthenticated(false);
      setCheckingSession(false);
      throw new Error("انتهت الجلسة. سجل الدخول مجددًا.");
    }
    setApplications(applicationRows);
    setRestaurants(restaurantRows);
    setRestaurantsError("");
    setAuthenticated(true);
    setCheckingSession(false);
    setApplicationsError("");
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchApplications(), fetchAdminRestaurants()])
      .then(([applicationRows, restaurantRows]) => {
        if (!active) return;
        if (applicationRows === null || restaurantRows === null) {
          setCheckingSession(false);
          return;
        }
        setApplications(applicationRows);
        setRestaurants(restaurantRows);
        setAuthenticated(true);
        setCheckingSession(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : "تعذر تحميل بيانات الإدارة";
        setApplicationsError(
          message,
        );
        setRestaurantsError(message);
        setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchAllModules = useCallback(async () => {
    const safeFetch = async <T,>(url: string): Promise<T[]> => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) return [];
        const json = (await res.json()) as { data?: unknown };
        return Array.isArray(json.data) ? (json.data as T[]) : [];
      } catch {
        return [];
      }
    };

    const [capRows, custRows, tbRes, codRes, prodRows, settRows, coupRows, compRows, ordRows, ovRes] = await Promise.all([
      safeFetch<AdminCaptain>("/api/captains"),
      safeFetch<AdminUser>("/api/users?role=customer"),
      fetch("/api/finance/trial-balance", { cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) return [];
          const j = (await r.json()) as { data?: { accounts?: TrialBalanceAccount[] } };
          return Array.isArray(j.data?.accounts) ? j.data.accounts : [];
        })
        .catch(() => [] as TrialBalanceAccount[]),
      safeFetch<CodCustodyRow>("/api/finance/cod-custody"),
      safeFetch<AdminProduct>("/api/admin/products"),
      safeFetch<SettlementItem>("/api/finance/settlements"),
      safeFetch<AdminCoupon>("/api/admin/coupons"),
      safeFetch<AdminComplaint>("/api/admin/complaints"),
      safeFetch<Record<string, unknown>>("/api/orders"),
      fetch("/api/admin/overview", { cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) return null;
          const j = (await r.json()) as { data?: AdminOverview };
          return j.data ?? null;
        })
        .catch(() => null),
    ]);

    return {
      capRows,
      custRows,
      tbRes,
      codRes,
      prodRows,
      settRows,
      coupRows,
      compRows,
      ordersMapped: ordRows.map(mapBackendOrder),
      ovRes,
    };
  }, []);

  const loadAdminModules = useCallback(async () => {
    const data = await fetchAllModules();
    setCaptains(data.capRows);
    setCustomers(data.custRows);
    setTrialBalance(data.tbRes);
    setCodCustody(data.codRes);
    setAdminProducts(data.prodRows);
    setSettlements(data.settRows);
    setCoupons(data.coupRows);
    setComplaints(data.compRows);
    setOrders(data.ordersMapped);
    setOverview(data.ovRes);
  }, [fetchAllModules]);

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    const sync = () => {
      void fetchAllModules().then((data) => {
        if (!active) return;
        setCaptains(data.capRows);
        setCustomers(data.custRows);
        setTrialBalance(data.tbRes);
        setCodCustody(data.codRes);
        setAdminProducts(data.prodRows);
        setSettlements(data.settRows);
        setCoupons(data.coupRows);
        setComplaints(data.compRows);
        setOrders(data.ordersMapped);
        setOverview(data.ovRes);
      });
    };
    sync();
    const timer = window.setInterval(sync, 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [authenticated, fetchAllModules]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const filteredOrders = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return orders.filter((order) => {
      const matchesStatus =
        statusFilter === "all" || order.status === statusFilter;
      const matchesSearch =
        !normalizedSearch ||
        `${order.id} ${order.customer} ${order.restaurant}`
          .toLowerCase()
          .includes(normalizedSearch);
      return matchesStatus && matchesSearch;
    });
  }, [orders, search, statusFilter]);

  const filteredApplications = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return applications.filter(
      (application) =>
        !normalizedSearch ||
        `${application.id} ${application.name} ${application.kind} ${application.contact}`
          .toLowerCase()
          .includes(normalizedSearch),
    );
  }, [applications, search]);

  const currentTitle = sectionTitles[activeSection];
  const pendingApplications = applications.filter(
    (application) => application.status === "PENDING",
  ).length;

  function navigate(section: Section) {
    setActiveSection(section);
    setMobileMenuOpen(false);
    setSearch("");
    setStatusFilter("all");
  }

  async function changeOrderStatus(id: string, status: OrderStatus) {
    try {
      const response = await fetch(`/api/orders/${id}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const payload = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "تعذر تحديث حالة الطلب");
      setOrders((current) =>
        current.map((order) => (order.id === id ? { ...order, status } : order)),
      );
      setToast(`تم تحديث حالة الطلب #${id} على الخادم.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "تعذر تحديث حالة الطلب");
    }
  }

  async function submitAdminLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login, password }),
      });
      const payload = await readAdminApiResponse(response);
      if (!response.ok) {
        throw new Error(
          typeof payload?.message === "string"
            ? payload.message
            : "تعذر تسجيل الدخول",
        );
      }
      await loadApplications();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "تعذر تسجيل الدخول");
    } finally {
      setAuthBusy(false);
    }
  }

  async function logoutAdmin() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthenticated(false);
    setApplications([]);
    setRestaurants([]);
    setCaptains([]);
    setCustomers([]);
    setTrialBalance([]);
    setCodCustody([]);
    setAdminProducts([]);
    setSettlements([]);
    setCoupons([]);
    setComplaints([]);
    setOrders([]);
    setOverview(null);
    setSearch("");
    setActiveSection("overview");
  }

  async function decideApplication(id: string, status: "APPROVED" | "REJECTED") {
    const reason = status === "REJECTED"
      ? window.prompt("أدخل سبب رفض الطلب")
      : undefined;
    if (status === "REJECTED" && !reason?.trim()) return;

    try {
      const response = await fetch("/api/applications/decision", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id,
          decision: status.toLowerCase(),
          reason,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message ?? "تعذر حفظ القرار");
      setApplications((current) =>
        current.map((application) =>
          application.id === id
            ? {
                ...application,
                status,
                rejectionReason: status === "REJECTED" ? reason?.trim() ?? null : null,
              }
            : application,
        ),
      );
      setToast(status === "APPROVED" ? "تم اعتماد الطلب." : "تم رفض الطلب.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "تعذر حفظ القرار");
    }
  }

  async function saveBranch(
    restaurantId: string,
    branchId: string | null,
    input: BranchPayload,
  ) {
    const response = await fetch(
      branchId
        ? `/api/operations/branches/${branchId}`
        : `/api/operations/restaurants/${restaurantId}/branches`,
      {
        method: branchId ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    const payload = await response.json() as { message?: string };
    if (response.status === 401) {
      setAuthenticated(false);
      throw new Error("انتهت الجلسة. سجل الدخول مجددًا.");
    }
    if (!response.ok) throw new Error(payload.message ?? "تعذر حفظ إعدادات الفرع");
    const rows = await fetchAdminRestaurants();
    if (rows === null) {
      setAuthenticated(false);
      throw new Error("انتهت الجلسة. سجل الدخول مجددًا.");
    }
    setRestaurants(rows);
    setToast(branchId ? "تم حفظ إعدادات الفرع." : "تم إنشاء الفرع.");
  }

  async function updateCaptainStatus(
    id: string,
    body: { availabilityStatus?: string; verificationStatus?: string },
  ) {
    try {
      const res = await fetch(`/api/captains/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(json.message ?? "تعذر تحديث حالة الكابتن");
      setToast("تم تحديث حالة الكابتن.");
      await loadAdminModules();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "تعذر تحديث حالة الكابتن");
    }
  }

  async function updateCustomerStatus(id: string, status: string) {
    try {
      const res = await fetch(`/api/users/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(json.message ?? "تعذر تحديث حالة العميل");
      setToast("تم تحديث حالة العميل.");
      await loadAdminModules();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "تعذر تحديث حالة العميل");
    }
  }

  async function handleCreateCoupon(input: {
    code: string;
    discountType: "percentage" | "fixed";
    discountValue: number;
  }) {
    try {
      const now = new Date();
      const ends = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const res = await fetch("/api/admin/coupons", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...input,
          startsAt: now.toISOString(),
          endsAt: ends.toISOString(),
        }),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(json.message ?? "تعذر إنشاء الكوبون");
      setToast("تم إنشاء الكوبون.");
      await loadAdminModules();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "تعذر إنشاء الكوبون");
    }
  }

  async function handleToggleCoupon(id: string, isActive: boolean) {
    try {
      const res = await fetch(`/api/admin/coupons/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(json.message ?? "تعذر تحديث الكوبون");
      setToast("تم تحديث الكوبون.");
      await loadAdminModules();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "تعذر تحديث الكوبون");
    }
  }

  async function handleUpdateCouponDetails(
    id: string,
    input: { usageLimit?: number | null; endsAt?: string },
  ) {
    try {
      const res = await fetch(`/api/admin/coupons/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(json.message ?? "تعذر تحديث تفاصيل الكوبون");
      setToast("تم تحديث تفاصيل الكوبون.");
      await loadAdminModules();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "تعذر تحديث تفاصيل الكوبون");
    }
  }

  async function handleDeleteCoupon(id: string) {
    try {
      const res = await fetch(`/api/admin/coupons/${id}`, { method: "DELETE" });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(json.message ?? "تعذر حذف الكوبون");
      setToast("تم حذف الكوبون.");
      await loadAdminModules();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "تعذر حذف الكوبون");
    }
  }

  async function handleResolveComplaint(
    id: string,
    status: "resolved" | "rejected",
  ) {
    const resolution = window.prompt("أدخل قرار المعالجة:");
    if (!resolution?.trim()) return;
    try {
      const res = await fetch(`/api/admin/complaints/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, resolution: resolution.trim() }),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(json.message ?? "تعذر تحديث الشكوى");
      setToast("تم تحديث الشكوى.");
      await loadAdminModules();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "تعذر تحديث الشكوى");
    }
  }

  function exportOrders() {
    const rows = [
      ["رقم الطلب", "العميل", "المطعم", "الإجمالي (د.أ)", "الحالة"],
      ...filteredOrders.map((order) => [
        order.id,
        order.customer,
        order.restaurant,
        order.amount.toFixed(3),
        statusLabels[order.status],
      ]),
    ];
    const csv = rows
      .map((row) =>
        row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "zaad-orders.csv";
    link.click();
    URL.revokeObjectURL(url);
    setToast("تم تنزيل ملف الطلبات.");
  }

  if (checkingSession) {
    return <main className="grid min-h-screen place-items-center">جارٍ التحقق من الجلسة...</main>;
  }

  if (!authenticated) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-6">
        <form onSubmit={submitAdminLogin} className="w-full max-w-md rounded-3xl border bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-bold">تسجيل دخول الإدارة</h1>
          <p className="mt-2 text-sm text-slate-600">استخدم حساب مشرف أو مدير معتمد.</p>
          <label className="mt-6 grid gap-2 text-sm">
            الهاتف أو البريد الإلكتروني
            <input required value={login} onChange={(event) => setLogin(event.target.value)} className="rounded-xl border p-3" />
          </label>
          <label className="mt-4 grid gap-2 text-sm">
            كلمة المرور
            <input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="rounded-xl border p-3" />
          </label>
          {(authError || applicationsError) && (
            <p
              role="alert"
              className={`mt-4 text-sm ${authError ? "text-red-700" : "text-amber-700"}`}
            >
              {authError || applicationsError}
            </p>
          )}
          <button disabled={authBusy} className="mt-6 w-full rounded-xl bg-emerald-700 px-4 py-3 font-semibold text-white disabled:opacity-60">
            {authBusy ? "جارٍ الدخول..." : "دخول"}
          </button>
        </form>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f8f6] text-slate-900">
      {mobileMenuOpen && (
        <button
          aria-label="إغلاق القائمة"
          className="fixed inset-0 z-30 bg-slate-950/40 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 right-0 z-40 flex w-[270px] flex-col border-l border-slate-200 bg-white transition-transform duration-200 md:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex h-[84px] items-center justify-between border-b border-slate-100 px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-emerald-700 text-xl font-bold text-white shadow-sm shadow-emerald-200">
              ز
            </span>
            <div>
              <p className="text-xl font-extrabold tracking-tight">زاد</p>
              <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                إدارة المنظومة
              </p>
            </div>
          </div>
          <button
            aria-label="إغلاق القائمة"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="px-4 pt-6">
          <p className="px-3 pb-3 text-[11px] font-bold tracking-wide text-slate-400">
            القائمة الرئيسية
          </p>
          <nav aria-label="القائمة الرئيسية" className="space-y-1">
            {navigation.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  aria-current={active ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right text-sm font-semibold transition ${
                    active
                      ? "bg-emerald-50 text-emerald-800"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                  onClick={() => navigate(item.id)}
                >
                  <Icon
                    name={item.icon}
                    className={`size-[19px] ${active ? "text-emerald-700" : "text-slate-400"}`}
                  />
                  <span className="flex-1">{item.label}</span>
                  {item.id === "applications" && pendingApplications > 0 && (
                    <span className="grid min-w-6 place-items-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
                      {pendingApplications}
                    </span>
                  )}
                  {active && <Icon name="arrow" className="size-4 rotate-180" />}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto p-4">
          <div className="rounded-2xl bg-emerald-50 p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
              <span className="size-2 rounded-full bg-emerald-500" />
              متصل بالخادم الحي
            </div>
            <p className="mt-2 text-xs leading-5 text-emerald-700">
              جميع العمليات مرتبطة بقاعدة البيانات وخدمة المحاسبة (JOD).
            </p>
          </div>
          <div className="mt-4 flex items-center gap-3 border-t border-slate-100 px-2 pt-4">
            <span className="grid size-10 place-items-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-800">
              م
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">مدير زاد</p>
              <p className="mt-0.5 text-xs text-slate-500">مدير المنظومة</p>
            </div>
            <Icon name="settings" className="size-4 text-slate-400" />
          </div>
        </div>
      </aside>

      <div className="min-h-screen md:mr-[270px]">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur">
          <div className="flex min-h-[84px] items-center gap-3 px-4 sm:px-7 lg:px-10">
            <button
              aria-label="فتح القائمة"
              className="rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50 md:hidden"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Icon name="menu" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-400">
                لوحة الإدارة <span className="mx-1">/</span> {currentTitle}
              </p>
              <h1 className="mt-1 truncate text-lg font-extrabold sm:text-xl">
                {currentTitle}
              </h1>
            </div>
            <label className="hidden h-11 w-full max-w-[310px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-slate-400 lg:flex">
              <Icon name="search" className="size-[18px]" />
              <input
                aria-label="بحث في القسم الحالي"
                className="w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="ابحث عن طلب أو اسم..."
                value={search}
              />
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px]">
                /
              </kbd>
            </label>
            <div className="relative">
              <button
                aria-label="الإشعارات"
                aria-expanded={notificationsOpen}
                className="relative rounded-xl border border-slate-200 p-2.5 text-slate-600 transition hover:bg-slate-50"
                onClick={() => setNotificationsOpen((open) => !open)}
              >
                <Icon name="bell" />
                {pendingApplications > 0 && (
                  <span className="absolute left-2 top-2 size-2 rounded-full border-2 border-white bg-rose-500" />
                )}
              </button>
              {notificationsOpen && (
                <div className="absolute left-0 top-14 z-30 w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl">
                  <div className="flex items-center justify-between">
                    <p className="font-bold">الإشعارات</p>
                    <span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800">
                      مباشر
                    </span>
                  </div>
                  <button
                    className="mt-3 flex w-full gap-3 rounded-xl p-2 text-right hover:bg-slate-50"
                    onClick={() => {
                      navigate("applications");
                      setNotificationsOpen(false);
                    }}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-700">
                      <Icon name="applications" className="size-4" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold">
                        {pendingApplications} طلبات بانتظار المراجعة
                      </span>
                      <span className="mt-1 block text-xs text-slate-500">
                        اضغط لعرض طلبات التسجيل
                      </span>
                    </span>
                  </button>
                </div>
              )}
            </div>
            <div className="hidden items-center gap-2 border-r border-slate-200 pr-4 sm:flex">
              <span className="grid size-9 place-items-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-800">
                م
              </span>
              <span className="hidden text-sm font-semibold text-slate-700 xl:block">
                مدير زاد
              </span>
            </div>
            <button
              onClick={() => {
                void loadAdminModules();
                void loadApplications();
                setToast("تم تحديث البيانات الحية.");
              }}
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              تحديث الآن
            </button>
            <button
              onClick={logoutAdmin}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              خروج
            </button>
          </div>
          <div className="px-4 pb-3 lg:hidden">
            <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-slate-400">
              <Icon name="search" className="size-4" />
              <input
                aria-label="بحث في القسم الحالي"
                className="w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="ابحث عن طلب أو اسم..."
                value={search}
              />
            </label>
          </div>
        </header>

        <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-7 sm:py-8 lg:px-10">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight">
                {activeSection === "overview"
                  ? "أهلًا بك، مدير زاد"
                  : currentTitle}
              </h2>
              <p className="mt-1.5 text-sm text-slate-500">
                {activeSection === "overview"
                  ? "إليك ملخص أداء المنظومة اليوم."
                  : "استعرض البيانات والإجراءات المتاحة في هذا القسم."}
              </p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              بيانات حية من الخادم
            </span>
          </div>

          {activeSection === "overview" && (
            <Overview
              overview={overview}
              orders={filteredOrders.slice(0, 5)}
              allOrders={orders}
              applications={applications}
              onNavigate={navigate}
            />
          )}

          {activeSection === "orders" && (
            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
                <div>
                  <h3 className="font-bold">كل الطلبات</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {filteredOrders.length} طلب في المعاينة
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="تصفية حسب حالة الطلب"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-emerald-500"
                    onChange={(event) =>
                      setStatusFilter(event.target.value as "all" | OrderStatus)
                    }
                    value={statusFilter}
                  >
                    <option value="all">كل الحالات</option>
                    {Object.entries(statusLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <button
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                    onClick={exportOrders}
                  >
                    <Icon name="download" className="size-4" />
                    تصدير CSV
                  </button>
                </div>
              </div>
              <OrderTable
                orders={filteredOrders}
                editable
                onStatusChange={changeOrderStatus}
              />
            </section>
          )}

          {activeSection === "applications" && (
            <ApplicationsTable
              applications={filteredApplications}
              onDecision={decideApplication}
            />
          )}

          {activeSection === "restaurants" && (
            <section className="space-y-4">
              {restaurantsError && (
                <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
                  {restaurantsError}
                </p>
              )}
              <RestaurantOperations
                restaurants={restaurants.filter((restaurant) =>
                  `${restaurant.name} ${restaurant.id}`
                    .toLowerCase()
                    .includes(search.trim().toLowerCase()),
                )}
                onSave={saveBranch}
              />
            </section>
          )}

          {activeSection === "captains" && (
            <CaptainsPanel
              captains={captains.filter((c) =>
                `${c.fullName} ${c.phone} ${c.availabilityStatus} ${c.verificationStatus}`
                  .toLowerCase()
                  .includes(search.trim().toLowerCase()),
              )}
              onUpdateStatus={updateCaptainStatus}
            />
          )}

          {activeSection === "customers" && (
            <CustomersPanel
              customers={customers.filter((u) =>
                `${u.fullName} ${u.phone} ${u.email ?? ""} ${u.status}`
                  .toLowerCase()
                  .includes(search.trim().toLowerCase()),
              )}
              onUpdateStatus={updateCustomerStatus}
            />
          )}

          {activeSection === "finance" && (
            <FinancePanel
              commissionRate={commissionRate}
              onRateChange={setCommissionRate}
              onSave={async () => {
                const rate = Number(commissionRate);
                if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
                  setToast("أدخل نسبة عمولة صالحة بين 0 و 100.");
                  return;
                }
                const res = await fetch("/api/finance/rules", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({
                    percentageRate: rate,
                    fixedAmount: 0,
                    startsAt: new Date().toISOString().slice(0, 10),
                  }),
                });
                const json = (await res.json().catch(() => ({}))) as { message?: string };
                setToast(res.ok ? "تم حفظ قاعدة العمولة على الخادم." : (json.message ?? "تعذر حفظ العمولة"));
              }}
              trialBalance={trialBalance}
              codCustody={codCustody}
              adminProducts={adminProducts}
              settlements={settlements}
              restaurants={restaurants}
              captains={captains}
              onUpdateProductPrice={async (productId, appPrice) => {
                const res = await fetch(`/api/admin/products/${productId}/price`, {
                  method: "PATCH",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ appPrice }),
                });
                const json = (await res.json().catch(() => ({}))) as { message?: string };
                setToast(res.ok ? "تم تحديث سعر بيع التطبيق للمنتج (فرق السعر للشركة)." : (json.message ?? "تعذر التحديث"));
                if (res.ok) await loadAdminModules();
              }}
              onUpdateRestaurantCommission={async (restaurantId, percentageRate) => {
                const res = await fetch(`/api/admin/restaurants/${restaurantId}/commission`, {
                  method: "PATCH",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ percentageRate }),
                });
                const json = (await res.json().catch(() => ({}))) as { message?: string };
                setToast(res.ok ? "تم تحديث نسبة العقد للمطعم." : (json.message ?? "تعذر تحديث النسبة"));
                if (res.ok) await loadAdminModules();
              }}
              onRecordCodDeposit={async (captainId, amount, mode) => {
                const res = await fetch(`/api/finance/captains/${captainId}/cod-deposit`, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ amount, mode }),
                });
                const json = (await res.json().catch(() => ({}))) as { message?: string };
                setToast(res.ok ? "تم تسجيل توريد العهدة وتحديث دفتر الأستاذ." : (json.message ?? "تعذر تسجيل التوريد"));
                if (res.ok) await loadAdminModules();
              }}
              onCreateSettlement={async (targetType, targetId) => {
                const today = new Date().toISOString().slice(0, 10);
                const payload = targetType === "restaurant"
                  ? { restaurantId: targetId, periodStart: "2020-01-01", periodEnd: today, currencyCode: "JOD" }
                  : { captainId: targetId, periodStart: "2020-01-01", periodEnd: today, currencyCode: "JOD" };
                const res = await fetch("/api/finance/settlements", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify(payload),
                });
                const json = (await res.json().catch(() => ({}))) as { message?: string };
                setToast(res.ok ? "تم إنشاء التسوية بنجاح (صافي بعد خصم العمولة)." : (json.message ?? "تعذر إنشاء التسوية"));
                if (res.ok) await loadAdminModules();
              }}
              onPaySettlement={async (settlementId) => {
                const res = await fetch(`/api/finance/settlements/${settlementId}/pay`, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ externalReference: `PAY-${settlementId}-${Date.now()}` }),
                });
                const json = (await res.json().catch(() => ({}))) as { message?: string };
                setToast(res.ok ? "تم اعتماد السداد وإيداع الصافي بالمحفظة وإصدار القيد." : (json.message ?? "تعذر سداد التسوية"));
                if (res.ok) await loadAdminModules();
              }}
            />
          )}

          {activeSection === "settings" && (
            <SettingsPanel
              emailNotifications={emailNotifications}
              onNotificationsChange={setEmailNotifications}
              onSave={() => setToast("تم حفظ التفضيلات.")}
              coupons={coupons}
              complaints={complaints}
              onCreateCoupon={handleCreateCoupon}
              onToggleCoupon={handleToggleCoupon}
              onUpdateCouponDetails={handleUpdateCouponDetails}
              onDeleteCoupon={handleDeleteCoupon}
              onResolveComplaint={handleResolveComplaint}
            />
          )}
        </main>
      </div>

      {toast && (
        <div
          aria-live="polite"
          className="fixed bottom-5 left-5 z-50 flex max-w-[calc(100vw-2.5rem)] items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl"
        >
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-500">
            <Icon name="check" className="size-4" />
          </span>
          {toast}
        </div>
      )}
    </div>
  );
}

function Overview({
  overview,
  orders,
  allOrders,
  applications,
  onNavigate,
}: {
  overview: AdminOverview | null;
  orders: Order[];
  allOrders: Order[];
  applications: Application[];
  onNavigate: (section: Section) => void;
}) {
  const gmvJod = Number(overview?.orders?.gmvDelivered ?? 0).toFixed(3);
  const stats = [
    {
      label: "إجمالي الطلبات",
      value: String(overview?.orders?.totalOrders ?? allOrders.length),
      change: `${overview?.orders?.activeOrders ?? 0} نشط`,
      icon: "orders" as const,
      iconBg: "bg-emerald-50 text-emerald-700",
      note: `${overview?.orders?.pendingOrders ?? 0} بانتظار القبول`,
    },
    {
      label: "إجمالي المبيعات المسلمة",
      value: `${gmvJod} د.أ`,
      change: `${overview?.orders?.deliveredOrders ?? 0} مسلم`,
      icon: "finance" as const,
      iconBg: "bg-blue-50 text-blue-700",
      note: "بالدينار الأردني",
    },
    {
      label: "المطاعم النشطة",
      value: String(overview?.entities?.activeRestaurants ?? 0),
      change: `${overview?.openComplaints ?? 0} شكوى مفتوحة`,
      icon: "restaurants" as const,
      iconBg: "bg-violet-50 text-violet-700",
      note: "معتمدة على المنصة",
    },
    {
      label: "الكباتن المتاحون",
      value: String(overview?.entities?.availableCaptains ?? 0),
      change: `${overview?.entities?.busyCaptains ?? 0} في مهمة`,
      icon: "captains" as const,
      iconBg: "bg-amber-50 text-amber-700",
      note: `${overview?.entities?.totalCustomers ?? 0} عميل مسجل`,
    },
  ];

  const pendingApplications = applications.filter(
    (application) => application.status === "PENDING",
  );

  const statusBuckets = (
    ["pending", "preparing", "ready_for_pickup", "on_the_way", "delivered", "cancelled"] as OrderStatus[]
  ).map((st) => ({
    status: st,
    label: statusLabels[st],
    count: allOrders.filter((o) => o.status === st).length,
  }));
  const maxBucket = Math.max(1, ...statusBuckets.map((b) => b.count));

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        {stats.map((stat) => (
          <article
            key={stat.label}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-start justify-between">
              <span className={`grid size-11 place-items-center rounded-xl ${stat.iconBg}`}>
                <Icon name={stat.icon} />
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700">
                <Icon name="trend" className="size-3.5" />
                {stat.change}
              </span>
            </div>
            <p className="mt-5 text-sm font-medium text-slate-500">{stat.label}</p>
            <div className="mt-1 flex items-end justify-between gap-2">
              <p className="text-2xl font-extrabold tracking-tight">
                {stat.value}
              </p>
              <p className="pb-1 text-[11px] text-slate-400">{stat.note}</p>
            </div>
          </article>
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-bold">توزيع حالات الطلبات</h3>
              <p className="mt-1 text-xs text-slate-500">إحصائية حية من الخادم</p>
            </div>
            <button
              onClick={() => onNavigate("orders")}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              إدارة الطلبات
            </button>
          </div>
          <div className="mt-7 flex h-48 items-end justify-between gap-3 border-b border-slate-100 px-2">
            {statusBuckets.map((item) => (
              <div
                key={item.status}
                className="flex h-full flex-1 flex-col items-center justify-end gap-2"
              >
                <div className="flex h-[85%] w-full items-end justify-center">
                  <div
                    aria-label={`${item.count} طلب`}
                    className="w-full max-w-10 rounded-t-lg bg-emerald-600 transition-all hover:opacity-80"
                    style={{ height: `${Math.max(8, Math.round((item.count / maxBucket) * 100))}%` }}
                  />
                </div>
                <span className="pb-2 text-[10px] text-slate-500 sm:text-xs">
                  {item.label} ({item.count})
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
            <span className="size-2 rounded-full bg-emerald-600" />
            إجمالي الطلبات المسجلة
            <span className="mr-auto font-bold text-slate-700">
              {allOrders.length} طلب
            </span>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-bold">طلبات تحتاج مراجعة</h3>
              <p className="mt-1 text-xs text-slate-500">
                راجع الطلبات الجديدة
              </p>
            </div>
            <span className="grid size-8 place-items-center rounded-full bg-amber-50 text-sm font-bold text-amber-700">
              {pendingApplications.length}
            </span>
          </div>
          <div className="mt-4 divide-y divide-slate-100">
            {pendingApplications.slice(0, 3).map((application) => (
              <button
                key={application.id}
                className="flex w-full items-center gap-3 py-3 text-right transition hover:bg-slate-50"
                onClick={() => onNavigate("applications")}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-xs font-bold text-slate-600">
                  {application.kind === "مطعم" ? "مط" : "كب"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">
                    {application.name}
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">
                    {application.kind} · {application.submittedAt}
                  </span>
                </span>
                <Icon name="arrow" className="size-4 shrink-0 text-slate-400" />
              </button>
            ))}
            {pendingApplications.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-500">
                لا توجد طلبات معلقة.
              </p>
            )}
          </div>
          <button
            className="mt-2 w-full rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            onClick={() => onNavigate("applications")}
          >
            عرض كل الطلبات
          </button>
        </section>
      </div>

      <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="font-bold">أحدث الطلبات</h3>
            <p className="mt-1 text-xs text-slate-500">
              آخر الطلبات الواردة إلى المنصة
            </p>
          </div>
          <button
            className="text-sm font-bold text-emerald-700 hover:text-emerald-800"
            onClick={() => onNavigate("orders")}
          >
            كل الطلبات
          </button>
        </div>
        <OrderTable orders={orders} />
      </section>
    </>
  );
}

function ApplicationsTable({
  applications,
  onDecision,
}: {
  applications: Application[];
  onDecision: (id: string, status: "APPROVED" | "REJECTED") => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 p-5">
        <div>
          <h3 className="font-bold">طلبات التسجيل</h3>
          <p className="mt-1 text-xs text-slate-500">
            الطلبات الواردة من بوابتي المطاعم والكباتن.
          </p>
        </div>
        <span className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
          {applications.filter((item) => item.status === "PENDING").length} قيد
          المراجعة
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1000px] text-right text-sm">
          <thead className="border-b border-slate-100 text-xs font-semibold text-slate-500">
            <tr>
              <th className="px-5 py-3">رقم الطلب</th>
              <th className="px-5 py-3">مقدم الطلب</th>
              <th className="px-5 py-3">النوع</th>
              <th className="px-5 py-3">بيانات التواصل</th>
              <th className="px-5 py-3">الوثائق</th>
              <th className="px-5 py-3">تاريخ التقديم</th>
              <th className="px-5 py-3">الحالة</th>
              <th className="px-5 py-3">الإجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {applications.map((application) => (
              <tr key={application.id}>
                <td className="px-5 py-4 font-semibold">{application.id}</td>
                <td className="px-5 py-4">{application.name}</td>
                <td className="px-5 py-4 text-slate-600">{application.kind}</td>
                <td className="max-w-72 px-5 py-4 text-slate-600">{application.contact}</td>
                <td className="px-5 py-4">
                  <div className="grid gap-1">
                    {application.documents.map((document) => (
                      <a
                        key={document.id}
                        href={`/api/applications/${application.id}/documents/${document.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-semibold text-sky-700 underline"
                      >
                        {documentTypeLabels[document.documentType] ?? document.originalName}
                        {" · "}
                        {document.originalName}
                      </a>
                    ))}
                    {application.documents.length === 0 && (
                      <span className="text-xs text-rose-700">لا توجد وثائق مرفقة</span>
                    )}
                  </div>
                </td>
                <td className="px-5 py-4 text-slate-500">
                  {application.submittedAt}
                </td>
                <td className="px-5 py-4">
                  <ApplicationStatusBadge status={application.status} />
                  {application.rejectionReason && (
                    <p className="mt-2 max-w-48 text-xs text-rose-700">
                      سبب الرفض: {application.rejectionReason}
                    </p>
                  )}
                </td>
                <td className="px-5 py-4">
                  {application.status === "PENDING" ? (
                    <div className="flex items-center gap-2">
                      <button
                        aria-label={`قبول ${application.name}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
                        onClick={() =>
                          onDecision(application.id, "APPROVED")
                        }
                      >
                        <Icon name="check" className="size-3.5" />
                        قبول
                      </button>
                      <button
                        aria-label={`رفض ${application.name}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                        onClick={() => onDecision(application.id, "REJECTED")}
                      >
                        <Icon name="reject" className="size-3.5" />
                        رفض
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">تمت المراجعة</span>
                  )}
                </td>
              </tr>
            ))}
            {applications.length === 0 && (
              <tr>
                <td colSpan={8} className="px-5 py-12 text-center text-slate-500">
                  لا توجد نتائج مطابقة.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const documentTypeLabels: Record<string, string> = {
  business_license: "السجل التجاري",
  owner_identity: "هوية المالك",
  restaurant_image: "صورة المطعم",
  captain_identity: "هوية الكابتن",
  driving_license: "رخصة القيادة",
  vehicle_registration: "استمارة المركبة",
  insurance: "التأمين",
  other: "وثيقة أخرى",
};

const weekdays = [
  "الأحد",
  "الإثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];

function blankHours(): BranchHour[] {
  return weekdays.map((_, weekday) => ({
    weekday,
    opensAt: "09:00",
    closesAt: "23:00",
    isClosed: false,
  }));
}

function branchPayload(branch: RestaurantBranch): BranchPayload {
  return {
    name: branch.name,
    addressLine: branch.addressLine,
    city: branch.city,
    latitude: branch.latitude,
    longitude: branch.longitude,
    deliveryRadiusKm: branch.deliveryRadiusKm,
    isOpen: branch.isOpen,
    isActive: branch.isActive,
    openingHours: branch.openingHours.length === 7 ? branch.openingHours : blankHours(),
    deliveryZones: branch.deliveryZones.map((zone) => ({
      name: zone.name,
      latitude: zone.latitude,
      longitude: zone.longitude,
      radiusMeters: zone.radiusMeters,
      deliveryFee: zone.deliveryFee,
      minimumOrderAmount: zone.minimumOrderAmount,
      isActive: zone.isActive,
    })),
  };
}

function newBranch(): RestaurantBranch {
  return {
    id: "",
    name: "فرع جديد",
    addressLine: "",
    city: "",
    latitude: 0,
    longitude: 0,
    deliveryRadiusKm: 10,
    isOpen: false,
    isActive: true,
    openingHours: blankHours(),
    deliveryZones: [{
      name: "منطقة رئيسية",
      latitude: 0,
      longitude: 0,
      radiusMeters: 10000,
      deliveryFee: 0,
      minimumOrderAmount: 0,
      isActive: true,
    }],
  };
}

function RestaurantOperations({
  restaurants,
  onSave,
}: {
  restaurants: AdminRestaurant[];
  onSave: (restaurantId: string, branchId: string | null, input: BranchPayload) => Promise<void>;
}) {
  const [creatingFor, setCreatingFor] = useState<string | null>(null);
  const [draftBranch, setDraftBranch] = useState<RestaurantBranch | null>(null);

  return (
    <div className="space-y-5">
      {restaurants.map((restaurant) => (
        <section key={restaurant.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold">{restaurant.name}</h3>
              <p className="mt-1 text-xs text-slate-500">
                رقم المطعم {restaurant.id} · {restaurant.status}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (creatingFor === restaurant.id) {
                  setCreatingFor(null);
                  setDraftBranch(null);
                } else {
                  setCreatingFor(restaurant.id);
                  setDraftBranch(newBranch());
                }
              }}
              className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white"
            >
              إضافة فرع
            </button>
          </div>
          <div className="mt-4 grid gap-4">
            {restaurant.branches.map((branch) => (
              <BranchEditor
                key={branch.id}
                restaurantId={restaurant.id}
                branch={branch}
                isNew={false}
                onSave={onSave}
              />
            ))}
            {creatingFor === restaurant.id && (
              <BranchEditor
                key={`new-${restaurant.id}`}
                restaurantId={restaurant.id}
                branch={draftBranch ?? newBranch()}
                isNew
                onSave={async (...args) => {
                  await onSave(...args);
                  setCreatingFor(null);
                  setDraftBranch(null);
                }}
              />
            )}
            {restaurant.branches.length === 0 && creatingFor !== restaurant.id && (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                لا توجد فروع مسجلة لهذا المطعم.
              </p>
            )}
          </div>
        </section>
      ))}
      {restaurants.length === 0 && (
        <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          لا توجد مطاعم معتمدة لإدارة فروعها.
        </p>
      )}
    </div>
  );
}

function BranchEditor({
  restaurantId,
  branch,
  isNew,
  onSave,
}: {
  restaurantId: string;
  branch: RestaurantBranch;
  isNew: boolean;
  onSave: (restaurantId: string, branchId: string | null, input: BranchPayload) => Promise<void>;
}) {
  const [form, setForm] = useState(() => branchPayload(branch));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave(restaurantId, isNew ? null : branch.id, form);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "تعذر حفظ إعدادات الفرع");
    } finally {
      setBusy(false);
    }
  }

  function updateZone(index: number, patch: Partial<DeliveryZone>) {
    setForm((current) => ({
      ...current,
      deliveryZones: current.deliveryZones.map((zone, zoneIndex) =>
        zoneIndex === index ? { ...zone, ...patch } : zone,
      ),
    }));
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="font-semibold">{isNew ? "بيانات الفرع الجديد" : form.name}</h4>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm((current) => ({
                ...current,
                isActive: event.target.checked,
                isOpen: event.target.checked && current.isOpen,
              }))}
            />
            الفرع مفعّل
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.isOpen}
              disabled={!form.isActive}
              onChange={(event) => setForm((current) => ({ ...current, isOpen: event.target.checked }))}
            />
            استقبال الطلبات
          </label>
        </div>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-sm">اسم الفرع
          <input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="rounded-lg border bg-white p-2" />
        </label>
        <label className="grid gap-1 text-sm">المدينة
          <input required value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} className="rounded-lg border bg-white p-2" />
        </label>
        <label className="grid gap-1 text-sm md:col-span-2">العنوان
          <input required value={form.addressLine} onChange={(event) => setForm({ ...form, addressLine: event.target.value })} className="rounded-lg border bg-white p-2" />
        </label>
        <label className="grid gap-1 text-sm">خط العرض
          <input required type="number" step="any" min="-90" max="90" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: Number(event.target.value) })} className="rounded-lg border bg-white p-2" />
        </label>
        <label className="grid gap-1 text-sm">خط الطول
          <input required type="number" step="any" min="-180" max="180" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: Number(event.target.value) })} className="rounded-lg border bg-white p-2" />
        </label>
        <label className="grid gap-1 text-sm">نطاق التشغيل (كم)
          <input required type="number" step="0.1" min="0.1" max="200" value={form.deliveryRadiusKm} onChange={(event) => setForm({ ...form, deliveryRadiusKm: Number(event.target.value) })} className="rounded-lg border bg-white p-2" />
        </label>
      </div>

      <div className="mt-5">
        <h5 className="text-sm font-semibold">ساعات الفتح والإغلاق</h5>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {form.openingHours.map((day) => (
            <div key={day.weekday} className="rounded-lg border bg-white p-3">
              <label className="flex items-center justify-between text-sm font-medium">
                {weekdays[day.weekday]}
                <input
                  type="checkbox"
                  checked={day.isClosed}
                  onChange={(event) => setForm((current) => ({
                    ...current,
                    openingHours: current.openingHours.map((item) =>
                      item.weekday === day.weekday ? { ...item, isClosed: event.target.checked } : item,
                    ),
                  }))}
                />
                <span className="text-xs text-slate-500">مغلق</span>
              </label>
              {!day.isClosed && (
                <div className="mt-2 flex gap-2">
                  <input aria-label={`وقت الفتح ${weekdays[day.weekday]}`} type="time" value={day.opensAt} onChange={(event) => setForm((current) => ({
                    ...current,
                    openingHours: current.openingHours.map((item) =>
                      item.weekday === day.weekday ? { ...item, opensAt: event.target.value } : item,
                    ),
                  }))} className="min-w-0 rounded border p-1 text-sm" />
                  <input aria-label={`وقت الإغلاق ${weekdays[day.weekday]}`} type="time" value={day.closesAt} onChange={(event) => setForm((current) => ({
                    ...current,
                    openingHours: current.openingHours.map((item) =>
                      item.weekday === day.weekday ? { ...item, closesAt: event.target.value } : item,
                    ),
                  }))} className="min-w-0 rounded border p-1 text-sm" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5">
        <div className="flex items-center justify-between gap-2">
          <h5 className="text-sm font-semibold">مناطق التوصيل</h5>
          <button
            type="button"
            onClick={() =>
              setForm((current) => ({
                ...current,
                deliveryZones: [...current.deliveryZones, {
                  name: "",
                  latitude: form.latitude,
                  longitude: form.longitude,
                  radiusMeters: Math.round(form.deliveryRadiusKm * 1000),
                  deliveryFee: 0,
                  minimumOrderAmount: 0,
                  isActive: true,
                }],
              }))
            }
            className="rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold"
          >
            إضافة منطقة
          </button>
        </div>
        <div className="mt-2 grid gap-3">
          {form.deliveryZones.map((zone, index) => (
            <div key={`zone-${zone.name}-${index}`} className="grid gap-2 rounded-lg border bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
              <input aria-label="اسم منطقة التوصيل" required placeholder="اسم المنطقة" value={zone.name} onChange={(event) => updateZone(index, { name: event.target.value })} className="rounded border p-2 text-sm" />
              <input aria-label="نصف قطر المنطقة بالأمتار" required type="number" min="100" max="200000" value={zone.radiusMeters} onChange={(event) => updateZone(index, { radiusMeters: Number(event.target.value) })} className="rounded border p-2 text-sm" />
              <input aria-label="خط عرض المنطقة" required type="number" step="any" min="-90" max="90" value={zone.latitude} onChange={(event) => updateZone(index, { latitude: Number(event.target.value) })} className="rounded border p-2 text-sm" />
              <input aria-label="خط طول المنطقة" required type="number" step="any" min="-180" max="180" value={zone.longitude} onChange={(event) => updateZone(index, { longitude: Number(event.target.value) })} className="rounded border p-2 text-sm" />
              <input aria-label="رسوم التوصيل" required type="number" min="0" step="0.01" value={zone.deliveryFee} onChange={(event) => updateZone(index, { deliveryFee: Number(event.target.value) })} className="rounded border p-2 text-sm" />
              <input aria-label="الحد الأدنى للطلب" required type="number" min="0" step="0.01" value={zone.minimumOrderAmount} onChange={(event) => updateZone(index, { minimumOrderAmount: Number(event.target.value) })} className="rounded border p-2 text-sm" />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={zone.isActive} onChange={(event) => updateZone(index, { isActive: event.target.checked })} />
                نشطة
              </label>
              <button
                type="button"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    deliveryZones: current.deliveryZones.filter(
                      (_, zoneIndex) => zoneIndex !== index,
                    ),
                  }))
                }
                className="text-right text-sm font-semibold text-rose-700"
              >
                حذف المنطقة
              </button>
            </div>
          ))}
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      <button disabled={busy} className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
        {busy ? "جارٍ الحفظ..." : isNew ? "إنشاء الفرع" : "حفظ إعدادات الفرع"}
      </button>
    </form>
  );
}

function CaptainsPanel({
  captains,
  onUpdateStatus,
}: {
  captains: AdminCaptain[];
  onUpdateStatus: (
    id: string,
    body: { availabilityStatus?: string; verificationStatus?: string },
  ) => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 p-5">
        <h3 className="font-bold">إدارة الكباتن</h3>
        <p className="mt-1 text-xs text-slate-500">
          البيانات الحية من الخادم ({captains.length} كابتن).
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-right text-sm">
          <thead className="border-b border-slate-100 text-xs font-semibold text-slate-500">
            <tr>
              <th className="px-5 py-3">الكابتن</th>
              <th className="px-5 py-3">الهاتف</th>
              <th className="px-5 py-3">المركبة</th>
              <th className="px-5 py-3">التوفر</th>
              <th className="px-5 py-3">التوثيق</th>
              <th className="px-5 py-3">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {captains.map((c) => (
              <tr key={c.id}>
                <td className="px-5 py-4 font-semibold">{c.fullName}</td>
                <td className="px-5 py-4 text-slate-500">{c.phone}</td>
                <td className="px-5 py-4 text-slate-600">
                  {c.vehiclesCount ?? 0} مركبة · {c.deliveredOrdersCount ?? 0} توصيل
                </td>
                <td className="px-5 py-4">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                    {c.availabilityStatus}
                  </span>
                </td>
                <td className="px-5 py-4">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                    {c.verificationStatus}
                  </span>
                </td>
                <td className="px-5 py-4">
                  <div className="flex flex-wrap gap-2">
                    {c.verificationStatus !== "verified" && (
                      <>
                        <button
                          className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          onClick={() => onUpdateStatus(c.id, { verificationStatus: "verified" })}
                        >
                          توثيق
                        </button>
                        <button
                          className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-100"
                          onClick={() => onUpdateStatus(c.id, { verificationStatus: "rejected" })}
                        >
                          رفض
                        </button>
                      </>
                    )}
                    <button
                      className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      onClick={() =>
                        onUpdateStatus(c.id, {
                          availabilityStatus: c.availabilityStatus === "suspended" ? "offline" : "suspended",
                        })
                      }
                    >
                      {c.availabilityStatus === "suspended" ? "إلغاء الإيقاف" : "إيقاف"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {captains.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-12 text-center text-slate-500">
                  لا توجد نتائج مطابقة.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function CustomersPanel({
  customers,
  onUpdateStatus,
}: {
  customers: AdminUser[];
  onUpdateStatus: (id: string, status: string) => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 p-5">
        <h3 className="font-bold">إدارة العملاء</h3>
        <p className="mt-1 text-xs text-slate-500">
          البيانات الحية من الخادم ({customers.length} عميل).
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[660px] text-right text-sm">
          <thead className="border-b border-slate-100 text-xs font-semibold text-slate-500">
            <tr>
              <th className="px-5 py-3">العميل</th>
              <th className="px-5 py-3">الهاتف</th>
              <th className="px-5 py-3">البريد</th>
              <th className="px-5 py-3">الحالة</th>
              <th className="px-5 py-3">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {customers.map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-4 font-semibold">{u.fullName}</td>
                <td className="px-5 py-4 text-slate-500">{u.phone}</td>
                <td className="px-5 py-4 text-slate-600">{u.email ?? "—"}</td>
                <td className="px-5 py-4">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      u.status === "active"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {u.status === "active" ? "نشط" : u.status}
                  </span>
                </td>
                <td className="px-5 py-4">
                  <button
                    className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    onClick={() =>
                      onUpdateStatus(u.id, u.status === "active" ? "suspended" : "active")
                    }
                  >
                    {u.status === "active" ? "حظر" : "تفعيل"}
                  </button>
                </td>
              </tr>
            ))}
            {customers.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-12 text-center text-slate-500">
                  لا توجد نتائج مطابقة.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function FinancePanel({
  commissionRate,
  onRateChange,
  onSave,
  trialBalance,
  codCustody,
  adminProducts,
  settlements,
  restaurants,
  captains,
  onUpdateProductPrice,
  onUpdateRestaurantCommission,
  onRecordCodDeposit,
  onCreateSettlement,
  onPaySettlement,
}: {
  commissionRate: string;
  onRateChange: (value: string) => void;
  onSave: () => void;
  trialBalance: TrialBalanceAccount[];
  codCustody: CodCustodyRow[];
  adminProducts: AdminProduct[];
  settlements: SettlementItem[];
  restaurants: AdminRestaurant[];
  captains: AdminCaptain[];
  onUpdateProductPrice: (productId: string, appPrice: number) => Promise<void>;
  onUpdateRestaurantCommission: (restaurantId: string, percentageRate: number) => Promise<void>;
  onRecordCodDeposit: (captainId: string, amount: number, mode: "bank" | "netting") => Promise<void>;
  onCreateSettlement: (targetType: "restaurant" | "captain", targetId: string) => Promise<void>;
  onPaySettlement: (settlementId: string) => Promise<void>;
}) {
  const [targetType, setTargetType] = useState<"restaurant" | "captain">("restaurant");
  const [selectedTargetId, setSelectedTargetId] = useState("");
  const effectiveTargetId =
    selectedTargetId ||
    (targetType === "restaurant" ? restaurants[0]?.id ?? "" : captains[0]?.id ?? "");

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold">عهدة الكباتن النقدية وتوريدها للشركة (COD Custody)</h3>
            <p className="mt-1 text-xs text-slate-500">
              النقد المحصل عند الكابتن (حساب 1030) مقابل مستحقاته (2020) لتسويته وتوريده للشركة.
            </p>
          </div>
        </div>
        <div className="mt-4 space-y-3">
          {codCustody.map((row) => {
            const custodyVal = Number(row.codCustodyBalance || 0);
            const payableVal = Number(row.captainPayableBalance || 0);
            const owedVal = Number(row.netOwedToPlatform || 0);
            const cap = captains.find((c) => String(c.id) === String(row.captainId));
            return (
              <div
                key={row.captainId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4"
              >
                <div>
                  <p className="font-bold text-slate-800">
                    {cap?.fullName ?? `كابتن #${row.captainId}`}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    العهدة النقدية: <strong>{custodyVal.toFixed(3)} د.أ</strong> · مستحقات التوصيل:{" "}
                    <strong>{payableVal.toFixed(3)} د.أ</strong> · الصافي للشركة:{" "}
                    <strong className="text-emerald-700">{owedVal.toFixed(3)} د.أ</strong>
                  </p>
                </div>
                {custodyVal > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {payableVal > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void onRecordCodDeposit(row.captainId, Math.min(custodyVal, payableVal), "netting")
                        }
                        className="rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-200"
                      >
                        مقاصة مستحقات ({Math.min(custodyVal, payableVal).toFixed(3)} د.أ)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void onRecordCodDeposit(row.captainId, custodyVal, "bank")}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      توريد نقدي/بنكي للشركة ({custodyVal.toFixed(3)} د.أ)
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {codCustody.length === 0 && (
            <p className="text-sm text-slate-500">لا توجد عهدة نقدية مفتوحة على الكباتن حالياً.</p>
          )}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1fr_1.4fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="font-bold">التسويات المالية ومحاسبة المطاعم والكباتن ({settlements.length})</h3>

          <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
            <p className="text-xs font-bold text-slate-700">إنشاء تسوية جديدة للعمولات المعلقة (بعد خصم نسبة المنصة)</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <select
                value={targetType}
                onChange={(e) => {
                  setTargetType(e.target.value as "restaurant" | "captain");
                  setSelectedTargetId("");
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold"
              >
                <option value="restaurant">مطعم</option>
                <option value="captain">كابتن</option>
              </select>
              <select
                value={effectiveTargetId}
                onChange={(e) => setSelectedTargetId(e.target.value)}
                className="min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold"
              >
                {targetType === "restaurant"
                  ? restaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} (#{r.id})
                      </option>
                    ))
                  : captains.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} (#{c.id})
                      </option>
                    ))}
              </select>
              <button
                type="button"
                disabled={!effectiveTargetId}
                onClick={() => effectiveTargetId && void onCreateSettlement(targetType, effectiveTargetId)}
                className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                إنشاء تسوية
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {settlements.slice(0, 8).map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 last:border-0"
              >
                <div>
                  <p className="text-sm font-semibold">تسوية #{s.id}</p>
                  <p className="text-xs text-slate-500">
                    {s.restaurantId ? `مطعم #${s.restaurantId}` : `كابتن #${s.captainId}`} · {s.status}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-emerald-700">
                    {Number(s.totalAmount).toFixed(3)} {s.currencyCode || "JOD"}
                  </span>
                  {(s.status === "pending" || s.status === "processing") && (
                    <button
                      type="button"
                      onClick={() => void onPaySettlement(s.id)}
                      className="rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      اعتماد وسداد
                    </button>
                  )}
                </div>
              </div>
            ))}
            {settlements.length === 0 && (
              <p className="text-sm text-slate-500">لا توجد تسويات مسجلة بعد.</p>
            )}
          </div>
          <div className="mt-6 border-t border-slate-100 pt-5">
            <label className="block text-sm font-bold" htmlFor="commission-rate">
              نسبة العمولة الافتراضية
            </label>
            <div className="mt-3 flex gap-2">
              <div className="flex h-11 flex-1 items-center rounded-xl border border-slate-200 px-3 focus-within:border-emerald-500">
                <input
                  id="commission-rate"
                  className="w-full outline-none"
                  inputMode="decimal"
                  max="100"
                  min="0"
                  onChange={(event) => onRateChange(event.target.value)}
                  type="number"
                  value={commissionRate}
                />
                <span className="text-slate-400">%</span>
              </div>
              <button
                className="rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
                onClick={onSave}
              >
                حفظ
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="font-bold">ميزان المراجعة (Trial Balance - JOD)</h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="border-b border-slate-100 text-xs text-slate-500">
                <tr>
                  <th className="py-2">الحساب</th>
                  <th className="py-2">مدين</th>
                  <th className="py-2">دائن</th>
                  <th className="py-2">الرصيد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trialBalance.map((acc) => (
                  <tr key={acc.code}>
                    <td className="py-2.5 font-medium">
                      {acc.code} · {acc.name}
                    </td>
                    <td className="py-2.5 text-slate-600">{Number(acc.totalDebit ?? 0).toFixed(3)}</td>
                    <td className="py-2.5 text-slate-600">{Number(acc.totalCredit ?? 0).toFixed(3)}</td>
                    <td className="py-2.5 font-bold">{Number(acc.netBalance ?? 0).toFixed(3)}</td>
                  </tr>
                ))}
                {trialBalance.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      لا توجد قيود محاسبية بعد.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold">تسعير التطبيق للعملاء وعقود المطاعم</h3>
            <p className="mt-1 text-xs text-slate-500">
              المطعم يضع سعر الوجبة للشركة (Merchant Price) وتحدد الشركة سعر البيع للتطبيق (App Price) ونسبة العقد بحرية.
            </p>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[700px] text-right text-sm">
            <thead className="border-b border-slate-100 text-xs text-slate-500">
              <tr>
                <th className="py-2">المطعم</th>
                <th className="py-2">الوجبة</th>
                <th className="py-2">سعر المطعم (للشركة)</th>
                <th className="py-2">سعر التطبيق (للعميل)</th>
                <th className="py-2">فرق السعر للشركة</th>
                <th className="py-2">نسبة العقد</th>
                <th className="py-2">إجراءات الشركة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {adminProducts.map((p) => {
                const mPrice = Number(p.merchantPrice);
                const aPrice = Number(p.appPrice);
                const spread = aPrice - mPrice;
                return (
                  <tr key={p.id}>
                    <td className="py-2.5 font-medium">{p.restaurantName}</td>
                    <td className="py-2.5">{p.name}</td>
                    <td className="py-2.5 text-slate-700">{mPrice.toFixed(3)} د.أ</td>
                    <td className="py-2.5 font-bold text-emerald-700">{aPrice.toFixed(3)} د.أ</td>
                    <td className={`py-2.5 font-semibold ${spread >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                      {spread >= 0 ? `+${spread.toFixed(3)}` : spread.toFixed(3)} د.أ
                    </td>
                    <td className="py-2.5">{Number(p.contractCommissionRate).toFixed(2)}%</td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const raw = window.prompt(`أدخل سعر التطبيق الجديد لـ ${p.name} (سعر المطعم ${mPrice.toFixed(3)} د.أ):`, aPrice.toFixed(3));
                            if (raw === null) return;
                            const val = Number(raw);
                            if (Number.isFinite(val) && val >= 0) void onUpdateProductPrice(p.id, val);
                          }}
                          className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                        >
                          تعديل سعر التطبيق
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const raw = window.prompt(`أدخل نسبة عقد الشركة مع ${p.restaurantName} (%):`, String(p.contractCommissionRate));
                            if (raw === null) return;
                            const val = Number(raw);
                            if (Number.isFinite(val) && val >= 0 && val <= 100) void onUpdateRestaurantCommission(p.restaurantId, val);
                          }}
                          className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          تعديل نسبة العقد
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {adminProducts.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">لا توجد منتجات مسجلة.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function SettingsPanel({
  emailNotifications,
  onNotificationsChange,
  onSave,
  coupons,
  complaints,
  onCreateCoupon,
  onToggleCoupon,
  onUpdateCouponDetails,
  onDeleteCoupon,
  onResolveComplaint,
}: {
  emailNotifications: boolean;
  onNotificationsChange: (value: boolean) => void;
  onSave: () => void;
  coupons: AdminCoupon[];
  complaints: AdminComplaint[];
  onCreateCoupon: (input: { code: string; discountType: "percentage" | "fixed"; discountValue: number }) => void;
  onToggleCoupon: (id: string, isActive: boolean) => void;
  onUpdateCouponDetails: (id: string, input: { usageLimit?: number | null; endsAt?: string }) => void;
  onDeleteCoupon: (id: string) => void;
  onResolveComplaint: (id: string, status: "resolved" | "rejected") => void;
}) {
  const [couponCode, setCouponCode] = useState("");
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">("percentage");
  const [discountValue, setDiscountValue] = useState("10");
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [editUsageLimit, setEditUsageLimit] = useState("");
  const [editEndsAt, setEditEndsAt] = useState("");

  return (
    <div className="space-y-6">
      <section className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="font-bold">تفضيلات الإدارة</h3>
        <div className="mt-4 flex items-center justify-between gap-4 border-t border-slate-100 py-4">
          <div>
            <p className="font-semibold">إشعارات البريد الإلكتروني</p>
            <p className="mt-1 text-xs text-slate-500">
              تفعيل تنبيهات الطلبات والتسجيلات الجديدة.
            </p>
          </div>
          <button
            aria-checked={emailNotifications}
            aria-label="إشعارات البريد الإلكتروني"
            className={`relative h-7 w-12 rounded-full transition ${
              emailNotifications ? "bg-emerald-600" : "bg-slate-300"
            }`}
            onClick={() => onNotificationsChange(!emailNotifications)}
            role="switch"
          >
            <span
              className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${
                emailNotifications ? "right-1" : "right-6"
              }`}
            />
          </button>
        </div>
        <button
          className="mt-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800"
          onClick={onSave}
        >
          حفظ التفضيلات
        </button>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="font-bold">إدارة الكوبونات ({coupons.length})</h3>
        <form
          className="mt-4 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!couponCode.trim()) return;
            onCreateCoupon({
              code: couponCode.trim().toUpperCase(),
              discountType,
              discountValue: Number(discountValue) || 10,
            });
            setCouponCode("");
          }}
        >
          <input
            placeholder="رمز الكوبون (مثال: ZAAD20)"
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 px-3 text-sm"
            required
          />
          <select
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value as "percentage" | "fixed")}
            className="h-10 rounded-xl border border-slate-200 px-3 text-sm"
          >
            <option value="percentage">نسبة %</option>
            <option value="fixed">مبلغ ثابت</option>
          </select>
          <input
            type="number"
            min="1"
            value={discountValue}
            onChange={(e) => setDiscountValue(e.target.value)}
            className="h-10 w-24 rounded-xl border border-slate-200 px-3 text-sm"
            required
          />
          <button className="h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white">
            إنشاء كوبون
          </button>
        </form>
        <div className="mt-4 divide-y divide-slate-100">
          {coupons.map((c) => (
            <div key={c.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold">{c.code}</span>
                  <span className="mr-2 text-xs text-slate-500">
                    ({c.discountType === "percentage" ? `${c.discountValue}%` : `${c.discountValue} د.أ`})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    className="rounded-lg bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                    onClick={() => {
                      if (editingCouponId === c.id) {
                        setEditingCouponId(null);
                      } else {
                        setEditingCouponId(c.id);
                        setEditUsageLimit("");
                        setEditEndsAt(c.endsAt ? c.endsAt.slice(0, 10) : "");
                      }
                    }}
                  >
                    {editingCouponId === c.id ? "إغلاق" : "إدارة"}
                  </button>
                  <button
                    className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                      c.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                    }`}
                    onClick={() => onToggleCoupon(c.id, !c.isActive)}
                  >
                    {c.isActive ? "نشط (تعطيل)" : "معطل (تفعيل)"}
                  </button>
                  <button
                    className="rounded-lg bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    onClick={() => onDeleteCoupon(c.id)}
                  >
                    حذف
                  </button>
                </div>
              </div>
              {editingCouponId === c.id && (
                <form
                  className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    onUpdateCouponDetails(c.id, {
                      ...(editUsageLimit.trim() ? { usageLimit: Number(editUsageLimit) } : {}),
                      ...(editEndsAt ? { endsAt: new Date(editEndsAt).toISOString() } : {}),
                    });
                    setEditingCouponId(null);
                  }}
                >
                  <input
                    type="number"
                    min="1"
                    placeholder="حد الاستخدام"
                    value={editUsageLimit}
                    onChange={(e) => setEditUsageLimit(e.target.value)}
                    className="h-9 w-32 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  />
                  <input
                    type="date"
                    value={editEndsAt}
                    onChange={(e) => setEditEndsAt(e.target.value)}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  />
                  <button className="h-9 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white">
                    حفظ التعديل
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="font-bold">الشكاوى ({complaints.length})</h3>
        <div className="mt-4 divide-y divide-slate-100">
          {complaints.map((comp) => (
            <div key={comp.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div>
                <p className="font-semibold">
                  شكوى #{comp.id} · {comp.category ?? "عام"} ({comp.status})
                </p>
                <p className="text-xs text-slate-500">{comp.description ?? "—"}</p>
              </div>
              {comp.status === "open" || comp.status === "in_review" ? (
                <div className="flex gap-2">
                  <button
                    className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"
                    onClick={() => onResolveComplaint(comp.id, "resolved")}
                  >
                    حل الشكوى
                  </button>
                  <button
                    className="rounded-lg bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700"
                    onClick={() => onResolveComplaint(comp.id, "rejected")}
                  >
                    رفض
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-500">{comp.resolution ?? "مغلقة"}</span>
              )}
            </div>
          ))}
          {complaints.length === 0 && (
            <p className="py-4 text-sm text-slate-500">لا توجد شكاوى مسجلة.</p>
          )}
        </div>
      </section>
    </div>
  );
}
