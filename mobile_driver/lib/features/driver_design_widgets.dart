import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:zaad_auth/zaad_auth.dart';

class CaptainAmmanMapBackground extends StatelessWidget {
  const CaptainAmmanMapBackground({
    required this.showRoute,
    this.kitchenLabel = 'المطبخ',
    this.customerLabel = 'العميل',
    super.key,
  });

  final bool showRoute;
  final String kitchenLabel;
  final String customerLabel;

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        Positioned.fill(
          child: CustomPaint(
            painter: AmmanRouteMapPainter(showRoute: showRoute),
          ),
        ),
        Positioned(
          top: 165,
          right: 22,
          child: _areaBadge('خلدا'),
        ),
        const Positioned(
          bottom: 145,
          left: 24,
          child: _DistrictPill('دابوق'),
        ),
        const Positioned(
          bottom: 92,
          right: 28,
          child: _DistrictPill('عبدون'),
        ),
        if (showRoute) ...[
          LayoutBuilder(
            builder: (context, constraints) {
              final w = constraints.maxWidth;
              final h = constraints.maxHeight;
              return Stack(
                children: [
                  Positioned(
                    left: (w * 0.24) - 24,
                    top: (h * 0.28) - 24,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: ZaadColors.gold,
                            borderRadius: BorderRadius.circular(8),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.16),
                                blurRadius: 8,
                              ),
                            ],
                          ),
                          child: Text(
                            kitchenLabel,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 9.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        const SizedBox(height: 3),
                        Container(
                          width: 34,
                          height: 34,
                          decoration: BoxDecoration(
                            color: ZaadColors.gold,
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white, width: 2),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.22),
                                blurRadius: 10,
                              ),
                            ],
                          ),
                          child: const Icon(
                            Icons.storefront_rounded,
                            color: Colors.white,
                            size: 16,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Positioned(
                    left: (w * 0.76) - 24,
                    top: (h * 0.68) - 18,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 34,
                          height: 34,
                          decoration: BoxDecoration(
                            color: ZaadColors.brown,
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white, width: 2),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.22),
                                blurRadius: 10,
                              ),
                            ],
                          ),
                          child: const Icon(
                            Icons.location_on_rounded,
                            color: Colors.white,
                            size: 17,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: ZaadColors.brown,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            customerLabel,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 9.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              );
            },
          ),
        ],
      ],
    );
  }

  Widget _areaBadge(String text) => _DistrictPill(text);
}

class _DistrictPill extends StatelessWidget {
  const _DistrictPill(this.label);

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.85),
        borderRadius: BorderRadius.circular(10),
        boxShadow: [
          BoxShadow(
            color: ZaadColors.brown.withValues(alpha: 0.12),
            blurRadius: 8,
          ),
        ],
      ),
      child: Text(
        label,
        style: const TextStyle(
          fontSize: 10,
          fontWeight: FontWeight.w800,
          color: ZaadColors.brown,
        ),
      ),
    );
  }
}

class CaptainFloatingDarkHeader extends StatelessWidget {
  const CaptainFloatingDarkHeader({
    required this.fullName,
    required this.vehicleLabel,
    required this.isScooter,
    required this.isOnline,
    required this.busy,
    required this.deliveredCount,
    required this.netEarnings,
    required this.codTotal,
    required this.onOpenDrawer,
    required this.onSwitchVehicle,
    required this.onToggleOnline,
    required this.onOpenSupport,
    required this.onRefresh,
    super.key,
  });

  final String fullName;
  final String vehicleLabel;
  final bool isScooter;
  final bool isOnline;
  final bool busy;
  final int deliveredCount;
  final double netEarnings;
  final double codTotal;
  final VoidCallback onOpenDrawer;
  final VoidCallback onSwitchVehicle;
  final ValueChanged<bool> onToggleOnline;
  final VoidCallback onOpenSupport;
  final VoidCallback onRefresh;

  @override
  Widget build(BuildContext context) {
    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);
    return SafeArea(
      bottom: false,
      child: Padding(
        padding: EdgeInsets.fromLTRB(hPad, 10, hPad, 0),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(26),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 14, sigmaY: 14),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: ZaadColors.espresso.withValues(alpha: 0.92),
                borderRadius: BorderRadius.circular(26),
                border: Border.all(color: Colors.white.withValues(alpha: 0.25)),
                boxShadow: [
                  BoxShadow(
                    color: ZaadColors.espressoDeep.withValues(alpha: 0.34),
                    blurRadius: 24,
                    offset: const Offset(0, 10),
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: onOpenDrawer,
                        child: Container(
                          width: 38,
                          height: 38,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: Colors.white.withValues(alpha: 0.24),
                            ),
                          ),
                          child: const Icon(
                            Icons.menu_rounded,
                            color: Colors.white,
                            size: 19,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 6,
                              runSpacing: 4,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                const Text(
                                  'كابتن زاد',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFFFCD34D),
                                  ),
                                ),
                                InkWell(
                                  borderRadius: BorderRadius.circular(999),
                                  onTap: onSwitchVehicle,
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 2,
                                    ),
                                    decoration: BoxDecoration(
                                      color: Colors.white.withValues(
                                        alpha: 0.14,
                                      ),
                                      borderRadius: BorderRadius.circular(999),
                                      border: Border.all(
                                        color: Colors.white.withValues(
                                          alpha: 0.22,
                                        ),
                                      ),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          isScooter
                                              ? Icons.two_wheeler_rounded
                                              : Icons.directions_car_rounded,
                                          size: 12,
                                          color: const Color(0xFFFCD34D),
                                        ),
                                        const SizedBox(width: 4),
                                        Flexible(
                                          child: ConstrainedBox(
                                            constraints: const BoxConstraints(
                                              maxWidth: 165,
                                            ),
                                            child: Text(
                                              vehicleLabel,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(
                                                color: Colors.white,
                                                fontSize: 9.5,
                                                fontWeight: FontWeight.w700,
                                              ),
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 2),
                                        Icon(
                                          Icons.keyboard_arrow_down_rounded,
                                          size: 13,
                                          color: Colors.white.withValues(
                                            alpha: 0.8,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 2),
                            Text(
                              fullName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 14,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 6),
                      InkWell(
                        borderRadius: BorderRadius.circular(999),
                        onTap: busy ? null : () => onToggleOnline(!isOnline),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: isOnline
                                ? const Color(0x3310B981)
                                : const Color(0x33EF4444),
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(
                              color: isOnline
                                  ? const Color(0x7734D399)
                                  : const Color(0x77F87171),
                            ),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                width: 8,
                                height: 8,
                                decoration: BoxDecoration(
                                  color: isOnline
                                      ? const Color(0xFF34D399)
                                      : const Color(0xFFF87171),
                                  shape: BoxShape.circle,
                                ),
                              ),
                              const SizedBox(width: 5),
                              Text(
                                isOnline ? 'متاح' : 'غير متصل',
                                style: TextStyle(
                                  color: isOnline
                                      ? const Color(0xFFA7F3D0)
                                      : const Color(0xFFFECACA),
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 5),
                      InkWell(
                        borderRadius: BorderRadius.circular(999),
                        onTap: onOpenSupport,
                        child: Container(
                          width: 34,
                          height: 34,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.14),
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: Colors.white.withValues(alpha: 0.24),
                            ),
                          ),
                          child: const Icon(
                            Icons.headset_mic_rounded,
                            color: Color(0xFFFCD34D),
                            size: 16,
                          ),
                        ),
                      ),
                      const SizedBox(width: 4),
                      InkWell(
                        borderRadius: BorderRadius.circular(999),
                        onTap: busy ? null : onRefresh,
                        child: Container(
                          width: 32,
                          height: 32,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.10),
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(
                            Icons.refresh_rounded,
                            color: Colors.white,
                            size: 16,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      _statPill('توصيلات اليوم', '$deliveredCount طلب'),
                      const SizedBox(width: 6),
                      _statPill(
                        'أرباحك اليوم',
                        formatJOD(netEarnings),
                        valueColor: const Color(0xFFFCD34D),
                      ),
                      const SizedBox(width: 6),
                      _statPill('عهدة الكاش', formatJOD(codTotal)),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _statPill(
    String label,
    String value, {
    Color valueColor = Colors.white,
  }) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 7, horizontal: 6),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.10),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Column(
          children: [
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.76),
                fontSize: 9.5,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: valueColor,
                fontSize: 11.5,
                fontWeight: FontWeight.w800,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class CaptainSupportSheet extends StatefulWidget {
  const CaptainSupportSheet({super.key});

  @override
  State<CaptainSupportSheet> createState() => _CaptainSupportSheetState();
}

class _CaptainSupportSheetState extends State<CaptainSupportSheet> {
  String? _selectedKey;
  final _noteController = TextEditingController();

  static const _issues = [
    (
      'kitchen_delay',
      Icons.local_fire_department_rounded,
      Color(0xFFFEF3C7),
      Color(0xFF92400E),
      'تأخر المطبخ في تجهيز الطلب',
      'الطلب غير جاهز بعد انتهاء الوقت المتوقع',
      'يرجى إبلاغ الشيف برقم الطلب في زاد. في حال تجاوز التأخير 15 دقيقة عن الوقت المحدد، سيتم احتساب بدل انتظار إضافي لك تلقائياً.',
    ),
    (
      'customer_unreachable',
      Icons.phone_missed_rounded,
      ZaadColors.goldLight,
      ZaadColors.brown,
      'العميل لا يرد أو العنوان غير واضح',
      'تعذر الوصول لموقع التسليم في عمّان',
      'حاول الاتصال بالعميل مرتين متتاليتين. إذا لم يتم الرد خلال 5 دقائق، تواصل مع فريق الدعم لتوثيق الحالة وحماية مستحقاتك.',
    ),
    (
      'payment_cod',
      Icons.payments_rounded,
      Color(0xFFECFCCB),
      ZaadColors.olive,
      'مشكلة في التحصيل أو الفاتورة',
      'خلاف على مبلغ الكاش أو عربون الفيزا',
      'تأكد من خانة "المطلوب تحصيله كاش" في بطاقة الطلب. الطلبات المدفوعة مسبقاً بالفيزا تظهر بقيمة تحصيل 0.000 د.أ.',
    ),
    (
      'vehicle_issue',
      Icons.build_rounded,
      Color(0xFFFEE2E2),
      Color(0xFFB91C1C),
      'عطل مفاجئ في المركبة أو حادث',
      'طلب إعادة إسناد الطلب لكابتن بديل فوراً',
      'سلامتك أولاً. عند تحويل البلاغ للدعم سيتم إرسال كابتن بديل قريب لاستلام الوجبة منك وإكمال التوصيل للعميل.',
    ),
  ];

  @override
  void dispose() {
    _noteController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final selected = _selectedKey == null
        ? null
        : _issues.where((e) => e.$1 == _selectedKey).firstOrNull;

    return ClipRRect(
      borderRadius: const BorderRadius.vertical(top: Radius.circular(34)),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
        child: Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: ZaadColors.cream.withValues(alpha: 0.97),
            borderRadius: const BorderRadius.vertical(top: Radius.circular(34)),
            border: Border.all(color: Colors.white, width: 1.4),
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Container(
                      width: 38,
                      height: 38,
                      decoration: const BoxDecoration(
                        color: ZaadColors.brown,
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(
                        Icons.headset_mic_rounded,
                        color: Colors.white,
                        size: 18,
                      ),
                    ),
                    const SizedBox(width: 10),
                    const Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'مركز مساعدة الكابتن',
                            style: TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 15,
                              color: ZaadColors.brown,
                            ),
                          ),
                          Text(
                            'اختر نوع المشكلة للحصول على حل سريع أو التحدث للدعم',
                            style: TextStyle(
                              fontSize: 10.5,
                              color: ZaadColors.brownSoft,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      tooltip: 'إغلاق',
                      onPressed: () => Navigator.pop(context),
                      icon: const Icon(Icons.close_rounded),
                    ),
                  ],
                ),
                const Divider(height: 18),
                if (selected == null) ...[
                  for (final issue in _issues)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(18),
                        onTap: () => setState(() => _selectedKey = issue.$1),
                        child: Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.9),
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: Colors.white),
                          ),
                          child: Row(
                            children: [
                              Container(
                                width: 38,
                                height: 38,
                                decoration: BoxDecoration(
                                  color: issue.$3,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Icon(
                                  issue.$2,
                                  color: issue.$4,
                                  size: 18,
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      issue.$5,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w800,
                                        fontSize: 12,
                                        color: ZaadColors.brown,
                                      ),
                                    ),
                                    Text(
                                      issue.$6,
                                      style: const TextStyle(
                                        fontSize: 10.5,
                                        color: ZaadColors.brownSoft,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const Icon(
                                Icons.chevron_left_rounded,
                                color: ZaadColors.brownSoft,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  const SizedBox(height: 4),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: ZaadColors.goldLight.withValues(alpha: 0.6),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Row(
                      children: [
                        const Expanded(
                          child: Text(
                            'خط الطوارئ المباشر: +962 79 000 0962',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: ZaadColors.brownDark,
                            ),
                          ),
                        ),
                        TextButton(
                          onPressed: () {
                            Clipboard.setData(
                              const ClipboardData(text: '+962790000962'),
                            );
                            Navigator.pop(context);
                            showZaadSnack(
                              context,
                              'تم نسخ رقم غرفة عمليات الكباتن',
                            );
                          },
                          child: const Text('نسخ'),
                        ),
                      ],
                    ),
                  ),
                ] else ...[
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.92),
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                selected.$5,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12.5,
                                  color: ZaadColors.brown,
                                ),
                              ),
                            ),
                            TextButton(
                              onPressed: () =>
                                  setState(() => _selectedKey = null),
                              child: const Text('تغيير القسم'),
                            ),
                          ],
                        ),
                        Text(
                          selected.$7,
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: Color(0xFF57534E),
                            height: 1.5,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _noteController,
                    decoration: InputDecoration(
                      labelText: 'تفاصيل إضافية لفريق العمليات (اختياري)',
                      filled: true,
                      fillColor: Colors.white,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: BorderSide.none,
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            foregroundColor: ZaadColors.brown,
                            backgroundColor: ZaadColors.goldLight,
                            side: BorderSide.none,
                            minimumSize: const Size.fromHeight(46),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(14),
                            ),
                          ),
                          onPressed: () {
                            Navigator.pop(context);
                            showZaadSnack(
                              context,
                              'تم تسجيل البلاغ في سجل الرحلة بنجاح',
                            );
                          },
                          child: const Text(
                            'تسجيل بلاغ سريع',
                            style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: FilledButton.icon(
                          style: FilledButton.styleFrom(
                            backgroundColor: ZaadColors.brown,
                            foregroundColor: Colors.white,
                            minimumSize: const Size.fromHeight(46),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(14),
                            ),
                          ),
                          onPressed: () {
                            Navigator.pop(context);
                            showZaadSnack(
                              context,
                              'جاري تحويلك لموظف دعم كباتن زاد المباشر...',
                            );
                          },
                          icon: const Icon(Icons.headset_mic_rounded, size: 16),
                          label: const Text(
                            'تواصل مع الدعم',
                            style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
