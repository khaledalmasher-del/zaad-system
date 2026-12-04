'use strict';

const http = require('node:http');
const {
  UNIFIED_COA,
  getAccountingPolicies,
  updateAccountingPolicy,
} = require('./src/config/accountingPolicies');
const {
  buildOrderSnapshot,
  buildJe02OnlineOrderDelivered,
  buildJe03CodOrderDelivered,
} = require('./src/services/orderLifecycleAccounting');
const {
  generateTrialBalance,
  generateIncomeStatement,
} = require('./src/services/companyAndReportsAccounting');

const PORT = 4000;
const postedEntries = [];

function renderHtml() {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>نظام زاد المحاسبي — لوحة التحكم</title>
  <style>
    body { font-family: Tahoma, Arial, sans-serif; background: #f5f7fa; color: #1f2937; margin: 0; padding: 24px; }
    .container { max-width: 1200px; margin: auto; }
    h1 { color: #111827; margin-bottom: 6px; }
    .sub { color: #6b7280; margin-bottom: 24px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card { background: #fff; border-radius: 12px; padding: 18px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }
    .card h2 { margin-top: 0; font-size: 18px; border-bottom: 1px solid #e5e7eb; padding-bottom: 8px; }
    label { display: block; font-size: 13px; margin: 10px 0 4px; color: #374151; }
    input, select, button { width: 100%; padding: 8px 10px; border-radius: 8px; border: 1px solid #d1d5db; box-sizing: border-box; font-family: inherit; }
    button { background: #111827; color: #fff; border: none; cursor: pointer; margin-top: 12px; font-weight: bold; }
    button:hover { background: #374151; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 10px; }
    th, td { text-align: right; padding: 8px; border-bottom: 1px solid #e5e7eb; }
    th { background: #f9fafb; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; background: #e5e7eb; }
    .ok { color: #065f46; background: #d1fae5; }
    .msg { margin-top: 10px; font-size: 13px; color: #065f46; }
  </style>
</head>
<body>
  <div class="container">
    <h1>نظام زاد المحاسبي (ZAAD Accounting)</h1>
    <div class="sub">لوحة متابعة شجرة الحسابات الموحدة، السياسات التشغيلية، وميزان المراجعة المباشر (بالفلس / JOD)</div>

    <div class="grid">
      <div class="card">
        <h2>السياسات القابلة للتعديل</h2>
        <label>سقف عهدة الكابتن (فلس — 50000 = 50 دينار)</label>
        <input id="ceiling" type="number" />
        <label>وعاء الضريبة</label>
        <select id="taxBase">
          <option value="AFTER_DISCOUNT">AFTER_DISCOUNT (بعد الخصم)</option>
          <option value="BEFORE_DISCOUNT">BEFORE_DISCOUNT (قبل الخصم)</option>
        </select>
        <label>نسبة عربون الطلبات المسبقة (0 - 1)</label>
        <input id="depositRate" type="number" step="0.01" />
        <label>نسبة العمولة الاحتياطية (تُستخدم فقط إذا لم تُحدد نسبة خاصة للمطعم)</label>
        <input id="commRate" type="number" step="0.01" />
        <button onclick="savePolicies()">حفظ السياسات</button>
        <div id="policyMsg" class="msg"></div>
      </div>

      <div class="card">
        <h2>تجربة ترحيل طلب (JE-02 / JE-03)</h2>
        <label>قيمة الأصناف (فلس)</label>
        <input id="subtotal" type="number" value="10000" />
        <label>رسوم التوصيل (فلس)</label>
        <input id="delivery" type="number" value="1500" />
        <label>نسبة عمولة هذا المطعم (0 - 1)</label>
        <input id="orderCommRate" type="number" step="0.01" value="0.15" />
        <label>طريقة الدفع</label>
        <select id="payMethod">
          <option value="CASH">نقدي (COD - JE-03)</option>
          <option value="CARD">إلكتروني (CARD - JE-02)</option>
        </select>
        <button onclick="simulateOrder()">ترحيل قيد تجريبي</button>
        <div id="orderMsg" class="msg"></div>
      </div>

      <div class="card">
        <h2>ملخص قائمة الدخل (P&amp;L)</h2>
        <p>إجمالي الإيرادات: <strong id="rev">0</strong> فلس</p>
        <p>إجمالي المصروفات: <strong id="exp">0</strong> فلس</p>
        <p>صافي الربح: <strong id="net">0</strong> فلس</p>
        <p>حالة ميزان المراجعة: <span id="tbStatus" class="badge ok">متوازن</span></p>
      </div>
    </div>

    <div class="card" style="margin-bottom:24px;">
      <h2>ميزان المراجعة المباشر (Trial Balance)</h2>
      <table>
        <thead><tr><th>رقم الحساب</th><th>اسم الحساب</th><th>النوع</th><th>مدين (فلس)</th><th>دائن (فلس)</th></tr></thead>
        <tbody id="tbBody"></tbody>
      </table>
    </div>

    <div class="card">
      <h2>شجرة الحسابات الموحدة (UNIFIED_COA)</h2>
      <table>
        <thead><tr><th>رقم الحساب</th><th>الاسم العربي</th><th>الاسم الإنجليزي</th><th>النوع</th><th>الطبيعة</th></tr></thead>
        <tbody id="coaBody"></tbody>
      </table>
    </div>
  </div>

  <script>
    async function loadState() {
      const res = await fetch('/api/state');
      const data = await res.json();
      document.getElementById('ceiling').value = data.policies.captainCodCeilingFils;
      document.getElementById('taxBase').value = data.policies.taxBaseMode;
      document.getElementById('depositRate').value = data.policies.preOrderDepositRate;
      document.getElementById('commRate').value = data.policies.defaultCommissionRate;

      document.getElementById('rev').textContent = data.incomeStatement.totalRevenueFils;
      document.getElementById('exp').textContent = data.incomeStatement.totalExpenseFils;
      document.getElementById('net').textContent = data.incomeStatement.netProfitFils;
      document.getElementById('tbStatus').textContent = data.trialBalance.isBalanced ? 'متوازن' : 'غير متوازن';

      document.getElementById('tbBody').innerHTML = data.trialBalance.accounts.map(a =>
        '<tr><td>' + a.accountCode + '</td><td>' + a.nameAr + '</td><td>' + a.type + '</td><td>' + a.debitFils + '</td><td>' + a.creditFils + '</td></tr>'
      ).join('') || '<tr><td colspan="5">لا توجد قيود مرحلة بعد — جرّب ترحيل قيد تجريبي أعلاه</td></tr>';

      document.getElementById('coaBody').innerHTML = Object.values(data.coa).map(c =>
        '<tr><td>' + c.code + '</td><td>' + c.nameAr + '</td><td>' + c.nameEn + '</td><td>' + c.type + '</td><td>' + c.normalBalance + '</td></tr>'
      ).join('');
    }

    async function savePolicies() {
      const body = {
        captainCodCeilingFils: Number(document.getElementById('ceiling').value),
        taxBaseMode: document.getElementById('taxBase').value,
        preOrderDepositRate: Number(document.getElementById('depositRate').value),
        defaultCommissionRate: Number(document.getElementById('commRate').value),
      };
      const res = await fetch('/api/policies', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) });
      const data = await res.json();
      document.getElementById('policyMsg').textContent = data.ok ? 'تم حفظ السياسات بنجاح' : data.error;
      loadState();
    }

    async function simulateOrder() {
      const body = {
        subtotalFils: Number(document.getElementById('subtotal').value),
        deliveryFeeFils: Number(document.getElementById('delivery').value),
        commissionRate: Number(document.getElementById('orderCommRate').value),
        paymentMethod: document.getElementById('payMethod').value,
      };
      const res = await fetch('/api/simulate-order', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) });
      const data = await res.json();
      document.getElementById('orderMsg').textContent = data.ok ? 'تم ترحيل القيد #' + data.entryType : data.error;
      loadState();
    }

    loadState();
  </script>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(renderHtml());
  }

  if (req.method === 'GET' && req.url === '/api/state') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({
      coa: UNIFIED_COA,
      policies: getAccountingPolicies(),
      trialBalance: generateTrialBalance(postedEntries),
      incomeStatement: generateIncomeStatement(postedEntries),
    }));
  }

  if (req.method === 'POST' && (req.url === '/api/policies' || req.url === '/api/simulate-order')) {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      try {
        const body = JSON.parse(raw || '{}');
        if (req.url === '/api/policies') {
          for (const [k, v] of Object.entries(body)) {
            updateAccountingPolicy(k, v);
          }
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: true }));
        }
        const orderId = Date.now();
        const snap = buildOrderSnapshot({
          orderId,
          merchantId: 1,
          captainId: 9,
          customerId: 2,
          subtotalFils: body.subtotalFils,
          deliveryFeeFils: body.deliveryFeeFils,
          commissionRate: body.commissionRate ?? getAccountingPolicies().defaultCommissionRate,
          paymentMethod: body.paymentMethod,
        });
        const entry = body.paymentMethod === 'CARD'
          ? buildJe02OnlineOrderDelivered(snap, 'DELIVERED')
          : buildJe03CodOrderDelivered(snap, 'DELIVERED');
        postedEntries.push(entry);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: true, entryType: entry.entryType }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not Found');
});

server.listen(PORT, () => {
  console.log(`ZAAD Accounting Dashboard running at http://localhost:${PORT}`);
});
