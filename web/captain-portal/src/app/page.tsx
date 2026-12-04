'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  User,
  Car,
  Bike,
  FileCheck2,
  Upload,
  CheckCircle2,
  Plus,
  Trash2,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  Phone,
  MapPin,
  FileText,
  Mail,
  MessageSquare,
  Award,
  Send,
} from 'lucide-react';

interface VehicleEntry {
  id: string;
  type: 'car' | 'scooter';
  brandModel: string;
  year: string;
  plateNumber: string;
  color: string;
}

interface DocumentUploadItem {
  key: 'nationalId' | 'drivingLicense' | 'vehicleRegistration' | 'insurance' | 'personalPhoto';
  title: string;
  subtitle: string;
  required: boolean;
  fileName: string | null;
  fileSize: string | null;
  file?: File | null;
}

const apiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1';

export default function CaptainOnboardingPortal() {
  const [activeView, setActiveView] = useState<'intro' | 'landing' | 'register'>('intro');
  const [cursorRing, setCursorRing] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const suitedImgRef = useRef<HTMLImageElement | null>(null);
  const suitedLoadedRef = useRef<boolean>(false);
  const brushPointsRef = useRef<Array<{ x: number; y: number; createdAt: number }>>([]);
  const lastBrushPosRef = useRef<{ x: number; y: number } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const [contactSent, setContactSent] = useState<boolean>(false);
  const [contactForm, setContactForm] = useState({ name: '', phone: '', message: '' });

  const [currentStep, setCurrentStep] = useState<number>(1);
  const [submittedRefId, setSubmittedRefId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const renderScratchReveal = useCallback(() => {
    const drawFrame = () => {
      const displayCanvas = displayCanvasRef.current;
      const suitedImg = suitedImgRef.current;
      if (!displayCanvas || !suitedImg || !suitedLoadedRef.current) {
        rafIdRef.current = null;
        return;
      }

      if (!maskCanvasRef.current) {
        const offscreen = document.createElement('canvas');
        offscreen.width = 512;
        offscreen.height = 512;
        maskCanvasRef.current = offscreen;
      }
      const maskCanvas = maskCanvasRef.current;
      const maskCtx = maskCanvas.getContext('2d');
      const dispCtx = displayCanvas.getContext('2d');
      if (!maskCtx || !dispCtx) {
        rafIdRef.current = null;
        return;
      }

      const now = performance.now();
      const HOLD_MS = 4500;
      const FADE_MS = 4000;
      const TOTAL_MS = HOLD_MS + FADE_MS;

      const alivePoints = brushPointsRef.current.filter((pt) => now - pt.createdAt < TOTAL_MS);
      brushPointsRef.current = alivePoints;

      maskCtx.clearRect(0, 0, 512, 512);
      dispCtx.clearRect(0, 0, 512, 512);

      if (alivePoints.length === 0) {
        rafIdRef.current = null;
        return;
      }

      for (const pt of alivePoints) {
        const age = now - pt.createdAt;
        let alpha = 1.0;
        if (age > HOLD_MS) {
          const t = Math.min(1, (age - HOLD_MS) / FADE_MS);
          alpha = Math.pow(1 - t, 1.4);
        }
        const radius = 70;
        const grad = maskCtx.createRadialGradient(pt.x, pt.y, radius * 0.35, pt.x, pt.y, radius);
        grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
        grad.addColorStop(0.7, `rgba(255, 255, 255, ${alpha * 0.85})`);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        maskCtx.fillStyle = grad;
        maskCtx.beginPath();
        maskCtx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        maskCtx.fill();
      }

      dispCtx.globalCompositeOperation = 'source-over';
      dispCtx.drawImage(maskCanvas, 0, 0, 512, 512);
      dispCtx.globalCompositeOperation = 'source-in';
      dispCtx.drawImage(suitedImg, 0, 0, 512, 512);
      dispCtx.globalCompositeOperation = 'source-over';

      rafIdRef.current = requestAnimationFrame(drawFrame);
    };

    drawFrame();
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = '/images/captain-suited.webp';
    img.onload = () => {
      suitedImgRef.current = img;
      suitedLoadedRef.current = true;
    };
    return () => {
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
    };
  }, []);

  const handleIntroPointerMove = (
    e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>
  ) => {
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    setCursorRing({ x: clientX, y: clientY, visible: true });

    const normX = ((clientX - rect.left) / rect.width) * 512;
    const normY = ((clientY - rect.top) / rect.height) * 512;
    if (normX < -70 || normX > 582 || normY < -70 || normY > 582) {
      lastBrushPosRef.current = null;
      return;
    }

    const now = performance.now();
    const prev = lastBrushPosRef.current;
    if (prev) {
      const dx = normX - prev.x;
      const dy = normY - prev.y;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.min(18, Math.ceil(dist / 14)));
      for (let i = 1; i <= steps; i++) {
        brushPointsRef.current.push({
          x: prev.x + (dx * i) / steps,
          y: prev.y + (dy * i) / steps,
          createdAt: now,
        });
      }
    } else {
      brushPointsRef.current.push({ x: normX, y: normY, createdAt: now });
    }
    if (brushPointsRef.current.length > 260) {
      brushPointsRef.current = brushPointsRef.current.slice(-260);
    }
    lastBrushPosRef.current = { x: normX, y: normY };

    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(renderScratchReveal);
    }
  };

  const handleIntroPointerLeave = () => {
    lastBrushPosRef.current = null;
    setCursorRing((prev) => ({ ...prev, visible: false }));
  };

  const [personalInfo, setPersonalInfo] = useState({
    fullName: '',
    nationalId: '',
    phone: '',
    email: '',
    password: '',
    cityArea: 'عمّان - خلدا',
    birthDate: '',
    emergencyContact: '',
  });

  const [vehicles, setVehicles] = useState<VehicleEntry[]>([
    {
      id: 'v-1',
      type: 'car',
      brandModel: '',
      year: '2022',
      plateNumber: '',
      color: 'أبيض',
    },
  ]);

  const [documents, setDocuments] = useState<DocumentUploadItem[]>([
    {
      key: 'nationalId',
      title: 'الهوية الشخصية (الأمام والخلف)',
      subtitle: 'صورة واضحة سارية المفعول للمواطنين أو جواز السفر / البطاقة الأمنية',
      required: true,
      fileName: null,
      fileSize: null,
    },
    {
      key: 'drivingLicense',
      title: 'رخصة القيادة الأردنية',
      subtitle: 'رخصة قيادة سارية المفعول مطابقة لفئة المركبة (سيارة أو دراجة)',
      required: true,
      fileName: null,
      fileSize: null,
    },
    {
      key: 'vehicleRegistration',
      title: 'رخصة المركبة (الاستمارة)',
      subtitle: 'صورة عن رخصة اقتناء المركبة سارية المفعول',
      required: true,
      fileName: null,
      fileSize: null,
    },
    {
      key: 'insurance',
      title: 'وثيقة تأمين المركبة',
      subtitle: 'عقد التأمين الإلزامي أو الشامل الساري للمركبة',
      required: true,
      fileName: null,
      fileSize: null,
    },
    {
      key: 'personalPhoto',
      title: 'صورة شخصية حديثة للكابتن',
      subtitle: 'صورة واضحة بخلفية فاتحة تظهر في ملف الكابتن للعملاء',
      required: true,
      fileName: null,
      fileSize: null,
    },
  ]);

  const [agreedTerms, setAgreedTerms] = useState<boolean>(false);

  const addVehicle = () => {
    setVehicles((prev) => [
      ...prev,
      {
        id: `v-${Date.now()}`,
        type: 'scooter',
        brandModel: '',
        year: '2023',
        plateNumber: '',
        color: 'أسود',
      },
    ]);
  };

  const removeVehicle = (id: string) => {
    if (vehicles.length <= 1) return;
    setVehicles((prev) => prev.filter((v) => v.id !== id));
  };

  const updateVehicle = (id: string, field: keyof VehicleEntry, value: string) => {
    setVehicles((prev) =>
      prev.map((v) => (v.id === id ? { ...v, [field]: value } : v))
    );
  };

  const handleFileChange = (
    key: DocumentUploadItem['key'],
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeKB = Math.max(1, Math.round(file.size / 1024));
    setDocuments((prev) =>
      prev.map((doc) =>
        doc.key === key
          ? {
              ...doc,
              fileName: file.name,
              fileSize: sizeKB > 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB} KB`,
              file,
            }
          : doc
      )
    );
    setErrorMsg(null);
  };

  const goToNextStep = () => {
    setErrorMsg(null);
    if (currentStep === 1) {
      const cleanPhone = personalInfo.phone.replace(/\s+/g, '').replace(/^0+/, '');
      if (!personalInfo.fullName.trim() || !personalInfo.nationalId.trim() || !/^7[789]\d{7}$/.test(cleanPhone)) {
        setErrorMsg('يرجى تعبئة الاسم الرباعي، الرقم الوطني، ورقم هاتف أردني صحيح (مثال: 79XXXXXXX).');
        return;
      }
      if (personalInfo.password.length < 12) {
        setErrorMsg('يرجى تعيين كلمة مرور لا تقل عن 12 حرفاً لحسابك.');
        return;
      }
    } else if (currentStep === 2) {
      const invalidVeh = vehicles.some((v) => !v.brandModel.trim() || !v.plateNumber.trim());
      if (invalidVeh) {
        setErrorMsg('يرجى إدخال نوع/موديل المركبة ورقم اللوحة لجميع المركبات المضافة.');
        return;
      }
    } else if (currentStep === 3) {
      const missingDocs = documents.filter((d) => d.required && !d.fileName);
      if (missingDocs.length > 0) {
        setErrorMsg(`يرجى رفع جميع الوثائق المطلوبة (متبقي ${missingDocs.length} وثائق).`);
        return;
      }
    }
    setCurrentStep((s) => Math.min(4, s + 1));
  };

  const handleFinalSubmit = async () => {
    if (!agreedTerms) {
      setErrorMsg('يرجى الموافقة على شروط التشغيل ومعايير سلامة نقل الطعام الساخن في زاد.');
      return;
    }
    const cleanPhone = personalInfo.phone.replace(/\s+/g, '').replace(/^0+/, '');
    if (!/^7[789]\d{7}$/.test(cleanPhone)) {
      setErrorMsg('يرجى إدخال رقم هاتف أردني صحيح (+9627xxxxxxxx).');
      return;
    }
    if (personalInfo.password.length < 12) {
      setErrorMsg('كلمة المرور يجب أن تتكون من 12 حرفاً على الأقل.');
      return;
    }
    const primaryVeh = vehicles[0];
    const parts = (primaryVeh?.brandModel || '').trim().split(/\s+/);
    const vehicleMake = parts[0] || '';
    const vehicleModel = parts.slice(1).join(' ') || parts[0] || '';
    if (!vehicleMake || !vehicleModel || !primaryVeh?.plateNumber?.trim()) {
      setErrorMsg('يرجى إدخال الشركة والموديل ورقم اللوحة للمركبة الأساسية.');
      return;
    }

    setErrorMsg(null);
    try {
      const form = new FormData();
      form.set('applicantType', 'captain');
      form.set('fullName', personalInfo.fullName.trim());
      form.set('phone', `+962${cleanPhone}`);
      if (personalInfo.email.trim()) {
        form.set('email', personalInfo.email.trim());
      }
      form.set('password', personalInfo.password);
      form.set('city', personalInfo.cityArea);
      form.set('vehicleType', primaryVeh.type === 'car' ? 'car' : 'motorcycle');
      form.set('vehicleMake', vehicleMake);
      form.set('vehicleModel', vehicleModel);
      if (primaryVeh.year && /^\d{4}$/.test(primaryVeh.year.trim())) {
        form.set('vehicleYear', primaryVeh.year.trim());
      }
      if (primaryVeh.color.trim()) {
        form.set('vehicleColor', primaryVeh.color.trim());
      }
      form.set('plateNumber', primaryVeh.plateNumber.trim());

      const docTypeMap: Record<string, string> = {
        nationalId: 'captain_identity',
        drivingLicense: 'driving_license',
        vehicleRegistration: 'vehicle_registration',
        insurance: 'insurance',
        personalPhoto: 'other',
      };
      const documentTypes: string[] = [];
      for (const doc of documents) {
        if (doc.file) {
          form.append('documents', doc.file, doc.file.name);
          documentTypes.push(docTypeMap[doc.key] || 'other');
        }
      }
      form.set('documentTypes', JSON.stringify(documentTypes));
      const res = await fetch(`${apiBaseUrl}/applications`, { method: 'POST', body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.data?.id) {
        setErrorMsg(json?.message || 'تعذر إرسال طلب الانضمام، يرجى التحقق من البيانات والوثائق.');
        return;
      }
      setSubmittedRefId(`CAP-${json.data.id}`);
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم لإرسال الطلب. تأكد من تشغيل الخادم ثم أعد المحاولة.');
    }
  };

  const wovenMatStyle: React.CSSProperties = {
    backgroundColor: '#D7AD63',
    backgroundImage: `radial-gradient(circle at 50% 20%, rgba(255, 248, 225, 0.25) 0%, rgba(120, 74, 28, 0.25) 100%), url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' fill='%23D6AC60'/%3E%3Cg stroke-width='0.65'%3E%3Crect x='0' y='0' width='12' height='4' fill='%23E5C27D' stroke='%238B5A2B' stroke-opacity='0.42'/%3E%3Crect x='12' y='0' width='4' height='12' fill='%23C79446' stroke='%2373471E' stroke-opacity='0.45'/%3E%3Crect x='16' y='0' width='8' height='4' fill='%23DFB870' stroke='%238B5A2B' stroke-opacity='0.42'/%3E%3Crect x='0' y='4' width='4' height='12' fill='%23C99749' stroke='%2373471E' stroke-opacity='0.45'/%3E%3Crect x='4' y='4' width='8' height='4' fill='%23D5A758' stroke='%238B5A2B' stroke-opacity='0.42'/%3E%3Crect x='16' y='4' width='4' height='12' fill='%23E3BE77' stroke='%2373471E' stroke-opacity='0.45'/%3E%3Crect x='20' y='4' width='4' height='12' fill='%23C28E40' stroke='%2373471E' stroke-opacity='0.45'/%3E%3Crect x='4' y='8' width='8' height='4' fill='%23E7C683' stroke='%238B5A2B' stroke-opacity='0.42'/%3E%3Crect x='12' y='12' width='12' height='4' fill='%23E2BC74' stroke='%238B5A2B' stroke-opacity='0.42'/%3E%3Crect x='0' y='16' width='12' height='4' fill='%23C59244' stroke='%2373471E' stroke-opacity='0.45'/%3E%3Crect x='12' y='16' width='4' height='8' fill='%23DFB971' stroke='%2373471E' stroke-opacity='0.45'/%3E%3Crect x='16' y='16' width='8' height='4' fill='%23CE9E4F' stroke='%238B5A2B' stroke-opacity='0.42'/%3E%3Crect x='0' y='20' width='12' height='4' fill='%23E4C07A' stroke='%238B5A2B' stroke-opacity='0.42'/%3E%3Crect x='16' y='20' width='8' height='4' fill='%23B98438' stroke='%236B421D' stroke-opacity='0.48'/%3E%3C/g%3E%3C/svg%3E")`,
    backgroundSize: '100% 100%, 18px 18px',
  };

  if (activeView === 'intro') {
    return (
      <div
        dir="rtl"
        onMouseMove={handleIntroPointerMove}
        onMouseLeave={handleIntroPointerLeave}
        onTouchMove={handleIntroPointerMove}
        onTouchStart={handleIntroPointerMove}
        onTouchEnd={handleIntroPointerLeave}
        className="h-screen min-h-[620px] bg-white flex flex-col relative overflow-hidden select-none cursor-crosshair"
        style={{ backgroundColor: '#FFFFFF' }}
      >
        <style>{`
          @keyframes marqueeRtl {
            0% { transform: translateX(0%); }
            100% { transform: translateX(50%); }
          }
          @keyframes marqueeLtr {
            0% { transform: translateX(50%); }
            100% { transform: translateX(0%); }
          }
          .marquee-track-1 {
            display: flex;
            width: max-content;
            animation: marqueeRtl 26s linear infinite;
          }
          .marquee-track-2 {
            display: flex;
            width: max-content;
            animation: marqueeLtr 30s linear infinite;
          }
        `}</style>

        <header className="relative z-30 max-w-7xl w-full mx-auto px-5 sm:px-10 pt-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center text-white font-black text-xs shadow-sm border border-[#D49A42]/50 shrink-0"
              style={wovenMatStyle}
            >
              ZAAD
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-black text-base text-[#2D1E12] tracking-tight">كباتن زاد • عمّان</span>
              <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full bg-[#FAF6F0] border border-[#D49A42]/35 text-[10px] font-bold text-[#8B5A2B]">
                ZAAD Captain • 2027
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-8 text-xs font-bold text-[#6B421D]">
            <button type="button" onClick={() => setActiveView('landing')} className="hover:text-[#D49A42] transition cursor-pointer">
              عن شركة زاد
            </button>
            <button type="button" onClick={() => setActiveView('landing')} className="hover:text-[#D49A42] transition cursor-pointer">
              مزايا الكباتن
            </button>
            <button type="button" onClick={() => setActiveView('landing')} className="hover:text-[#D49A42] transition cursor-pointer">
              تواصل معنا
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setActiveView('register')}
            className="px-5 py-2.5 rounded-full bg-[#8B5A2B] hover:bg-[#6B421D] text-white text-xs font-bold shadow-md shadow-[#8B5A2B]/20 transition flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <span>انضم الآن</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </header>

        {/* العناصر المنقولة للأعلى فوق الشخصية: الزر الرئيسي وتلميح المسح */}
        <div className="relative z-30 max-w-4xl w-full mx-auto px-4 pt-3 sm:pt-4 flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-4">
          <button
            type="button"
            onClick={() => setActiveView('landing')}
            className="px-7 py-3 rounded-full bg-[#2D1E12] hover:bg-[#8B5A2B] text-white text-xs font-bold shadow-xl shadow-[#2D1E12]/15 transition flex items-center gap-2 cursor-pointer"
          >
            <span>اكتشف عالم كباتن زاد</span>
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#FAF6F0]/95 border border-[#D49A42]/35 text-[11px] sm:text-xs font-bold text-[#6B421D] shadow-sm">
            <span className="w-2 h-2 rounded-full bg-[#D49A42] animate-ping" />
            <span>امسح فوق الشخصية لترتدي خوذة وزي كابتن زاد</span>
          </div>
        </div>

        <div className="absolute inset-0 flex flex-col justify-center pointer-events-none overflow-hidden pt-16">
          <div className="marquee-track-1 whitespace-nowrap text-[68px] sm:text-[118px] font-black tracking-tight text-[#D49A42]/22 leading-none">
            <span className="mx-6">ZAAD CAPTAIN • زاد ونزداد فيكم •</span>
            <span className="mx-6">ZAAD CAPTAIN • زاد ونزداد فيكم •</span>
          </div>
          <div className="marquee-track-2 whitespace-nowrap text-[68px] sm:text-[118px] font-black tracking-tight text-[#2D1E12] leading-none mt-1">
            <span className="mx-6">قُد بثقة • توصيل بيتي فاخر •</span>
            <span className="mx-6">قُد بثقة • توصيل بيتي فاخر •</span>
          </div>
        </div>

        {/* الشخصية بحجم ضخم تبدأ قدماها مباشرة من أسفل الشاشة وتمتد للأعلى نحو الزر */}
        <div className="absolute inset-x-0 bottom-0 top-[148px] sm:top-[136px] z-20 pointer-events-none flex items-end justify-center overflow-hidden">
          <div
            ref={stageRef}
            className="relative h-full aspect-square max-h-[900px] -mb-[2.8%]"
          >
            <img
              src="/images/captain-base.webp"
              alt="Captain Base"
              className="absolute inset-0 w-full h-full object-contain object-bottom select-none pointer-events-none"
              draggable={false}
            />
            <canvas
              ref={displayCanvasRef}
              width={512}
              height={512}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />
          </div>
        </div>

        {cursorRing.visible && (
          <div
            className="fixed z-40 pointer-events-none rounded-full border-2 border-[#D49A42]/75 bg-[#D49A42]/10 shadow-[0_0_24px_rgba(212,154,66,0.35)] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-150"
            style={{ left: cursorRing.x, top: cursorRing.y, width: 76, height: 76 }}
          />
        )}
      </div>
    );
  }

  if (activeView === 'landing') {
    return (
      <div
        dir="rtl"
        className="min-h-screen bg-white text-[#2D1E12] pb-24 relative overflow-x-hidden"
        style={{ backgroundColor: '#FFFFFF' }}
      >
        <style>{`
          .editorial-card {
            background: #FFFFFF;
            border: 1.5px solid #F0E6D8;
            box-shadow: 0 12px 32px -12px rgba(45, 30, 18, 0.06);
            transition: transform 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease;
          }
          .editorial-card:hover {
            transform: translateY(-4px);
            border-color: #D49A42;
            box-shadow: 0 20px 40px -14px rgba(139, 90, 43, 0.12);
          }
        `}</style>

        <header className="bg-white/95 backdrop-blur-xl border-b border-[#F0E6D8] sticky top-0 z-40">
          <div className="max-w-7xl mx-auto px-5 sm:px-10 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center text-white font-black text-xs shadow-sm border border-[#D49A42]/50"
                style={wovenMatStyle}
              >
                ZAAD
              </div>
              <span className="font-black text-base text-[#2D1E12] tracking-tight">كباتن زاد • عمّان</span>
            </div>

            <nav className="hidden md:flex items-center gap-8 text-xs font-bold text-[#6B421D]">
              <a href="#about-zaad" className="hover:text-[#D49A42] transition">عن شركة زاد</a>
              <a href="#why-captain" className="hover:text-[#D49A42] transition">مزايا الشراكة</a>
              <a href="#contact-us" className="hover:text-[#D49A42] transition">تواصل معنا</a>
            </nav>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveView('intro')}
                className="hidden sm:flex px-4 py-2 rounded-full bg-[#FAF6F0] hover:bg-[#F3DFC1]/60 border border-[#D49A42]/35 text-[11px] font-bold text-[#6B421D] transition cursor-pointer"
              >
                الواجهة الافتتاحية
              </button>
              <button
                type="button"
                onClick={() => setActiveView('register')}
                className="px-5 py-2.5 rounded-full bg-[#2D1E12] hover:bg-[#8B5A2B] text-white text-xs font-bold shadow-md transition flex items-center gap-1.5 cursor-pointer"
              >
                <span>انضم الآن</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-5 sm:px-8 pt-14 space-y-24">
          <section className="text-center max-w-4xl mx-auto space-y-6 relative">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#FAF6F0] border border-[#D49A42]/40 text-[#6B421D] text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-[#D49A42]" />
              <span>ZAAD CAPTAIN • زاد ونزداد فيكم</span>
            </div>

            <h1 className="text-4xl sm:text-6xl font-black leading-[1.15] text-[#2D1E12] tracking-tight">
              قُد بثقة مع <span className="text-[#8B5A2B]">زاد</span> في توصيل أشهى الطبخات البيتية
            </h1>

            <p className="text-sm sm:text-base text-[#6B421D]/80 leading-relaxed max-w-2xl mx-auto font-medium">
              منظومة توصيل أردنية عصرية تربط أمهر المطابخ البيتية بالعملاء في عمّان. انضم بسيارتك أو السكوتر الحراري واستمتع بتسوية مالية شفافة بدقة <strong>0.000 د.أ</strong> ومسارات ذكية.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3.5 pt-3">
              <button
                type="button"
                onClick={() => setActiveView('register')}
                className="px-8 py-4 rounded-full bg-[#2D1E12] hover:bg-[#8B5A2B] text-white text-xs font-bold shadow-xl transition flex items-center gap-2 cursor-pointer"
              >
                <span>ابدأ تقديم طلب الانضمام</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
              <a
                href="#contact-us"
                className="px-7 py-4 rounded-full bg-[#FAF6F0] hover:bg-[#F3DFC1]/60 border border-[#D49A42]/40 text-[#2D1E12] text-xs font-bold transition"
              >
                تواصل مع فريق الكباتن
              </a>
            </div>
          </section>

          <section id="about-zaad" className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#F0E6D8] pb-5">
              <div>
                <span className="text-[11px] font-black text-[#D49A42] tracking-widest uppercase">ZAAD ECOSYSTEM</span>
                <h2 className="text-2xl sm:text-4xl font-black text-[#2D1E12] mt-1">
                  عن شركة زاد ومزايا الشراكة
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-[#6B421D]/75 max-w-md">
                تجربة عمل مصممة بمعايير احترافية تضمن وضوح الأرباح وسهولة التنقل في عمّان.
              </p>
            </div>

            <div id="why-captain" className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="editorial-card rounded-[32px] p-7 space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#FAF6F0] text-[#2D1E12] border border-[#D49A42]/35 flex items-center justify-center">
                  <Car className="w-6 h-6 text-[#8B5A2B]" />
                </div>
                <h3 className="text-base font-black text-[#2D1E12]">مرونة تعدد المركبات</h3>
                <p className="text-xs text-[#6B421D]/80 leading-relaxed">
                  سجّل سيارتك والسكوتر الحراري معاً في ملف واحد وبدّل بينهما بلمسة واحدة لاستقبال طلبات الولائم والصدور أو التوصيل السريع.
                </p>
              </div>

              <div className="editorial-card rounded-[32px] p-7 space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#FAF6F0] text-[#2D1E12] border border-[#D49A42]/35 flex items-center justify-center">
                  <Award className="w-6 h-6 text-[#8B5A2B]" />
                </div>
                <h3 className="text-base font-black text-[#2D1E12]">وضوح مالي ومحاسبي دقيق</h3>
                <p className="text-xs text-[#6B421D]/80 leading-relaxed">
                  عرض كامل لأجرة التوصيل الصافية قبل قبول أي رحلة، مع فصل تام بين أرباحك الشخصية وعهدة الكاش بدقة 3 خانات عشرية.
                </p>
              </div>

              <div className="editorial-card rounded-[32px] p-7 space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#FAF6F0] text-[#2D1E12] border border-[#D49A42]/35 flex items-center justify-center">
                  <ShieldCheck className="w-6 h-6 text-[#8B5A2B]" />
                </div>
                <h3 className="text-base font-black text-[#2D1E12]">دعم ميداني ومسارات ذكية</h3>
                <p className="text-xs text-[#6B421D]/80 leading-relaxed">
                  معرفة وقت جهوزية الطلب في المطبخ مسبقاً دون انتظار طويل، مع زر دعم فوري لأي طارئ ميداني على الطريق.
                </p>
              </div>
            </div>
          </section>

          <section id="contact-us" className="editorial-card rounded-[36px] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5 space-y-4">
              <span className="inline-block px-3.5 py-1 rounded-full bg-[#FAF6F0] text-[#8B5A2B] border border-[#D49A42]/35 text-xs font-bold">
                تواصل معنا
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-[#2D1E12]">فريق شؤون الكباتن بخدمتك</h2>
              <p className="text-xs text-[#6B421D]/80 leading-relaxed">
                هل لديك أي استفسار حول الوثائق المطلوبة، أنواع المركبات المقبولة، أو مناطق التشغيل في عمّان؟ تواصل معنا مباشرة أو أرسل رسالتك.
              </p>

              <div className="space-y-3 text-xs pt-2">
                <div className="p-3.5 rounded-2xl bg-[#FAF6F0] border border-[#F0E6D8] flex items-center gap-3">
                  <Phone className="w-4 h-4 text-[#8B5A2B] shrink-0" />
                  <div>
                    <div className="text-[10px] text-[#A67B5B]">الخط الساخن للكباتن</div>
                    <strong dir="ltr" className="font-mono text-[#2D1E12]">+962 6 580 2027</strong>
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FAF6F0] border border-[#F0E6D8] flex items-center gap-3">
                  <Mail className="w-4 h-4 text-[#8B5A2B] shrink-0" />
                  <div>
                    <div className="text-[10px] text-[#A67B5B]">البريد الإلكتروني</div>
                    <strong className="font-mono text-[#2D1E12]">captains@zaad.jo</strong>
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FAF6F0] border border-[#F0E6D8] flex items-center gap-3">
                  <MapPin className="w-4 h-4 text-[#8B5A2B] shrink-0" />
                  <div>
                    <div className="text-[10px] text-[#A67B5B]">مقر استقبال الكباتن</div>
                    <strong className="text-[#2D1E12]">عمّان - خلدا، مجمع الأعمال، الطابق 3</strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#FAF6F0] rounded-3xl p-5 sm:p-6 border border-[#F0E6D8] space-y-4">
              <div className="flex items-center gap-2 text-sm font-black text-[#2D1E12]">
                <MessageSquare className="w-4 h-4 text-[#D49A42]" />
                <span>أرسل استفسارك الآن</span>
              </div>

              {contactSent ? (
                <div className="p-6 rounded-2xl bg-white border border-[#D49A42]/40 text-[#2D1E12] text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 mx-auto text-[#4D7C0F]" />
                  <div className="font-black text-sm">تم استلام رسالتك بنجاح!</div>
                  <p className="text-xs text-[#6B421D]/80">سيتواصل معك فريق شؤون الكباتن في أقرب وقت.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setContactSent(false);
                      setContactForm({ name: '', phone: '', message: '' });
                    }}
                    className="text-xs font-bold underline pt-1 text-[#8B5A2B]"
                  >
                    إرسال رسالة أخرى
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={contactForm.name}
                      onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                      placeholder="الاسم الكامل"
                      className="w-full px-4 py-3 rounded-2xl bg-white border border-[#E5D7C3] text-[#2D1E12] text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#2D1E12]"
                    />
                    <input
                      type="tel"
                      dir="ltr"
                      value={contactForm.phone}
                      onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                      placeholder="079 XXX XXXX"
                      className="w-full px-4 py-3 rounded-2xl bg-white border border-[#E5D7C3] text-[#2D1E12] text-xs font-mono text-left focus:outline-none focus:ring-2 focus:ring-[#2D1E12]"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={contactForm.message}
                    onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                    placeholder="اكتب استفسارك هنا..."
                    className="w-full px-4 py-3 rounded-2xl bg-white border border-[#E5D7C3] text-[#2D1E12] text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#2D1E12]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (!contactForm.name.trim() || !contactForm.message.trim()) return;
                        setContactSent(true);
                      }}
                      className="px-5 py-3 rounded-full bg-white hover:bg-[#F3DFC1]/50 border border-[#D49A42]/40 text-[#2D1E12] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5 text-[#8B5A2B]" />
                      <span>إرسال الاستفسار</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveView('register')}
                      className="px-6 py-3 rounded-full bg-[#2D1E12] hover:bg-[#8B5A2B] text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition cursor-pointer"
                    >
                      <span>انتقل لنموذج التسجيل الآن</span>
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-white text-[#2D1E12] pb-20"
      style={{ backgroundColor: '#FFFFFF' }}
    >
      <header className="bg-white/95 backdrop-blur-xl border-b border-[#F0E6D8] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-5 sm:px-10 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center text-white font-black text-xs shadow-sm border border-[#D49A42]/50"
              style={wovenMatStyle}
            >
              ZAAD
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-base text-[#2D1E12] tracking-tight">بوابة انضمام الكباتن</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#FAF6F0] text-[#8B5A2B] text-[10px] font-bold border border-[#D49A42]/35">
                  3002
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveView('landing')}
            className="flex items-center gap-1.5 text-xs font-bold text-[#2D1E12] bg-[#FAF6F0] hover:bg-[#F3DFC1]/60 px-4 py-2 rounded-full border border-[#D49A42]/35 transition cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>العودة للصفحة التعريفية</span>
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-5 sm:px-6 pt-10">
        <div className="rounded-[32px] p-6 sm:p-8 bg-[#FAF6F0] border border-[#D49A42]/35 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#D49A42]/35 text-[#8B5A2B] text-[11px] font-bold mb-2">
              <span className="w-2 h-2 rounded-full bg-[#D49A42]" />
              <span>ZAAD CAPTAIN ONBOARDING</span>
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-[#2D1E12]">
              قدّم طلب انضمامك إلكترونياً
            </h1>
            <p className="text-xs sm:text-sm text-[#6B421D]/80 mt-1 leading-relaxed">
              أدخل بياناتك الشخصية، سجّل مركبتك أو مركباتك، وارفع الوثائق المطلوبة ليتم تفعيل حسابك من قبل الإدارة.
            </p>
          </div>
          <div className="bg-white border border-[#D49A42]/35 rounded-2xl px-5 py-3.5 text-center shrink-0 shadow-2xs">
            <div className="text-[10px] font-bold text-[#A67B5B]">العملة والتسوية</div>
            <div className="font-mono font-black text-base text-[#2D1E12] mt-0.5">0.000 د.أ</div>
            <div className="text-[10px] text-[#8B5A2B] font-semibold mt-0.5">أرباح فورية وشفافة</div>
          </div>
        </div>

        {submittedRefId ? (
          <div className="bg-white rounded-[34px] p-8 border-2 border-[#D49A42]/40 shadow-xl text-center space-y-5">
            <div className="w-16 h-16 rounded-3xl bg-[#FAF6F0] border border-[#D49A42]/35 text-[#4D7C0F] mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <span className="px-3.5 py-1 rounded-full bg-[#FAF6F0] border border-[#D49A42]/40 text-[#8B5A2B] text-xs font-bold">
                حالة الطلب: قيد المراجعة والاعتماد
              </span>
              <h2 className="text-2xl font-black text-[#2D1E12] pt-2">
                تم استلام طلب انضمامك بنجاح يا {personalInfo.fullName}!
              </h2>
              <p className="text-sm text-[#6B421D]/80 max-w-lg mx-auto">
                تم إرسال ملفك ووثائقك إلى <strong>لوحة الإدارة المركزية (ZAAD Admin)</strong>. سيصلك إشعار SMS فور اعتماد وثائقك لتتمكن من تسجيل الدخول على تطبيق الكابتن.
              </p>
            </div>

            <div className="max-w-md mx-auto p-4 rounded-2xl bg-[#FAF6F0] border border-[#D49A42]/35 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#A67B5B]">رقم الطلب المرجعي:</span>
                <span className="font-mono font-black text-[#2D1E12]">{submittedRefId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A67B5B]">عدد المركبات المسجلة:</span>
                <span className="font-bold text-[#2D1E12]">{vehicles.length} مركبة</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A67B5B]">الوثائق المرفقة:</span>
                <span className="font-bold text-[#4D7C0F]">{documents.length} من {documents.length} مكتملة</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setSubmittedRefId(null);
                setCurrentStep(1);
              }}
              className="px-7 py-3.5 rounded-full bg-[#2D1E12] hover:bg-[#8B5A2B] text-white text-xs font-bold transition cursor-pointer"
            >
              تقديم طلب جديد لكابتن آخر
            </button>
          </div>
        ) : (
          <>
            <div className="bg-[#FAF6F0] rounded-full p-2 border border-[#D49A42]/30 mb-6">
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { num: 1, label: 'البيانات الشخصية', icon: User },
                  { num: 2, label: 'تفاصيل المركبة', icon: Car },
                  { num: 3, label: 'رفع الوثائق', icon: FileCheck2 },
                  { num: 4, label: 'المراجعة والإرسال', icon: ShieldCheck },
                ].map((step) => {
                  const IconComponent = step.icon;
                  const active = currentStep === step.num;
                  const done = currentStep > step.num;
                  return (
                    <button
                      key={step.num}
                      type="button"
                      onClick={() => {
                        if (step.num < currentStep) setCurrentStep(step.num);
                      }}
                      className={`py-2.5 px-3 rounded-full flex flex-col sm:flex-row items-center justify-center gap-2 text-xs font-bold transition cursor-pointer ${
                        active
                          ? 'bg-[#2D1E12] text-white shadow-sm'
                          : done
                          ? 'bg-white text-[#4D7C0F] border border-[#D49A42]/30'
                          : 'text-[#6B421D]/70 hover:text-[#2D1E12]'
                      }`}
                    >
                      <IconComponent className="w-4 h-4 shrink-0" />
                      <span className="text-center sm:text-right">{step.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <div className="mb-5 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="bg-white rounded-[34px] p-6 sm:p-8 border-2 border-[#F0E6D8] shadow-[0_14px_40px_-14px_rgba(45,30,18,0.08)] space-y-6">
              {currentStep === 1 && (
                <div className="space-y-5">
                  <div className="border-b border-[#F0E6D8] pb-3">
                    <h2 className="text-lg font-black text-[#2D1E12]">1. البيانات الشخصية للكابتن</h2>
                    <p className="text-xs text-[#6B421D]/75">أدخل بياناتك الرسمية كما هي واردة في الهوية الشخصية</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#2D1E12] mb-1.5">الاسم الرباعي الكامل *</label>
                      <input
                        type="text"
                        value={personalInfo.fullName}
                        onChange={(e) => setPersonalInfo({ ...personalInfo, fullName: e.target.value })}
                        placeholder="مثال: رامي محمود أحمد الخلايلة"
                        className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] text-sm font-semibold text-[#2D1E12] focus:outline-none focus:ring-2 focus:ring-[#2D1E12]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#2D1E12] mb-1.5">الرقم الوطني / رقم الوثيقة *</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={personalInfo.nationalId}
                        onChange={(e) => setPersonalInfo({ ...personalInfo, nationalId: e.target.value })}
                        placeholder="9941028491"
                        className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] text-sm font-mono font-bold text-[#2D1E12] text-left focus:outline-none focus:ring-2 focus:ring-[#2D1E12]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#2D1E12] mb-1.5">رقم الهاتف الأردني (للدخول والتواصل) *</label>
                      <div className="flex items-center gap-2">
                        <span className="px-3.5 py-3 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] text-xs font-bold text-[#2D1E12]" dir="ltr">
                          +962
                        </span>
                        <input
                          type="tel"
                          dir="ltr"
                          value={personalInfo.phone}
                          onChange={(e) => setPersonalInfo({ ...personalInfo, phone: e.target.value })}
                          placeholder="79 410 9920"
                          className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] text-sm font-mono font-bold text-[#2D1E12] text-left focus:outline-none focus:ring-2 focus:ring-[#2D1E12]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#2D1E12] mb-1.5">منطقة السكن / العمل المفضلة في عمّان</label>
                      <select
                        value={personalInfo.cityArea}
                        onChange={(e) => setPersonalInfo({ ...personalInfo, cityArea: e.target.value })}
                        className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] text-sm font-bold text-[#2D1E12] focus:outline-none"
                      >
                        <option value="عمّان - خلدا">عمّان - خلدا</option>
                        <option value="عمّان - تلاع العلي">عمّان - تلاع العلي</option>
                        <option value="عمّان - عبدون والدوار الرابع">عمّان - عبدون والدوار الرابع</option>
                        <option value="عمّان - الجبيهة وأبو نصير">عمّان - الجبيهة وأبو نصير</option>
                        <option value="عمّان - دابوق والمدينة الطبية">عمّان - دابوق والمدينة الطبية</option>
                        <option value="عمّان - مرج الحمام">عمّان - مرج الحمام</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#2D1E12] mb-1.5">تاريخ الميلاد</label>
                      <input
                        type="date"
                        value={personalInfo.birthDate}
                        onChange={(e) => setPersonalInfo({ ...personalInfo, birthDate: e.target.value })}
                        className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] text-sm font-semibold text-[#2D1E12] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#2D1E12] mb-1.5">كلمة المرور لحساب التطبيق (12 حرفاً فأكثر) *</label>
                      <input
                        type="password"
                        value={personalInfo.password}
                        onChange={(e) => setPersonalInfo({ ...personalInfo, password: e.target.value })}
                        placeholder="أدخل كلمة مرور قوية (12 خانة على الأقل)"
                        className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] text-sm font-semibold text-[#2D1E12] focus:outline-none focus:ring-2 focus:ring-[#2D1E12]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#2D1E12] mb-1.5">البريد الإلكتروني (اختياري)</label>
                      <input
                        type="email"
                        dir="ltr"
                        value={personalInfo.email}
                        onChange={(e) => setPersonalInfo({ ...personalInfo, email: e.target.value })}
                        placeholder="captain@example.com"
                        className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] text-sm font-semibold text-[#2D1E12] text-left focus:outline-none focus:ring-2 focus:ring-[#2D1E12]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#2D1E12] mb-1.5">رقم هاتف للطوارئ (اختياري)</label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={personalInfo.emergencyContact}
                        onChange={(e) => setPersonalInfo({ ...personalInfo, emergencyContact: e.target.value })}
                        placeholder="078 XXX XXXX"
                        className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] text-sm font-mono text-[#2D1E12] text-left focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {currentStep === 2 && (
                <div className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#F0E6D8] pb-3">
                    <div>
                      <h2 className="text-lg font-black text-[#2D1E12]">2. تفاصيل المركبة أو المركبات</h2>
                      <p className="text-xs text-[#6B421D]/75">
                        يمكنك تسجيل أكثر من مركبة على حسابك والتبديل بينها في تطبيق الكابتن
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addVehicle}
                      className="px-4 py-2 rounded-full bg-[#FAF6F0] hover:bg-[#F3DFC1]/70 border border-[#D49A42]/40 text-[#2D1E12] text-xs font-bold flex items-center gap-1.5 self-start transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-[#8B5A2B]" />
                      <span>إضافة مركبة أخرى</span>
                    </button>
                  </div>

                  <div className="space-y-4">
                    {vehicles.map((veh, index) => (
                      <div
                        key={veh.id}
                        className="p-5 rounded-3xl bg-[#FAF6F0] border border-[#E5D7C3] space-y-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-[#2D1E12] bg-white px-3.5 py-1 rounded-full border border-[#D49A42]/35">
                            المركبة رقم {index + 1}
                          </span>
                          {vehicles.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeVehicle(veh.id)}
                              className="text-xs font-bold text-red-600 hover:underline flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف المركبة</span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => updateVehicle(veh.id, 'type', 'car')}
                            className={`p-3.5 rounded-2xl border-2 text-right flex items-center gap-3 transition cursor-pointer ${
                              veh.type === 'car'
                                ? 'border-[#2D1E12] bg-white shadow-xs'
                                : 'border-transparent bg-white/60 text-[#6B421D]/70'
                            }`}
                          >
                            <div className="w-10 h-10 rounded-xl bg-[#FAF6F0] border border-[#D49A42]/30 text-[#2D1E12] flex items-center justify-center shrink-0">
                              <Car className="w-5 h-5 text-[#8B5A2B]" />
                            </div>
                            <div>
                              <div className="text-xs font-black text-[#2D1E12]">سيارة (صالون / هاتشباك)</div>
                              <div className="text-[10px] text-[#6B421D]/75">مؤهلة لنقل الولائم والصدور الكبيرة + الطلبات العادية</div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => updateVehicle(veh.id, 'type', 'scooter')}
                            className={`p-3.5 rounded-2xl border-2 text-right flex items-center gap-3 transition cursor-pointer ${
                              veh.type === 'scooter'
                                ? 'border-[#2D1E12] bg-white shadow-xs'
                                : 'border-transparent bg-white/60 text-[#6B421D]/70'
                            }`}
                          >
                            <div className="w-10 h-10 rounded-xl bg-[#FAF6F0] border border-[#D49A42]/30 text-[#2D1E12] flex items-center justify-center shrink-0">
                              <Bike className="w-5 h-5 text-[#8B5A2B]" />
                            </div>
                            <div>
                              <div className="text-xs font-black text-[#2D1E12]">سكوتر / دراجة توصيل حراري</div>
                              <div className="text-[10px] text-[#6B421D]/75">توصيل سريع للوجبات الفردية والمتوسطة</div>
                            </div>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-[#2D1E12] mb-1">الشركة والموديل *</label>
                            <input
                              type="text"
                              value={veh.brandModel}
                              onChange={(e) => updateVehicle(veh.id, 'brandModel', e.target.value)}
                              placeholder={veh.type === 'car' ? 'مثال: كيا سيراتو' : 'مثال: سكوتر SYM 150'}
                              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E5D7C3] text-xs font-bold text-[#2D1E12] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-[#2D1E12] mb-1">رقم اللوحة الأردنية *</label>
                            <input
                              type="text"
                              dir="ltr"
                              value={veh.plateNumber}
                              onChange={(e) => updateVehicle(veh.id, 'plateNumber', e.target.value)}
                              placeholder="22-48190"
                              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E5D7C3] text-xs font-mono font-bold text-[#2D1E12] text-left focus:outline-none"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-bold text-[#2D1E12] mb-1">سنة الصنع</label>
                              <input
                                type="number"
                                min="1990"
                                max={2030}
                                value={veh.year}
                                onChange={(e) => updateVehicle(veh.id, 'year', e.target.value)}
                                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E5D7C3] text-xs font-semibold text-[#2D1E12] focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-[#2D1E12] mb-1">اللون</label>
                              <input
                                type="text"
                                value={veh.color}
                                onChange={(e) => updateVehicle(veh.id, 'color', e.target.value)}
                                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E5D7C3] text-xs font-semibold text-[#2D1E12] focus:outline-none"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {currentStep === 3 && (
                <div className="space-y-5">
                  <div className="border-b border-[#F0E6D8] pb-3">
                    <h2 className="text-lg font-black text-[#2D1E12]">3. رفع الوثائق الرسمية والتأمين</h2>
                    <p className="text-xs text-[#6B421D]/75">
                      يرجى إرفاق صور واضحة أو ملفات PDF لجميع الوثائق ليتم تدقيقها من فريق الإدارة
                    </p>
                  </div>

                  <div className="space-y-3">
                    {documents.map((doc) => (
                      <div
                        key={doc.key}
                        className={`p-4 rounded-2xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          doc.fileName
                            ? 'bg-lime-50/60 border-lime-300'
                            : 'bg-[#FAF6F0] border-[#E5D7C3]'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              doc.fileName ? 'bg-[#4D7C0F] text-white' : 'bg-white text-[#2D1E12] border border-[#E5D7C3]'
                            }`}
                          >
                            {doc.fileName ? <CheckCircle2 className="w-5 h-5" /> : <FileText className="w-5 h-5 text-[#8B5A2B]" />}
                          </div>
                          <div>
                            <div className="text-xs font-black text-[#2D1E12] flex items-center gap-1.5">
                              <span>{doc.title}</span>
                              {doc.required && <span className="text-red-500">*</span>}
                            </div>
                            <p className="text-[11px] text-[#6B421D]/75 mt-0.5">{doc.subtitle}</p>
                            {doc.fileName && (
                              <div className="mt-1.5 inline-flex items-center gap-2 px-2.5 py-0.5 rounded-lg bg-white text-[11px] font-bold text-[#4D7C0F] border border-lime-200">
                                <span>{doc.fileName}</span>
                                <span className="text-stone-400">({doc.fileSize})</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <label className="cursor-pointer px-5 py-2.5 rounded-full bg-[#2D1E12] hover:bg-[#8B5A2B] text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{doc.fileName ? 'تغيير الملف' : 'رفع الوثيقة'}</span>
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            onChange={(e) => handleFileChange(doc.key, e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {currentStep === 4 && (
                <div className="space-y-5">
                  <div className="border-b border-[#F0E6D8] pb-3">
                    <h2 className="text-lg font-black text-[#2D1E12]">4. مراجعة البيانات وإرسال الطلب</h2>
                    <p className="text-xs text-[#6B421D]/75">تأكد من صحة بياناتك قبل إرسالها إلى لوحة الإدارة للاعتماد</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] space-y-2">
                      <div className="font-black text-[#2D1E12] flex items-center gap-1.5">
                        <User className="w-4 h-4 text-[#D49A42]" />
                        <span>ملخص البيانات الشخصية</span>
                      </div>
                      <div>الاسم: <strong>{personalInfo.fullName}</strong></div>
                      <div>الرقم الوطني: <strong className="font-mono">{personalInfo.nationalId}</strong></div>
                      <div>الهاتف: <strong className="font-mono" dir="ltr">+962 {personalInfo.phone}</strong></div>
                      <div>المنطقة: <strong>{personalInfo.cityArea}</strong></div>
                    </div>

                    <div className="p-4 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] space-y-2">
                      <div className="font-black text-[#2D1E12] flex items-center gap-1.5">
                        <Car className="w-4 h-4 text-[#D49A42]" />
                        <span>المركبات المسجلة ({vehicles.length})</span>
                      </div>
                      {vehicles.map((v, i) => (
                        <div key={v.id} className="p-2 rounded-xl bg-white border border-[#F0E6D8] flex items-center justify-between">
                          <span className="font-bold">
                            {i + 1}. {v.type === 'car' ? 'سيارة' : 'سكوتر'} • {v.brandModel}
                          </span>
                          <span className="font-mono text-[11px] bg-[#FAF6F0] px-2 py-0.5 rounded-md border border-[#D49A42]/30">
                            {v.plateNumber}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#FAF6F0] border border-[#E5D7C3] space-y-2">
                    <div className="text-xs font-black text-[#2D1E12]">الوثائق المرفقة ({documents.length} / {documents.length}):</div>
                    <div className="flex flex-wrap gap-2">
                      {documents.map((d) => (
                        <span
                          key={d.key}
                          className="px-3 py-1 rounded-full bg-white border border-lime-300 text-[#4D7C0F] text-[11px] font-bold flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{d.title}</span>
                        </span>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 p-4 rounded-2xl bg-[#FAF6F0] border border-[#D49A42]/40 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agreedTerms}
                      onChange={(e) => setAgreedTerms(e.target.checked)}
                      className="mt-1 accent-[#2D1E12]"
                    />
                    <span className="text-xs text-[#2D1E12] leading-relaxed">
                      أقر بأن جميع البيانات والوثائق المرفقة صحيحة وسارية المفعول، وأتعهد بالالتزام بمعايير النظافة والحفاظ على سلامة الطعام الساخن وسياسة تسوية عهد الكاش في منصة زاد.
                    </span>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-between pt-4 border-t border-[#F0E6D8]">
                {currentStep > 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setCurrentStep((s) => s - 1);
                    }}
                    className="px-5 py-3 rounded-full bg-[#FAF6F0] hover:bg-[#F3DFC1]/60 border border-[#D49A42]/35 text-[#2D1E12] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <ArrowRight className="w-4 h-4" />
                    <span>الخطوة السابقة</span>
                  </button>
                ) : (
                  <div />
                )}

                {currentStep < 4 ? (
                  <button
                    type="button"
                    onClick={goToNextStep}
                    className="px-7 py-3 rounded-full bg-[#2D1E12] hover:bg-[#8B5A2B] text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition cursor-pointer"
                  >
                    <span>التالي</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleFinalSubmit}
                    className="px-8 py-3.5 rounded-full bg-[#4D7C0F] hover:opacity-95 text-white text-xs font-bold flex items-center gap-2 shadow-lg transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>إرسال طلب الانضمام للإدارة</span>
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
