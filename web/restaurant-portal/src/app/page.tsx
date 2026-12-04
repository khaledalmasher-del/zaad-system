'use client';

import React, { useState, useRef } from 'react';
import {
  ChefHat,
  ArrowRight,
  ArrowLeft,
  Utensils,
  Calculator,
  CalendarCheck,
  ShieldCheck,
  Bike,
  Wallet,
  Store,
  Smartphone,
  CheckCircle2,
  Camera,
  Upload,
  RotateCcw,
  BellRing,
  ChevronDown,
  MapPin,
  Phone,
  Sparkles,
  FileCheck2,
  Clock,
  Menu,
  X,
} from 'lucide-react';

type ActiveView = 'landing' | 'register';

interface RegistrationFormData {
  kitchenName: string;
  chefName: string;
  phone: string;
  email: string;
  password: string;
  city: string;
  neighborhood: string;
  addressLine: string;
  deliveryZoneName: string;
  latitude: string;
  longitude: string;
  deliveryRadiusKm: string;
  openingTime: string;
  closingTime: string;
  kitchenType: string;
  specialties: string[];
  licenseStatus: string;
  notes: string;
}

const apiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1';

const SPECIALTY_OPTIONS = [
  { id: 'mansaf', label: 'منسف وأكلات شعبية أردنية' },
  { id: 'mahashi', label: 'محاشي ودوالي وملفوف' },
  { id: 'grills', label: 'مشاوي بيتية وشاورما' },
  { id: 'pastries', label: 'معمول وكنافة وحلويات شرقية' },
  { id: 'healthy', label: 'وجبات صحية ودايت' },
  { id: 'frozen', label: 'مفرزنات جاهزة للقلي (كبة / سمبوسك)' },
  { id: 'banquets', label: 'ولائم وعزائم عائلية كبيرة' },
  { id: 'breakfast', label: 'فطور عربي وشامي تقليدي' },
];

const JORDAN_CITIES = [
  'عمّان - الغربية (عبدون، الصويفية، دابوق، خلدا)',
  'عمّان - الشمالية (الجبيهة، صويلح، تلاع العلي، الشميساني)',
  'عمّان - الشرقية والجنوبية (ماركا، مرج الحمام، المقابلين)',
  'الزرقاء والرصيفة',
  'إربد',
  'العقبة',
  'السلط والبلقاء',
  'مأدبا',
  'الكرك',
  'جرش وعجلون',
];

const FAQS = [
  {
    q: 'هل أحتاج إلى محل أو واجهة مطعم تجاري للانضمام إلى زاد؟',
    a: 'لا أبداً! تُمكّن منصة زاد المطابخ المنزلية المرخصة والأسر المنتجة والمطابخ السحابية في الأردن من العمل مباشرة من مطبخ المنزل دون أي تكاليف إيجار أو تأسيس محل.',
  },
  {
    q: 'كيف تحمي الدفعة المقدمة (20%) مطبخي من الإلغاء؟',
    a: 'في الطلبات المسبقة والولائم الكبيرة، تقوم زاد بتحصيل دفعة التزام مقدمة بنسبة 20% من العميل عند تأكيد الطلب لضمان جدية الحجز وحماية تكلفة المواد الأولية لمطبخك.',
  },
  {
    q: 'كيف ومتى أستلم أرباحي بالدينار الأردني؟',
    a: 'تُتابع جميع طلباتك المكتملة لحظياً داخل تطبيق شركاء المطبخ، وتُحوّل أرباحك أسبوعياً بالدينار الأردني عبر خدمة كليك (CliQ) أو التحويل البنكي المباشر.',
  },
  {
    q: 'هل يمكنني إيقاف استقبال الطلبات مؤقتاً عند انشغالي أو سفري؟',
    a: 'نعم، لديك مرونة كاملة بنسبة 100%. يمكنك تغيير حالة مطبخك بين (مفتوح / مشغول / مغلق) في أي لحظة، وتحديد الحد الأقصى للوجبات المتاحة يومياً لكل صنف.',
  },
];

export default function ZaadKitchenPartnersPage() {
  const [activeView, setActiveView] = useState<ActiveView>('landing');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [avgOrderValue, setAvgOrderValue] = useState<number>(16);
  const [ordersPerDay, setOrdersPerDay] = useState<number>(8);
  const [daysPerWeek, setDaysPerWeek] = useState<number>(5);

  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const [formData, setFormData] = useState<RegistrationFormData>({
    kitchenName: '',
    chefName: '',
    phone: '',
    email: '',
    password: '',
    city: JORDAN_CITIES[0],
    neighborhood: '',
    addressLine: '',
    deliveryZoneName: 'وسط عمّان',
    latitude: '31.9539',
    longitude: '35.9106',
    deliveryRadiusKm: '8',
    openingTime: '09:00',
    closingTime: '23:00',
    kitchenType: 'مطبخ منزلي',
    specialties: ['mansaf'],
    licenseStatus: 'مرخص / أسرة منتجة',
    notes: '',
  });
  const [businessLicenseFile, setBusinessLicenseFile] = useState<File | null>(null);
  const [ownerIdentityFile, setOwnerIdentityFile] = useState<File | null>(null);
  const [kitchenImageFile, setKitchenImageFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedRefCode, setSubmittedRefCode] = useState<string | null>(null);

  const weeklyEarnings = avgOrderValue * ordersPerDay * daysPerWeek;
  const monthlyEarnings = Math.round(weeklyEarnings * 4.33);

  const goToRegister = () => {
    setMobileMenuOpen(false);
    setSubmittedRefCode(null);
    setFormError(null);
    setActiveView('register');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const goToLanding = (sectionId?: string) => {
    setMobileMenuOpen(false);
    setActiveView('landing');
    if (typeof window !== 'undefined') {
      if (sectionId) {
        setTimeout(() => {
          const el = document.getElementById(sectionId);
          el?.scrollIntoView({ behavior: 'smooth' });
        }, 60);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleSpecialty = (id: string) => {
    setFormData((prev) => {
      const exists = prev.specialties.includes(id);
      return {
        ...prev,
        specialties: exists
          ? prev.specialties.filter((item) => item !== id)
          : [...prev.specialties, id],
      };
    });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.kitchenName.trim() || !formData.chefName.trim()) {
      setFormError('يرجى إدخال اسم المطبخ والاسم الكامل للشيف المسؤول.');
      return;
    }

    const cleanPhone = formData.phone.replace(/\s+/g, '');
    const jordanPhoneRegex = /^(077|078|079)\d{7}$/;
    if (!jordanPhoneRegex.test(cleanPhone)) {
      setFormError(
        'يرجى إدخال رقم هاتف أردني صحيح مكون من 10 خانات يبدأ بـ 077 أو 078 أو 079.'
      );
      return;
    }

    if (formData.password.length < 12) {
      setFormError('كلمة المرور لحساب المطبخ يجب أن تتكون من 12 حرفاً على الأقل.');
      return;
    }

    if (!formData.addressLine.trim() || !formData.deliveryZoneName.trim()) {
      setFormError('يرجى إدخال العنوان التفصيلي ومنطقة التوصيل الأساسية.');
      return;
    }

    if (formData.specialties.length === 0) {
      setFormError('يرجى اختيار تخصص واحد على الأقل من تخصصات مطبخك.');
      return;
    }

    if (!businessLicenseFile || !ownerIdentityFile || !kitchenImageFile) {
      setFormError('يرجى إرفاق جميع الوثائق المطلوبة: الترخيص/إثبات المطبخ، الهوية، وصورة المطبخ.');
      return;
    }

    try {
      const form = new FormData();
      form.set('applicantType', 'restaurant');
      form.set('fullName', formData.chefName.trim());
      form.set('restaurantName', formData.kitchenName.trim());
      form.set('phone', `+962${cleanPhone.slice(1)}`);
      if (formData.email.trim()) {
        form.set('email', formData.email.trim());
      }
      form.set('password', formData.password);
      form.set('city', formData.city);
      form.set('addressLine', formData.addressLine.trim());
      form.set('deliveryZoneName', formData.deliveryZoneName.trim());
      form.set('latitude', formData.latitude);
      form.set('longitude', formData.longitude);
      form.set('deliveryRadiusKm', formData.deliveryRadiusKm);
      form.set('openingTime', formData.openingTime);
      form.set('closingTime', formData.closingTime);

      form.append('documents', businessLicenseFile, businessLicenseFile.name);
      form.append('documents', ownerIdentityFile, ownerIdentityFile.name);
      form.append('documents', kitchenImageFile, kitchenImageFile.name);
      form.set('documentTypes', JSON.stringify(['business_license', 'owner_identity', 'restaurant_image']));

      const res = await fetch(`${apiBaseUrl}/applications`, { method: 'POST', body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.data?.id) {
        setFormError(json?.message || 'تعذر إرسال الطلب. يرجى التحقق من البيانات والوثائق المرفقة.');
        return;
      }
      setSubmittedRefCode(`ZAAD-K-${json.data.id}`);
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setFormError('تعذر الاتصال بالخادم لإرسال الطلب. تأكد من تشغيل الخادم ثم أعد المحاولة.');
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-white text-[#4A2C1D] font-sans antialiased selection:bg-[#E8D8C4] selection:text-[#4A2C1D]"
    >
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-[#E8D8C4]/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
          <button
            type="button"
            onClick={() => goToLanding()}
            className="flex items-center gap-3 text-right group cursor-pointer"
          >
            <div className="w-11 h-11 rounded-2xl bg-[#4A2C1D] flex items-center justify-center text-[#E8D8C4] shadow-md group-hover:scale-105 transition-transform">
              <ChefHat className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-2xl font-black tracking-tight text-[#4A2C1D]">
                  زاد ZAAD
                </span>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#F5EDE4] text-[#4A2C1D] border border-[#E8D8C4]">
                  شركاء المطبخ
                </span>
              </div>
              <p className="text-[11px] text-[#5C3A21] font-medium hidden sm:block">
                المنصة الأولى للأكل البيتي والمطابخ المنزلية في الأردن
              </p>
            </div>
          </button>

          {activeView === 'landing' ? (
            <nav className="hidden md:flex items-center gap-7 text-sm font-bold text-[#4A2C1D]/85">
              <button type="button" onClick={() => goToLanding('features')} className="hover:text-[#4A2C1D] transition-colors cursor-pointer">
                المميزات
              </button>
              <button type="button" onClick={() => goToLanding('apps-ecosystem')} className="hover:text-[#4A2C1D] transition-colors cursor-pointer">
                منظومة التطبيقات
              </button>
              <button type="button" onClick={() => goToLanding('calculator')} className="hover:text-[#4A2C1D] transition-colors cursor-pointer">
                حاسبة الأرباح
              </button>
              <button type="button" onClick={() => goToLanding('how-it-works')} className="hover:text-[#4A2C1D] transition-colors cursor-pointer">
                خطوات البدء
              </button>
              <button type="button" onClick={() => goToLanding('faq')} className="hover:text-[#4A2C1D] transition-colors cursor-pointer">
                الأسئلة الشائعة
              </button>
            </nav>
          ) : (
            <div className="hidden md:flex items-center gap-2 text-sm font-bold text-[#5C3A21]">
              <span className="px-3 py-1 rounded-full bg-[#F5EDE4] border border-[#E8D8C4]">
                نموذج انضمام شريك مطبخ جديد
              </span>
            </div>
          )}

          <div className="flex items-center gap-3">
            {activeView === 'landing' ? (
              <button
                type="button"
                onClick={goToRegister}
                className="inline-flex items-center gap-2 bg-[#4A2C1D] hover:bg-[#5C3A21] text-white font-bold text-sm px-5 py-3 rounded-2xl shadow-sm hover:shadow-md transition-all cursor-pointer"
              >
                <span>سجّل مطبخك الآن</span>
                <ArrowLeft className="w-4 h-4 text-[#E8D8C4]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => goToLanding()}
                className="inline-flex items-center gap-2 bg-[#F5EDE4] hover:bg-[#E8D8C4] text-[#4A2C1D] border border-[#C8A986] font-bold text-sm px-5 py-2.5 rounded-2xl transition-all cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة للرئيسية</span>
              </button>
            )}

            {activeView === 'landing' && (
              <button
                type="button"
                aria-label="القائمة"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="md:hidden p-2.5 rounded-xl text-[#4A2C1D] hover:bg-[#F5EDE4]"
              >
                {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            )}
          </div>
        </div>

        {activeView === 'landing' && mobileMenuOpen && (
          <div className="md:hidden bg-white border-b border-[#E8D8C4] px-4 pt-2 pb-5 space-y-2 shadow-lg">
            {[
              { id: 'features', label: 'المميزات' },
              { id: 'apps-ecosystem', label: 'منظومة التطبيقات' },
              { id: 'calculator', label: 'حاسبة الأرباح' },
              { id: 'how-it-works', label: 'خطوات البدء' },
              { id: 'faq', label: 'الأسئلة الشائعة' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goToLanding(item.id)}
                className="block w-full text-right px-4 py-2.5 rounded-xl font-bold text-[#4A2C1D] hover:bg-[#FAFAFA]"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {activeView === 'landing' && (
        <main>
          <section className="relative pt-14 pb-20 lg:pt-24 lg:pb-28 bg-white overflow-hidden">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
                <div className="lg:col-span-7 space-y-7">
                  <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-[#FAFAFA] border border-[#E8D8C4] shadow-sm">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#2E7D32] animate-pulse" />
                    <span className="text-xs sm:text-sm font-bold text-[#4A2C1D]">
                      نستقبل الآن انضمام المطابخ المنزلية في عمّان وكافة المحافظات
                    </span>
                  </div>

                  <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-black text-[#4A2C1D] leading-[1.28] tracking-tight">
                    حوّلي شغفكِ بالطبخ البيتي إلى{' '}
                    <span className="relative inline-block">
                      <span className="relative z-10">مصدر دخل مستدام</span>
                      <span className="absolute bottom-1.5 right-0 w-full h-3.5 bg-[#E8D8C4]/80 -z-0 rounded-md" />
                    </span>{' '}
                    مع منصة زاد
                  </h1>

                  <p className="text-base sm:text-lg text-[#5C3A21] leading-relaxed max-w-2xl font-medium">
                    انضمي إلى نخبة الطهاة والمطابخ المنزلية في الأردن. اطبخي وصفاتكِ
                    الأصيلة من راحة مطبخك، بينما تتكفل{' '}
                    <strong className="text-[#4A2C1D]">زاد (ZAAD)</strong> بالتسويق،
                    والطلبات المسبقة والفورية، والتوصيل الاحترافي لعملائك.
                  </p>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 pt-1">
                    <button
                      type="button"
                      onClick={goToRegister}
                      className="inline-flex items-center justify-center gap-3 bg-[#4A2C1D] hover:bg-[#5C3A21] text-white font-extrabold text-base px-8 py-4 rounded-2xl shadow-md hover:shadow-xl transition-all cursor-pointer"
                    >
                      <span>ابدأ التسجيل الآن</span>
                      <Utensils className="w-5 h-5 text-[#E8D8C4]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => goToLanding('calculator')}
                      className="inline-flex items-center justify-center gap-2.5 bg-[#FAFAFA] hover:bg-[#F5EDE4] text-[#4A2C1D] border-2 border-[#E8D8C4] font-bold text-base px-7 py-4 rounded-2xl transition-all cursor-pointer"
                    >
                      <Calculator className="w-5 h-5 text-[#5C3A21]" />
                      <span>احسب أرباحك المتوقعة</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-4 pt-6 border-t border-[#E8D8C4]/60 max-w-xl">
                    <div>
                      <div className="text-xl sm:text-2xl font-black text-[#4A2C1D]">0 دينار</div>
                      <div className="text-xs sm:text-sm text-[#5C3A21] font-medium">رسوم تأسيس أو إيجار محل</div>
                    </div>
                    <div>
                      <div className="text-xl sm:text-2xl font-black text-[#4A2C1D]">20%</div>
                      <div className="text-xs sm:text-sm text-[#5C3A21] font-medium">دفعة مقدمة لحماية الطلبات</div>
                    </div>
                    <div>
                      <div className="text-xl sm:text-2xl font-black text-[#2E7D32]">أسبوعي</div>
                      <div className="text-xs sm:text-sm text-[#5C3A21] font-medium">تحويل أرباح مضمون</div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 relative">
                  <div className="bg-[#FAFAFA] border-2 border-dashed border-[#C8A986] rounded-[32px] p-4 sm:p-5 shadow-lg">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-[#4A2C1D] text-xs font-bold border border-[#E8D8C4]">
                        <Camera className="w-3.5 h-3.5 text-[#C8A986]" />
                        <span>إطار صورة الشيف / المطبخ</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#4A2C1D] hover:bg-[#5C3A21] text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Upload className="w-3 h-3 text-[#E8D8C4]" />
                        <span>معاينة صورة</span>
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </div>

                    <div className="relative w-full aspect-[4/4.2] rounded-2xl bg-white border border-[#E8D8C4]/70 overflow-hidden flex flex-col items-center justify-center text-center p-6">
                      {previewImage ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={previewImage}
                            alt="معاينة صورة الشيف والمطبخ"
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => setPreviewImage(null)}
                            className="absolute top-3 left-3 inline-flex items-center gap-1.5 bg-white/95 hover:bg-white text-[#4A2C1D] text-xs font-bold px-3 py-1.5 rounded-xl shadow-md border border-[#E8D8C4] cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>إعادة ضبط الإطار</span>
                          </button>
                        </>
                      ) : (
                        <div className="flex flex-col items-center justify-center space-y-4">
                          <div className="w-24 h-24 rounded-full bg-[#F5EDE4] border-2 border-[#E8D8C4] flex items-center justify-center text-[#4A2C1D]">
                            <ChefHat className="w-11 h-11" />
                          </div>
                          <div className="space-y-1.5 max-w-xs">
                            <h3 className="text-lg font-extrabold text-[#4A2C1D]">أبرز هوية مطبخك أو طبقك المميز</h3>
                            <p className="text-xs sm:text-sm text-[#5C3A21] leading-relaxed">
                              مساحة مخصصة لعرض صورة الشيف أو أشهى الأطباق البيتية لإبراز الجودة والنظافة أمام العملاء.
                            </p>
                          </div>
                          <span className="inline-block text-xs font-bold text-[#4A2C1D] bg-[#FAFAFA] px-4 py-2 rounded-xl border border-[#E8D8C4]">
                            المقاس المقترح: 800 × 860 بكسل
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 bg-white rounded-2xl p-3.5 border border-[#E8D8C4] shadow-sm flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-[#2E7D32]/10 text-[#2E7D32] flex items-center justify-center shrink-0">
                          <BellRing className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-[#5C3A21]">طلب مسبق مؤكد • مطبخ أم تيم</div>
                          <div className="text-sm font-extrabold text-[#4A2C1D]">منسف أردني أصيل (4 أشخاص)</div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[#F5EDE4] text-[#4A2C1D] font-black text-xs shrink-0">
                        24.00 د.أ
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section id="features" className="py-20 lg:py-24 bg-[#FAFAFA] border-y border-[#E8D8C4]/60">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="text-center max-w-3xl mx-auto mb-16">
                <span className="inline-block px-4 py-1.5 rounded-full bg-white text-[#4A2C1D] font-bold text-xs border border-[#E8D8C4] mb-3">
                  لماذا تنضم إلى زاد؟
                </span>
                <h2 className="text-3xl sm:text-4xl font-black text-[#4A2C1D] mb-4">
                  كل ما تحتاجه لإدارة مطبخك المنزلي باحترافية
                </h2>
                <p className="text-[#5C3A21] text-base sm:text-lg font-medium">
                  صممنا منظومة تشغيل متكاملة تزيح عنك أعباء التسويق والتوصيل، لتتفرغ تماماً لإعداد أشهى الوجبات البيتية بجودة عالية.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {[
                  {
                    icon: CalendarCheck,
                    title: 'مرونة كاملة وتحكم بالكميات',
                    desc: 'تحكم تام في الطلبات الفورية والمجدولة مسبقاً. حدد أوقات التحضير والكميات المتاحة يومياً لكل طبق دون أي هدر في الطعام.',
                  },
                  {
                    icon: ShieldCheck,
                    title: 'حماية من الإلغاء ودفعة 20%',
                    desc: 'تسعير شفاف بالدينار الأردني مع تحصيل دفعة مقدمة 20% تلقائياً على الطلبات المسبقة والولائم لضمان جدية العميل وحماية تكلفة مكوناتك.',
                  },
                  {
                    icon: Bike,
                    title: 'أسطول توصيل جاهز بضغطة زر',
                    desc: 'اطلب كابتن زاد فور جاهزية الطلب دون الحاجة لتوظيف سائقين. فريقنا المدرب يوصل أطباقك ساخنة وطازجة لباب العميل.',
                  },
                  {
                    icon: Wallet,
                    title: 'تحويلات أرباح أسبوعية شفافة',
                    desc: 'تابع مبيعاتك لحظة بلحظة من لوحة تحكم المطبخ واستلم مستحقاتك أسبوعياً بانتظام عبر كليك (CliQ) أو التحويل البنكي.',
                  },
                ].map((feature, idx) => {
                  const Icon = feature.icon;
                  return (
                    <div
                      key={idx}
                      className="bg-white rounded-3xl p-7 border border-[#E8D8C4]/70 shadow-sm hover:shadow-md hover:-translate-y-1 transition-all group"
                    >
                      <div className="w-14 h-14 rounded-2xl bg-[#F5EDE4] text-[#4A2C1D] flex items-center justify-center mb-6 group-hover:bg-[#4A2C1D] group-hover:text-[#E8D8C4] transition-colors">
                        <Icon className="w-7 h-7" />
                      </div>
                      <h3 className="text-xl font-extrabold text-[#4A2C1D] mb-3">{feature.title}</h3>
                      <p className="text-sm text-[#5C3A21] leading-relaxed font-medium">{feature.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <section id="apps-ecosystem" className="py-20 lg:py-24 bg-white border-b border-[#E8D8C4]/60">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="text-center max-w-3xl mx-auto mb-14">
                <span className="inline-block px-4 py-1.5 rounded-full bg-[#F5EDE4] text-[#4A2C1D] font-bold text-xs border border-[#E8D8C4] mb-3">
                  مزايا منظومة تطبيقات زاد
                </span>
                <h2 className="text-3xl sm:text-4xl font-black text-[#4A2C1D] mb-4">
                  ثلاثة تطبيقات مترابطة تعمل بتناغم لنجاح مطبخك
                </h2>
                <p className="text-[#5C3A21] text-base sm:text-lg font-medium">
                  كل طلب على منصة زاد يمر بسلاسة تامة عبر تطبيقاتنا الثلاثة المتخصصة؛ من اكتشاف العميل لأطباقك، إلى تحضيرها في مطبخك، وحتى تسليمها عبر كابتن زاد.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
                {[
                  {
                    badge: 'تحكم الشريك',
                    title: 'تطبيق شركاء المطبخ (ZAAD Kitchen)',
                    subtitle: 'مركز القيادة المتكامل لإدارة مطبخك المنزلي',
                    icon: Store,
                    highlighted: true,
                    bullets: [
                      'إدارة المنيو والأسعار والكميات المتاحة يومياً بسهولة',
                      'جدولة الطلبات الفورية والحجوزات المسبقة للولائم',
                      'التحكم الفوري بحالة المطبخ (مفتوح / مشغول / مغلق)',
                      'متابعة المحفظة المالية والدفعات المقدمة (20%) لحظياً',
                    ],
                  },
                  {
                    badge: 'جذب العملاء',
                    title: 'تطبيق عملاء زاد (ZAAD App)',
                    subtitle: 'يربط آلاف عشاق الأكل البيتي بأطباقك يومياً',
                    icon: Smartphone,
                    highlighted: false,
                    bullets: [
                      'إمكانية الطلب الفوري أو الحجز المسبق للمناسبات',
                      'طرق دفع متعددة (كليك CliQ، البطاقات البنكية، كاش)',
                      'نظام تقييمات موثوق يبرز جودة مطبخك ويزيد مبيعاتك',
                      'تتبع حي لحالة الطلب يقلل المكالمات والاستفسارات',
                    ],
                  },
                  {
                    badge: 'لوجستيات ذكية',
                    title: 'تطبيق كباتن زاد (ZAAD Captain)',
                    subtitle: 'أسطول توصيل مخصص للحفاظ على جودة الأكل البيتي',
                    icon: Bike,
                    highlighted: false,
                    bullets: [
                      'إسناد تلقائي لأقرب كابتن فور اقتراب جاهزية الوجبة',
                      'حقائب حرارية مخصصة تحافظ على حرارة ونكهة الطعام',
                      'ملاحة دقيقة تغطي كافة أحياء عمّان والمحافظات',
                      'تسليم آمن برمز تحقق وتسوية مالية فورية وواضحة',
                    ],
                  },
                ].map((app, idx) => {
                  const Icon = app.icon;
                  return (
                    <div
                      key={idx}
                      className={`rounded-3xl p-8 border transition-all ${
                        app.highlighted
                          ? 'bg-[#4A2C1D] text-white border-[#4A2C1D] shadow-xl'
                          : 'bg-[#FAFAFA] text-[#4A2C1D] border-[#E8D8C4] shadow-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-6">
                        <div
                          className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                            app.highlighted
                              ? 'bg-[#E8D8C4] text-[#4A2C1D]'
                              : 'bg-white text-[#4A2C1D] border border-[#E8D8C4]'
                          }`}
                        >
                          <Icon className="w-7 h-7" />
                        </div>
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-bold ${
                            app.highlighted
                              ? 'bg-[#5C3A21] text-[#E8D8C4]'
                              : 'bg-[#F5EDE4] text-[#4A2C1D]'
                          }`}
                        >
                          {app.badge}
                        </span>
                      </div>

                      <h3 className="text-xl font-black mb-1.5">{app.title}</h3>
                      <p className={`text-sm mb-6 ${app.highlighted ? 'text-[#E8D8C4]' : 'text-[#5C3A21]'}`}>
                        {app.subtitle}
                      </p>

                      <ul className="space-y-3">
                        {app.bullets.map((b, bIdx) => (
                          <li key={bIdx} className="flex items-start gap-2.5 text-sm">
                            <CheckCircle2
                              className={`w-5 h-5 shrink-0 mt-0.5 ${
                                app.highlighted ? 'text-[#E8D8C4]' : 'text-[#2E7D32]'
                              }`}
                            />
                            <span className={app.highlighted ? 'text-white/95' : 'text-[#4A2C1D]'}>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <section id="calculator" className="py-20 lg:py-24 bg-[#FAFAFA] border-b border-[#E8D8C4]/60">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="text-center max-w-2xl mx-auto mb-12">
                <span className="inline-block px-4 py-1.5 rounded-full bg-white text-[#4A2C1D] font-bold text-xs border border-[#E8D8C4] mb-3">
                  حاسبة الدخل التقديرية
                </span>
                <h2 className="text-3xl sm:text-4xl font-black text-[#4A2C1D] mb-3">
                  احسب أرباح مطبخك بالدينار الأردني
                </h2>
                <p className="text-[#5C3A21] text-base font-medium">
                  حرّك المؤشرات أدناه لمحاكاة دخلك الأسبوعي والشهري المتوقع بناءً على جدول عملك.
                </p>
              </div>

              <div className="bg-white rounded-[32px] p-6 sm:p-10 border border-[#E8D8C4] shadow-lg grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 space-y-7">
                  <div>
                    <div className="flex justify-between items-center mb-2.5">
                      <label className="font-bold text-[#4A2C1D] text-sm sm:text-base">متوسط قيمة الطلب الواحد</label>
                      <span className="px-3 py-1 rounded-xl bg-[#F5EDE4] text-[#4A2C1D] font-black text-sm">
                        {avgOrderValue} دينار
                      </span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={45}
                      value={avgOrderValue}
                      onChange={(e) => setAvgOrderValue(Number(e.target.value))}
                      className="w-full accent-[#4A2C1D] cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-2.5">
                      <label className="font-bold text-[#4A2C1D] text-sm sm:text-base">عدد الطلبات المحضّرة يومياً</label>
                      <span className="px-3 py-1 rounded-xl bg-[#F5EDE4] text-[#4A2C1D] font-black text-sm">
                        {ordersPerDay} طلبات
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={25}
                      value={ordersPerDay}
                      onChange={(e) => setOrdersPerDay(Number(e.target.value))}
                      className="w-full accent-[#4A2C1D] cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-2.5">
                      <label className="font-bold text-[#4A2C1D] text-sm sm:text-base">أيام العمل في الأسبوع</label>
                      <span className="px-3 py-1 rounded-xl bg-[#F5EDE4] text-[#4A2C1D] font-black text-sm">
                        {daysPerWeek} أيام
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={7}
                      value={daysPerWeek}
                      onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                      className="w-full accent-[#4A2C1D] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="lg:col-span-5 bg-[#4A2C1D] text-white rounded-3xl p-7 sm:p-8 space-y-5">
                  <div className="text-xs font-bold tracking-wide text-[#E8D8C4]">إجمالي الدخل الشهري التقديري</div>
                  <div className="text-4xl sm:text-5xl font-black text-white">
                    {monthlyEarnings.toLocaleString()} د.أ
                  </div>
                  <div className="text-sm font-semibold text-[#E8D8C4]">
                    ≈ {weeklyEarnings.toLocaleString()} دينار أردني تُحوّل أسبوعياً
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={goToRegister}
                      className="w-full bg-[#E8D8C4] hover:bg-[#C8A986] text-[#2E1A10] font-black text-sm py-4 rounded-2xl transition-colors cursor-pointer"
                    >
                      ابدأ بتحقيق الأرباح من مطبخك
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section id="how-it-works" className="py-20 lg:py-24 bg-white">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="text-center max-w-2xl mx-auto mb-14">
                <span className="inline-block px-4 py-1.5 rounded-full bg-[#F5EDE4] text-[#4A2C1D] font-bold text-xs border border-[#E8D8C4] mb-3">
                  خطوات انضمام بسيطة
                </span>
                <h2 className="text-3xl sm:text-4xl font-black text-[#4A2C1D]">
                  أطلق مطبخك على زاد في 4 خطوات سهلة
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {[
                  { step: '01', title: 'قدّم طلبك إلكترونياً', desc: 'أكمل بيانات مطبخك وتخصصاتك في أقل من 3 دقائق عبر نموذج التسجيل.' },
                  { step: '02', title: 'اعتماد المنيو والجودة', desc: 'مكالمة تعريفية سريعة ومراجعة معايير التغليف وسلامة الغذاء مع فريقنا.' },
                  { step: '03', title: 'انطلق على تطبيق زاد', desc: 'انشر أطباقك المميزة وأسعارك بالدينار الأردني وجدول التحضير الخاص بك.' },
                  { step: '04', title: 'اطبخ واستلم أرباحك', desc: 'استقبل الطلبات وحضّرها بينما يتولى كباتن زاد التوصيل والتحويل الأسبوعي.' },
                ].map((item) => (
                  <div key={item.step} className="bg-[#FAFAFA] rounded-3xl p-7 border border-[#E8D8C4]">
                    <span className="inline-block px-3 py-1 rounded-xl bg-[#4A2C1D] text-[#E8D8C4] text-xs font-black mb-5">
                      الخطوة {item.step}
                    </span>
                    <h3 className="text-lg font-extrabold text-[#4A2C1D] mb-2">{item.title}</h3>
                    <p className="text-sm text-[#5C3A21] leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section id="faq" className="py-20 bg-[#FAFAFA] border-t border-[#E8D8C4]/60">
            <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="text-center mb-12">
                <span className="inline-block px-4 py-1.5 rounded-full bg-white text-[#4A2C1D] font-bold text-xs border border-[#E8D8C4] mb-3">
                  الأسئلة الشائعة
                </span>
                <h2 className="text-3xl font-black text-[#4A2C1D]">كل ما تود معرفته قبل الانضمام إلينا</h2>
              </div>

              <div className="space-y-3">
                {FAQS.map((faq, idx) => {
                  const isOpen = openFaqIndex === idx;
                  return (
                    <div key={idx} className="bg-white rounded-2xl border border-[#E8D8C4] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                        className="w-full px-6 py-5 text-right flex items-center justify-between gap-4 font-extrabold text-[#4A2C1D] text-base cursor-pointer"
                      >
                        <span>{faq.q}</span>
                        <ChevronDown className={`w-5 h-5 text-[#5C3A21] shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                      </button>
                      {isOpen && <div className="px-6 pb-5 text-sm text-[#5C3A21] leading-relaxed">{faq.a}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="py-16 bg-white">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="bg-[#4A2C1D] rounded-[32px] p-8 sm:p-14 text-center text-white space-y-6">
                <h2 className="text-2xl sm:text-4xl font-black">
                  جاهز لمشاركة وصفاتك الأصيلة مع آلاف العائلات في الأردن؟
                </h2>
                <p className="text-[#E8D8C4] max-w-2xl mx-auto text-base">
                  قدّم طلب تسجيل مطبخك خلال دقيقتين فقط، وسيتواصل معك فريق دعم الشركاء في عمّان خلال 24 ساعة.
                </p>
                <button
                  type="button"
                  onClick={goToRegister}
                  className="inline-flex items-center gap-2.5 bg-[#E8D8C4] hover:bg-[#C8A986] text-[#2E1A10] font-black text-base px-8 py-4 rounded-2xl transition-colors cursor-pointer"
                >
                  <span>سجّل مطبخك الآن</span>
                  <ArrowLeft className="w-5 h-5" />
                </button>
              </div>
            </div>
          </section>
        </main>
      )}

      {activeView === 'register' && (
        <main className="py-12 sm:py-16 bg-[#FAFAFA] min-h-[calc(100vh-80px)]">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            {submittedRefCode ? (
              <div className="bg-white rounded-[32px] p-8 sm:p-12 border border-[#E8D8C4] shadow-lg text-center space-y-6">
                <div className="w-20 h-20 rounded-full bg-[#2E7D32]/10 text-[#2E7D32] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-11 h-11" />
                </div>
                <div className="space-y-2">
                  <span className="inline-block px-3.5 py-1 rounded-full bg-[#F5EDE4] text-[#4A2C1D] text-xs font-extrabold">
                    تم استلام طلبك بنجاح
                  </span>
                  <h1 className="text-2xl sm:text-3xl font-black text-[#4A2C1D]">
                    أهلاً بك في عائلة زاد، {formData.chefName}!
                  </h1>
                  <p className="text-[#5C3A21] text-sm sm:text-base max-w-lg mx-auto leading-relaxed">
                    تم تسجيل طلب انضمام <strong className="text-[#4A2C1D]">{formData.kitchenName}</strong> بنجاح. سيتواصل معك فريق دعم الشركاء في عمّان عبر الهاتف أو واتساب خلال 24 ساعة لإتمام التفعيل.
                  </p>
                </div>

                <div className="bg-[#FAFAFA] rounded-2xl p-5 border border-[#E8D8C4] max-w-md mx-auto">
                  <div className="text-xs font-bold text-[#5C3A21]">الرقم المرجعي لطلب الانضمام</div>
                  <div dir="ltr" className="text-2xl font-black text-[#4A2C1D] tracking-wider mt-1">
                    {submittedRefCode}
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => goToLanding()}
                    className="inline-flex items-center gap-2 bg-[#4A2C1D] hover:bg-[#5C3A21] text-white font-bold px-7 py-3.5 rounded-2xl transition-colors cursor-pointer"
                  >
                    <ArrowRight className="w-4 h-4 text-[#E8D8C4]" />
                    <span>العودة إلى صفحة شركاء المطبخ</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-[32px] p-6 sm:p-10 border border-[#E8D8C4] shadow-lg">
                <div className="mb-8 border-b border-[#E8D8C4]/60 pb-6">
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#F5EDE4] text-[#4A2C1D] text-xs font-extrabold mb-3">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>نموذج تسجيل سريع خلال دقيقتين</span>
                  </span>
                  <h1 className="text-2xl sm:text-3xl font-black text-[#4A2C1D]">سجّل مطبخك كشريك في منصة زاد</h1>
                  <p className="text-sm sm:text-base text-[#5C3A21] mt-1.5">
                    أدخل بيانات مطبخك ومنطقتك في الأردن وأبرز تخصصاتك لتفعيل حسابك.
                  </p>
                </div>

                {formError && (
                  <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold">
                    {formError}
                  </div>
                )}

                <form onSubmit={handleFormSubmit} className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-sm font-bold text-[#4A2C1D] mb-2">اسم المطبخ أو العلامة التجارية *</label>
                      <input
                        type="text"
                        required
                        placeholder="مثال: مطبخ أم تيم للأكلات البيتية"
                        value={formData.kitchenName}
                        onChange={(e) => setFormData({ ...formData, kitchenName: e.target.value })}
                        className="w-full px-4 py-3.5 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-[#4A2C1D] mb-2">الاسم الكامل للشيف / المسؤول *</label>
                      <input
                        type="text"
                        required
                        placeholder="مثال: نادية المجالي"
                        value={formData.chefName}
                        onChange={(e) => setFormData({ ...formData, chefName: e.target.value })}
                        className="w-full px-4 py-3.5 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-sm font-bold text-[#4A2C1D] mb-2">رقم الهاتف الأردني (واتساب) *</label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-[#5C3A21] absolute right-4 top-1/2 -translate-y-1/2" />
                        <input
                          type="tel"
                          dir="ltr"
                          required
                          placeholder="079XXXXXXX"
                          value={formData.phone}
                          onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                          className="w-full pr-11 pl-4 py-3.5 text-right rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-[#4A2C1D] mb-2">المحافظة / المنطقة في عمّان *</label>
                      <div className="relative">
                        <MapPin className="w-4 h-4 text-[#5C3A21] absolute right-4 top-1/2 -translate-y-1/2" />
                        <select
                          value={formData.city}
                          onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                          className="w-full pr-11 pl-4 py-3.5 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium"
                        >
                          {JORDAN_CITIES.map((city) => (
                            <option key={city} value={city}>
                              {city}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-sm font-bold text-[#4A2C1D] mb-2">طبيعة عمل المطبخ</label>
                      <select
                        value={formData.kitchenType}
                        onChange={(e) => setFormData({ ...formData, kitchenType: e.target.value })}
                        className="w-full px-4 py-3.5 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium"
                      >
                        <option value="مطبخ منزلي">مطبخ منزلي</option>
                        <option value="أسرة منتجة">أسرة منتجة</option>
                        <option value="مطبخ سحابي">مطبخ سحابي (Cloud Kitchen)</option>
                        <option value="مخبوزات وحلويات منزلية">مخبوزات وحلويات منزلية</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-[#4A2C1D] mb-2">حالة الترخيص الصحي / المهني</label>
                      <div className="relative">
                        <FileCheck2 className="w-4 h-4 text-[#5C3A21] absolute right-4 top-1/2 -translate-y-1/2" />
                        <select
                          value={formData.licenseStatus}
                          onChange={(e) => setFormData({ ...formData, licenseStatus: e.target.value })}
                          className="w-full pr-11 pl-4 py-3.5 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium"
                        >
                          <option value="مرخص / أسرة منتجة">مرخص / شهادة أسرة منتجة</option>
                          <option value="قيد الإصدار">قيد الإصدار (أحتاج مساعدة فريق زاد)</option>
                          <option value="رخصة مطبخ تجاري">رخصة مطبخ تجاري</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-sm font-bold text-[#4A2C1D] mb-2">كلمة المرور لحساب المطبخ (12 حرفاً فأكثر) *</label>
                      <input
                        type="password"
                        required
                        placeholder="12 خانة على الأقل"
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        className="w-full px-4 py-3.5 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-[#4A2C1D] mb-2">البريد الإلكتروني (اختياري)</label>
                      <input
                        type="email"
                        dir="ltr"
                        placeholder="kitchen@example.com"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        className="w-full px-4 py-3.5 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium text-left"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-sm font-bold text-[#4A2C1D] mb-2">العنوان التفصيلي للفرع / المطبخ *</label>
                      <input
                        type="text"
                        required
                        placeholder="مثال: شارع المدينة المنورة، بناية 18"
                        value={formData.addressLine}
                        onChange={(e) => setFormData({ ...formData, addressLine: e.target.value })}
                        className="w-full px-4 py-3.5 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-[#4A2C1D] mb-2">نطاق التوصيل الأساسي *</label>
                      <input
                        type="text"
                        required
                        placeholder="مثال: خلدا وتلاع العلي"
                        value={formData.deliveryZoneName}
                        onChange={(e) => setFormData({ ...formData, deliveryZoneName: e.target.value })}
                        className="w-full px-4 py-3.5 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#4A2C1D] mb-1.5">وقت الفتح *</label>
                      <input
                        type="time"
                        required
                        value={formData.openingTime}
                        onChange={(e) => setFormData({ ...formData, openingTime: e.target.value })}
                        className="w-full px-3 py-3 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#4A2C1D] mb-1.5">وقت الإغلاق *</label>
                      <input
                        type="time"
                        required
                        value={formData.closingTime}
                        onChange={(e) => setFormData({ ...formData, closingTime: e.target.value })}
                        className="w-full px-3 py-3 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#4A2C1D] mb-1.5">نصف قطر التوصيل (كم)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="1"
                        max="50"
                        value={formData.deliveryRadiusKm}
                        onChange={(e) => setFormData({ ...formData, deliveryRadiusKm: e.target.value })}
                        className="w-full px-3 py-3 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#4A2C1D] mb-1.5">إحداثيات (خط العرض)</label>
                      <input
                        type="number"
                        step="any"
                        value={formData.latitude}
                        onChange={(e) => setFormData({ ...formData, latitude: e.target.value })}
                        className="w-full px-3 py-3 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4]">
                    <div>
                      <label className="block text-xs font-bold text-[#4A2C1D] mb-1.5">رخصة المهن / الأسرة المنتجة (PDF/صورة) *</label>
                      <input
                        type="file"
                        accept=".pdf,image/jpeg,image/png,image/webp"
                        required
                        onChange={(e) => setBusinessLicenseFile(e.target.files?.[0] ?? null)}
                        className="w-full text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#4A2C1D] mb-1.5">هوية المالك (PDF/صورة) *</label>
                      <input
                        type="file"
                        accept=".pdf,image/jpeg,image/png,image/webp"
                        required
                        onChange={(e) => setOwnerIdentityFile(e.target.files?.[0] ?? null)}
                        className="w-full text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#4A2C1D] mb-1.5">صورة للمطبخ أو طبق رئيسي *</label>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        required
                        onChange={(e) => setKitchenImageFile(e.target.files?.[0] ?? null)}
                        className="w-full text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-[#4A2C1D] mb-2.5">اختر تخصصات مطبخك المميزة *</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {SPECIALTY_OPTIONS.map((spec) => {
                        const selected = formData.specialties.includes(spec.id);
                        return (
                          <button
                            key={spec.id}
                            type="button"
                            onClick={() => toggleSpecialty(spec.id)}
                            className={`px-4 py-3 rounded-2xl border text-right text-xs sm:text-sm font-bold flex items-center justify-between transition-all cursor-pointer ${
                              selected
                                ? 'bg-[#4A2C1D] text-white border-[#4A2C1D] shadow-sm'
                                : 'bg-[#FAFAFA] text-[#4A2C1D] border-[#E8D8C4] hover:bg-[#F5EDE4]'
                            }`}
                          >
                            <span>{spec.label}</span>
                            {selected && <CheckCircle2 className="w-4 h-4 text-[#E8D8C4] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-[#4A2C1D] mb-2">
                      حدثنا عن أشهر أطباقك أو رابط صفحتك على إنستغرام / فيسبوك (اختياري)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="اكتب نبذة عن أطباقك المميزة، متوسط وقت التحضير، أو رابط حسابك..."
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      className="w-full px-4 py-3 rounded-2xl bg-[#FAFAFA] border border-[#E8D8C4] focus:border-[#4A2C1D] focus:bg-white outline-none text-sm font-medium"
                    />
                  </div>

                  <div className="pt-2 flex flex-col sm:flex-row items-center gap-4">
                    <button
                      type="submit"
                      className="w-full sm:flex-1 inline-flex items-center justify-center gap-2.5 bg-[#4A2C1D] hover:bg-[#5C3A21] text-white font-black text-base py-4 px-8 rounded-2xl shadow-md transition-all cursor-pointer"
                    >
                      <span>إرسال طلب انضمام المطبخ</span>
                      <ArrowLeft className="w-5 h-5 text-[#E8D8C4]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => goToLanding()}
                      className="w-full sm:w-auto px-6 py-4 rounded-2xl bg-[#FAFAFA] hover:bg-[#F5EDE4] text-[#4A2C1D] border border-[#E8D8C4] font-bold text-sm transition-colors cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>

                  <div className="flex items-center justify-center gap-2 text-xs text-[#5C3A21] pt-2">
                    <Clock className="w-4 h-4" />
                    <span>تستغرق مراجعة الطلب وتفعيل المنيو عادةً أقل من 24 إلى 48 ساعة.</span>
                  </div>
                </form>
              </div>
            )}
          </div>
        </main>
      )}

      <footer className="bg-[#FAFAFA] border-t border-[#E8D8C4]/70 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[#5C3A21]">
          <div className="flex items-center gap-2.5 font-extrabold text-[#4A2C1D]">
            <ChefHat className="w-5 h-5" />
            <span>شركاء المطبخ - زاد (ZAAD) • عمّان، الأردن</span>
          </div>
          <p className="text-xs">© 2026 زاد (ZAAD). جميع الحقوق محفوظة.</p>
        </div>
      </footer>
    </div>
  );
}
