# نظام زاد (ZAAD System)

منصة متكاملة لإدارة طلبات المطاعم والتوصيل، مبنية بمعمارية الخدمات المصغّرة (Microservices) مع نظام محاسبي مزدوج القيد، وبث لحظي، ولوحة إدارة، وتطبيقات Flutter.

## المكونات الرئيسية

| المكون | المسار | التقنية | الوصف |
|--------|--------|---------|-------|
| الخادم الرئيسي | `backend/` | Node.js + Express + PostgreSQL | المصادقة، الطلبات، المطاعم، الكباتن، العمولات، الدفع الإلكتروني، الزمن الحقيقي |
| خدمة المحاسبة | `accounting_service/` | Node.js + Express + PostgreSQL | دفتر أستاذ مزدوج القيد، ميزان المراجعة، كشوف الحساب، عهدة النقد (COD) |
| لوحة الإدارة | `web/admin/` | Next.js + TypeScript + Tailwind | إدارة الطلبات، المطاعم والفروع، الكباتن، العملاء، المالية، الكوبونات والشكاوى |
| تطبيق السائق | `mobile_driver/` | Flutter (Dart) | حالة التوفر، تفاصيل الطلب والخريطة، المحفظة والعهدة، سجل التوصيلات |
| تطبيق العميل | `mobile_customer/` | Flutter (Dart) | تصفح المطاعم، السلة، تتبع الطلبات |
| تطبيق المتجر | `mobile_store/` | Flutter (Dart) | استقبال الطلبات وإدارة القائمة |

## التشغيل السريع عبر Docker

```bash
docker compose up --build
```

- **Backend API:** `http://localhost:3000/api/v1`
- **Accounting Service:** `http://localhost:4000`
- **Web Admin:** `http://localhost:3001`

## الاختبارات الآلية

```bash
node --test backend/test/auth.test.js backend/test/business-onboarding.test.js backend/test/orders.test.js backend/test/restaurant-ops.test.js backend/test/finance.test.js backend/test/users-captains-admin.test.js backend/test/realtime.test.js backend/test/payments.test.js accounting_service/test/accounting.test.js
```
