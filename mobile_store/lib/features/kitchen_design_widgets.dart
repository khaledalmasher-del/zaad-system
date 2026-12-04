import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:zaad_auth/zaad_auth.dart';

import 'dish_image_picker.dart';

class KitchenPortionSpec {
  const KitchenPortionSpec({
    required this.label,
    required this.price,
    this.available = true,
  });

  final String label;
  final double price;
  final bool available;

  Map<String, dynamic> toJson() => {
    'label': label,
    'price': double.parse(price.toStringAsFixed(3)),
    'available': available,
  };

  factory KitchenPortionSpec.fromJson(Map<String, dynamic> json) =>
      KitchenPortionSpec(
        label: '${json['label'] ?? 'وجبة'}',
        price: double.tryParse('${json['price'] ?? 0}') ?? 0.0,
        available: json['available'] != false,
      );
}

class KitchenDishMeta {
  const KitchenDishMeta({
    required this.cleanDescription,
    required this.prepTime,
    required this.allowCustomization,
    required this.customOptions,
    required this.portions,
  });

  final String cleanDescription;
  final String prepTime;
  final bool allowCustomization;
  final List<String> customOptions;
  final List<KitchenPortionSpec> portions;

  static final RegExp _metaPattern = RegExp(
    r'\s*\[ZAAD_META:(.*?)\]\s*$',
    dotAll: true,
  );

  static KitchenDishMeta fromProduct(Map<String, dynamic> product) {
    final rawDesc = '${product['description'] ?? ''}';
    final basePrice =
        double.tryParse('${product['merchantPrice'] ?? product['price'] ?? 0}') ??
        0.0;
    final match = _metaPattern.firstMatch(rawDesc);
    if (match != null) {
      final clean = rawDesc.replaceAll(_metaPattern, '').trim();
      try {
        final decoded = jsonDecode(match.group(1) ?? '{}');
        if (decoded is Map) {
          final rawPortions = decoded['portions'];
          final parsedPortions = rawPortions is List
              ? rawPortions
                    .whereType<Map>()
                    .map(
                      (p) => KitchenPortionSpec.fromJson(
                        Map<String, dynamic>.from(p),
                      ),
                    )
                    .toList()
              : <KitchenPortionSpec>[];
          final rawCustom = decoded['custom'];
          final parsedCustom = rawCustom is List
              ? rawCustom.map((e) => '$e').where((e) => e.isNotEmpty).toList()
              : <String>[];
          return KitchenDishMeta(
            cleanDescription: clean,
            prepTime: '${decoded['prep'] ?? '40 دقيقة'}',
            allowCustomization: decoded['allowCustom'] != false,
            customOptions: parsedCustom,
            portions: parsedPortions.isNotEmpty
                ? parsedPortions
                : [
                    KitchenPortionSpec(
                      label: 'الحجم القياسي',
                      price: basePrice,
                      available: product['isAvailable'] != false,
                    ),
                  ],
          );
        }
      } catch (_) {}
    }

    return KitchenDishMeta(
      cleanDescription: rawDesc.replaceAll(_metaPattern, '').trim(),
      prepTime: '${product['prepTime'] ?? '40 دقيقة'}',
      allowCustomization: true,
      customOptions: const ['بدون مكسرات', 'بدون بصل', 'زيادة لبن جميد'],
      portions: [
        KitchenPortionSpec(
          label: 'الحجم القياسي',
          price: basePrice,
          available: product['isAvailable'] != false,
        ),
      ],
    );
  }

  String encodeDescription() {
    final payload = jsonEncode({
      'prep': prepTime,
      'allowCustom': allowCustomization,
      'custom': allowCustomization ? customOptions : const <String>[],
      'portions': portions.map((p) => p.toJson()).toList(),
    });
    final prefix = cleanDescription.trim();
    if (prefix.isEmpty) return '[ZAAD_META:$payload]';
    return '$prefix\n[ZAAD_META:$payload]';
  }
}

class KitchenOrderViewModel {
  const KitchenOrderViewModel({
    required this.isPickup,
    required this.isPreorder,
    required this.scheduledLabel,
    required this.merchantSubtotal,
    required this.commissionRate,
    required this.commissionAmount,
    required this.merchantNet,
    required this.paidOnline,
    required this.remainingDue,
    required this.remainingMethodLabel,
    required this.isCarRequested,
    required this.captainRequestedNote,
  });

  final bool isPickup;
  final bool isPreorder;
  final String scheduledLabel;
  final double merchantSubtotal;
  final String commissionRate;
  final double commissionAmount;
  final double merchantNet;
  final double paidOnline;
  final double remainingDue;
  final String remainingMethodLabel;
  final bool isCarRequested;
  final String captainRequestedNote;

  factory KitchenOrderViewModel.fromOrder(
    Map<String, dynamic> order, {
    bool localCarOnly = false,
  }) {
    final notes = '${order['orderNotes'] ?? ''}';
    final status = '${order['status'] ?? 'pending'}';
    final isPickup =
        notes.contains('استلام من المطبخ') || order['isPickup'] == true;
    final isPreorder = notes.contains('طلب مسبق');
    final merchantSubtotal =
        double.tryParse(
          '${order['merchantSubtotal'] ?? order['subtotalAmount'] ?? order['totalPrice'] ?? 0}',
        ) ??
        0.0;
    final commissionRate = '${order['contractCommissionRate'] ?? '15.00'}';
    final commissionAmount =
        double.tryParse('${order['commissionAmount'] ?? 0}') ?? 0.0;
    final merchantNet =
        double.tryParse(
          '${order['merchantNet'] ?? order['merchantSubtotal'] ?? order['totalPrice'] ?? 0}',
        ) ??
        0.0;

    final customerTotal =
        double.tryParse('${order['totalPrice'] ?? merchantSubtotal}') ??
        merchantSubtotal;
    double paidOnline = 0.0;
    double remainingDue = customerTotal;
    String remainingMethodLabel = 'كاش عند التسليم';

    final visaMatch = RegExp(
      r'مدفوع\s+فيزا\s+([0-9]+(?:\.[0-9]+)?)',
    ).firstMatch(notes);
    final remMatch = RegExp(
      r'متبقي\s+([0-9]+(?:\.[0-9]+)?)\s*\(([^)]+)\)',
    ).firstMatch(notes);
    if (visaMatch != null) {
      paidOnline = double.tryParse(visaMatch.group(1) ?? '0') ?? 0.0;
    } else if (notes.contains('دفع كامل بالفيزا') ||
        notes.contains('بطاقة فيزا') ||
        order['paymentMethod'] == 'ONLINE') {
      paidOnline = customerTotal;
      remainingDue = 0.0;
      remainingMethodLabel = 'مدفوع بالكامل بالفيزا';
    }
    if (remMatch != null) {
      remainingDue = double.tryParse(remMatch.group(1) ?? '') ?? remainingDue;
      remainingMethodLabel = remMatch.group(2)?.trim() ?? remainingMethodLabel;
    } else if (paidOnline > 0 && remainingDue > 0) {
      remainingDue = (customerTotal - paidOnline).clamp(0.0, customerTotal);
      if (remainingDue <= 0.001) {
        remainingDue = 0.0;
        remainingMethodLabel = 'مدفوع بالكامل بالفيزا';
      }
    }

    String scheduledLabel;
    final preMatch = RegExp(r'طلب مسبق\s*\(([^)]+)\)').firstMatch(notes);
    if (status == 'delivered') {
      scheduledLabel = 'تم التسليم بنجاح';
    } else if (preMatch != null) {
      scheduledLabel = preMatch.group(1)?.trim() ?? 'طلب مسبق مجدول';
    } else if (order['preparationMinutes'] != null) {
      scheduledLabel = 'خلال ${order['preparationMinutes']} دقيقة';
    } else {
      scheduledLabel = isPickup ? 'استلام فوري' : 'توصيل فوري';
    }

    final isCar =
        localCarOnly ||
        notes.contains('سيارة حصراً') ||
        notes.contains('مخصص سيارة');
    return KitchenOrderViewModel(
      isPickup: isPickup,
      isPreorder: isPreorder,
      scheduledLabel: scheduledLabel,
      merchantSubtotal: merchantSubtotal,
      commissionRate: commissionRate,
      commissionAmount: commissionAmount,
      merchantNet: merchantNet,
      paidOnline: paidOnline,
      remainingDue: remainingDue,
      remainingMethodLabel: remainingMethodLabel,
      isCarRequested: isCar,
      captainRequestedNote: notes.contains('طلب كابتن:')
          ? notes.split('طلب كابتن:').last.trim()
          : (isCar ? 'مخصص سيارة' : 'إسناد عشوائي'),
    );
  }
}

class ZaadSlidingSegmentItem {
  const ZaadSlidingSegmentItem({
    required this.label,
    this.icon,
    this.badge,
  });

  final String label;
  final IconData? icon;
  final String? badge;
}

class ZaadSlidingSegmentTrack extends StatelessWidget {
  const ZaadSlidingSegmentTrack({
    required this.items,
    required this.selectedIndex,
    required this.onSelected,
    this.height = 44,
    this.activeFillGradient,
    this.activeTextColor = Colors.white,
    this.inactiveTextColor = ZaadColors.brownSoft,
    this.trackGradient,
    super.key,
  });

  final List<ZaadSlidingSegmentItem> items;
  final int selectedIndex;
  final ValueChanged<int> onSelected;
  final double height;
  final Gradient? activeFillGradient;
  final Color activeTextColor;
  final Color inactiveTextColor;
  final Gradient? trackGradient;

  @override
  Widget build(BuildContext context) {
    final count = items.length;
    if (count == 0) return const SizedBox.shrink();
    final safeIdx = selectedIndex.clamp(0, count - 1);
    final alignX = count == 1 ? 0.0 : -1.0 + (2.0 * safeIdx / (count - 1));

    return GestureDetector(
      onHorizontalDragEnd: (details) {
        final v = details.primaryVelocity ?? 0;
        if (v < -60 && safeIdx < count - 1) {
          onSelected(safeIdx + 1);
        } else if (v > 60 && safeIdx > 0) {
          onSelected(safeIdx - 1);
        }
      },
      child: ClipRRect(
        borderRadius: BorderRadius.circular(999),
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
          child: Container(
            height: height,
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(
              gradient:
                  trackGradient ??
                  const LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Color(0xE8FBF7F0), Color(0xD8EFE5D8)],
                  ),
              borderRadius: BorderRadius.circular(999),
              border: Border.all(
                color: Colors.white.withValues(alpha: 0.94),
                width: 1.5,
              ),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF4E2E14).withValues(alpha: 0.16),
                  blurRadius: 20,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: Stack(
              children: [
                AnimatedAlign(
                  duration: const Duration(milliseconds: 280),
                  curve: Curves.easeOutCubic,
                  alignment: AlignmentDirectional(alignX, 0),
                  child: FractionallySizedBox(
                    widthFactor: 1.0 / count,
                    heightFactor: 1.0,
                    child: Container(
                      decoration: BoxDecoration(
                        gradient:
                            activeFillGradient ??
                            const LinearGradient(
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                              colors: [ZaadColors.brown, ZaadColors.brownDark],
                            ),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: Colors.white.withValues(alpha: 0.35),
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: const Color(0xFF4E2E14).withValues(
                              alpha: 0.22,
                            ),
                            blurRadius: 12,
                            offset: const Offset(0, 3),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                Row(
                  children: [
                    for (var i = 0; i < count; i++)
                      Expanded(
                        child: GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTap: () => onSelected(i),
                          child: Center(
                            child: AnimatedDefaultTextStyle(
                              duration: const Duration(milliseconds: 220),
                              curve: Curves.easeOutCubic,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: i == safeIdx
                                    ? activeTextColor
                                    : inactiveTextColor,
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  if (items[i].icon != null) ...[
                                    Icon(
                                      items[i].icon,
                                      size: 15,
                                      color: i == safeIdx
                                          ? activeTextColor
                                          : inactiveTextColor,
                                    ),
                                    const SizedBox(width: 4),
                                  ],
                                  Flexible(
                                    child: Text(
                                      items[i].label,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  if (items[i].badge != null) ...[
                                    const SizedBox(width: 3),
                                    Text(
                                      '(${items[i].badge})',
                                      maxLines: 1,
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w800,
                                        color: i == safeIdx
                                            ? activeTextColor.withValues(
                                                alpha: 0.9,
                                              )
                                            : inactiveTextColor.withValues(
                                                alpha: 0.85,
                                              ),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class KitchenDarkHeroHeader extends StatelessWidget {
  const KitchenDarkHeroHeader({
    required this.kitchenName,
    required this.statusIndex,
    required this.todayOrdersCount,
    required this.todayNetSales,
    required this.ratingLabel,
    required this.onCycleStatus,
    required this.onOpenOpsSheet,
    this.onLogout,
    this.hasBranch = true,
    super.key,
  });

  final String kitchenName;
  final int statusIndex; // 0: open, 1: busy, 2: closed
  final int todayOrdersCount;
  final double todayNetSales;
  final String ratingLabel;
  final VoidCallback onCycleStatus;
  final VoidCallback onOpenOpsSheet;
  final Future<void> Function()? onLogout;
  final bool hasBranch;

  @override
  Widget build(BuildContext context) {
    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);
    final (dotColor, bgColor, borderColor, textColor, label) =
        switch (statusIndex) {
          1 => (
            const Color(0xFFFBBF24),
            const Color(0x33F59E0B),
            const Color(0x77FBBF24),
            const Color(0xFFFDE68A),
            'مشغول (ضغط طلبات)',
          ),
          2 => (
            const Color(0xFFF87171),
            const Color(0x33EF4444),
            const Color(0x77F87171),
            const Color(0xFFFECACA),
            'مغلق مؤقتاً',
          ),
          _ => (
            const Color(0xFF34D399),
            const Color(0x3310B981),
            const Color(0x7734D399),
            const Color(0xFFA7F3D0),
            'مفتوح للطلبات',
          ),
        };

    return ClipRRect(
      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(38)),
      child: Stack(
        children: [
          Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [ZaadColors.espresso, ZaadColors.espressoDeep],
                ),
                boxShadow: [
                  BoxShadow(
                    color: ZaadColors.espressoDeep.withValues(alpha: 0.48),
                    blurRadius: 36,
                    offset: const Offset(0, 18),
                  ),
                ],
              ),
            ),
          ),
          Positioned.fill(
            child: Opacity(
              opacity: 0.16,
              child: CustomPaint(
                painter: WovenMatPainter(opacity: 1.0, subtleOverlay: true),
              ),
            ),
          ),
          Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: RadialGradient(
                  center: const Alignment(0, -0.35),
                  radius: 1.25,
                  colors: [
                    const Color(0xFFD7AD63).withValues(alpha: 0.24),
                    const Color(0xFF2D2118).withValues(alpha: 0.90),
                  ],
                ),
              ),
            ),
          ),
          SafeArea(
            bottom: false,
            child: Padding(
              padding: EdgeInsets.fromLTRB(hPad, 12, hPad, 40),
              child: Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.10),
                  borderRadius: BorderRadius.circular(26),
                  border: Border.all(
                    color: Colors.white.withValues(alpha: 0.24),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Text(
                              'لوحة إدارة المطبخ',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w800,
                                color: Color(0xFFFCD34D),
                              ),
                            ),
                            Text(
                              kitchenName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 15,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ],
                        ),
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (hasBranch)
                              InkWell(
                                borderRadius: BorderRadius.circular(999),
                                onTap: onCycleStatus,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 11,
                                    vertical: 6,
                                  ),
                                  decoration: BoxDecoration(
                                    color: bgColor,
                                    borderRadius: BorderRadius.circular(999),
                                    border: Border.all(color: borderColor),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Container(
                                        width: 8,
                                        height: 8,
                                        decoration: BoxDecoration(
                                          color: dotColor,
                                          shape: BoxShape.circle,
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      Text(
                                        label,
                                        style: TextStyle(
                                          color: textColor,
                                          fontSize: 11,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            const SizedBox(width: 6),
                            InkWell(
                              borderRadius: BorderRadius.circular(999),
                              onTap: onOpenOpsSheet,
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
                                  Icons.tune_rounded,
                                  color: Colors.white,
                                  size: 16,
                                ),
                              ),
                            ),
                            if (onLogout != null) ...[
                              const SizedBox(width: 6),
                              InkWell(
                                borderRadius: BorderRadius.circular(999),
                                onTap: onLogout,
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
                                    Icons.logout_rounded,
                                    color: Colors.white,
                                    size: 16,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        _statCell('طلبات اليوم', '$todayOrdersCount طلب'),
                        const SizedBox(width: 8),
                        _statCell(
                          'صافي المبيعات',
                          formatJOD(todayNetSales),
                          valueColor: const Color(0xFFFCD34D),
                        ),
                        const SizedBox(width: 8),
                        _statCell('التقييم', ratingLabel),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _statCell(String label, String value, {Color valueColor = Colors.white}) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 8),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.10),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Column(
          children: [
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.78),
                fontSize: 10,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: valueColor,
                fontSize: 12,
                fontWeight: FontWeight.w800,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class KitchenBottomGlassDock extends StatelessWidget {
  const KitchenBottomGlassDock({
    required this.selectedIndex,
    required this.onSelect,
    super.key,
  });

  final int selectedIndex;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    return ZaadSlidingSegmentTrack(
      height: 58,
      selectedIndex: selectedIndex,
      onSelected: onSelect,
      activeTextColor: ZaadColors.brownDark,
      inactiveTextColor: ZaadColors.brownSoft,
      trackGradient: LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [
          const Color(0xFFFFFDFA).withValues(alpha: 0.90),
          const Color(0xFFF4EDE3).withValues(alpha: 0.86),
        ],
      ),
      activeFillGradient: LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [
          Colors.white.withValues(alpha: 0.98),
          const Color(0xFFF3EBE0).withValues(alpha: 0.88),
        ],
      ),
      items: const [
        ZaadSlidingSegmentItem(
          label: 'الطلبات',
          icon: Icons.notifications_active_rounded,
        ),
        ZaadSlidingSegmentItem(
          label: 'المنيو',
          icon: Icons.restaurant_menu_rounded,
        ),
        ZaadSlidingSegmentItem(
          label: 'الأرباح',
          icon: Icons.account_balance_wallet_rounded,
        ),
      ],
    );
  }
}

class KitchenRequestCaptainSheet extends StatefulWidget {
  const KitchenRequestCaptainSheet({
    required this.orderIdLabel,
    required this.areaLabel,
    required this.suggestCar,
    super.key,
  });

  final String orderIdLabel;
  final String areaLabel;
  final bool suggestCar;

  @override
  State<KitchenRequestCaptainSheet> createState() =>
      _KitchenRequestCaptainSheetState();
}

class _KitchenRequestCaptainSheetState
    extends State<KitchenRequestCaptainSheet> {
  late bool _carOnly = widget.suggestCar;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: const BorderRadius.vertical(top: Radius.circular(34)),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
        child: Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: ZaadColors.cream.withValues(alpha: 0.95),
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
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'طلب كابتن لتوصيل الطلب',
                            style: TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 15,
                              color: ZaadColors.brown,
                            ),
                          ),
                          Text(
                            'الطلب ${widget.orderIdLabel} • ${widget.areaLabel}',
                            style: const TextStyle(
                              fontSize: 11,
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
                const Divider(height: 20),
                const Text(
                  'نوع المركبة المطلوبة:',
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 12,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(height: 10),
                _vehicleChoiceCard(
                  selected: !_carOnly,
                  icon: Icons.shuffle_rounded,
                  title: 'مركبة عشوائية (الافتراضي)',
                  subtitle: 'إسناد تلقائي لأقرب كابتن متاح (سكوتر أو سيارة)',
                  badge: 'أسرع',
                  onTap: () => setState(() => _carOnly = false),
                ),
                const SizedBox(height: 10),
                _vehicleChoiceCard(
                  selected: _carOnly,
                  icon: Icons.directions_car_rounded,
                  title: 'تخصيص سيارة حصراً (Car Only)',
                  subtitle:
                      'للصدور الكبيرة والولائم التي لا تصلح للنقل بالسكوتر',
                  onTap: () => setState(() => _carOnly = true),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: ZaadColors.brown,
                    foregroundColor: Colors.white,
                    minimumSize: const Size.fromHeight(50),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(18),
                    ),
                  ),
                  onPressed: () => Navigator.pop(context, _carOnly),
                  icon: const Icon(Icons.send_rounded, size: 17),
                  label: const Text(
                    'إرسال طلب الكابتن الآن',
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _vehicleChoiceCard({
    required bool selected,
    required IconData icon,
    required String title,
    required String subtitle,
    required VoidCallback onTap,
    String? badge,
  }) {
    return InkWell(
      borderRadius: BorderRadius.circular(20),
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOutCubic,
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: selected
              ? Colors.white.withValues(alpha: 0.96)
              : Colors.white.withValues(alpha: 0.65),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: selected ? ZaadColors.brown : Colors.white,
            width: selected ? 2 : 1,
          ),
        ),
        child: Row(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                color: selected
                    ? ZaadColors.goldLight
                    : ZaadColors.brown.withValues(alpha: 0.10),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Icon(icon, color: ZaadColors.brown, size: 20),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 12.5,
                      color: ZaadColors.brown,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: const TextStyle(
                      fontSize: 10.5,
                      color: ZaadColors.brownSoft,
                    ),
                  ),
                ],
              ),
            ),
            if (badge != null)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: ZaadColors.brown,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  badge,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class KitchenDishEditorResult {
  const KitchenDishEditorResult({
    this.deleteRequested = false,
    this.payload,
  });

  final bool deleteRequested;
  final Map<String, dynamic>? payload;
}

class KitchenDishEditorSheet extends StatefulWidget {
  const KitchenDishEditorSheet({
    required this.categories,
    this.existingProduct,
    this.onUploadImage,
    super.key,
  });

  final List<Map<String, dynamic>> categories;
  final Map<String, dynamic>? existingProduct;
  final Future<String?> Function(
    Uint8List bytes,
    String fileName,
    String mimeType,
  )?
  onUploadImage;

  @override
  State<KitchenDishEditorSheet> createState() => _KitchenDishEditorSheetState();
}

class _KitchenDishEditorSheetState extends State<KitchenDishEditorSheet> {
  late final TextEditingController _nameController;
  late final TextEditingController _descController;
  late final TextEditingController _prepController;
  late final TextEditingController _stockController;
  late final TextEditingController _skuController;
  late final TextEditingController _imageController;
  final _newOptController = TextEditingController();

  late String? _categoryId;
  late bool _isAvailable;
  late bool _allowCustomization;
  bool _uploadingImage = false;
  late List<String> _customOptions;
  late List<KitchenPortionSpec> _portions;

  @override
  void initState() {
    super.initState();
    final existing = widget.existingProduct;
    final meta = existing != null
        ? KitchenDishMeta.fromProduct(existing)
        : const KitchenDishMeta(
            cleanDescription: '',
            prepTime: '40 دقيقة',
            allowCustomization: true,
            customOptions: ['إزالة ثوم', 'بدون بصل'],
            portions: [
              KitchenPortionSpec(label: 'صحن فردي', price: 5.000),
            ],
          );

    _nameController = TextEditingController(text: '${existing?['name'] ?? ''}');
    _descController = TextEditingController(text: meta.cleanDescription);
    _prepController = TextEditingController(text: meta.prepTime);
    _stockController = TextEditingController(
      text: '${existing?['inventoryQuantity'] ?? ''}',
    );
    _skuController = TextEditingController(text: '${existing?['sku'] ?? ''}');
    _imageController = TextEditingController(
      text: '${existing?['imageUrl'] ?? ''}',
    );
    _categoryId = existing?['categoryId']?.toString();
    _isAvailable = existing?['isAvailable'] != false;
    _allowCustomization = meta.allowCustomization;
    _customOptions = List<String>.from(meta.customOptions);
    _portions = List<KitchenPortionSpec>.from(meta.portions);
  }

  @override
  void dispose() {
    _nameController.dispose();
    _descController.dispose();
    _prepController.dispose();
    _stockController.dispose();
    _skuController.dispose();
    _imageController.dispose();
    _newOptController.dispose();
    super.dispose();
  }

  void _addPortion() {
    setState(() {
      _portions.add(
        const KitchenPortionSpec(
          label: 'سدر عائلي',
          price: 15.000,
          available: true,
        ),
      );
    });
  }

  void _addCustomOption() {
    final val = _newOptController.text.trim();
    if (val.isEmpty) return;
    setState(() {
      if (!_customOptions.contains(val)) {
        _customOptions.add(val);
      }
      _newOptController.clear();
    });
  }

  void _save() {
    final name = _nameController.text.trim();
    if (name.isEmpty) {
      showZaadSnack(context, 'يرجى إدخال اسم الطبخة');
      return;
    }
    final parsedStock = _stockController.text.trim().isEmpty
        ? null
        : int.tryParse(_stockController.text.trim());
    if (_stockController.text.trim().isNotEmpty && parsedStock == null) {
      showZaadSnack(context, 'يرجى إدخال كمية مخزون صحيحة');
      return;
    }
    final activePortions = _portions.where((p) => p.available).toList();
    final refPrice =
        (activePortions.isNotEmpty ? activePortions.first : _portions.first)
            .price;
    final cleanPrice = double.parse(refPrice.toStringAsFixed(3));
    final meta = KitchenDishMeta(
      cleanDescription: _descController.text.trim(),
      prepTime: _prepController.text.trim().isEmpty
          ? '40 دقيقة'
          : _prepController.text.trim(),
      allowCustomization: _allowCustomization,
      customOptions: _allowCustomization ? _customOptions : const [],
      portions: _portions,
    );
    Navigator.pop(
      context,
      KitchenDishEditorResult(
        payload: {
          if (widget.existingProduct != null)
            'id': widget.existingProduct!['id'],
          'name': name,
          'description': meta.encodeDescription(),
          'price': cleanPrice,
          'inventoryQuantity': parsedStock,
          'sku': _skuController.text.trim(),
          'imageUrl': _imageController.text.trim(),
          'categoryId': _categoryId,
          'currencyCode': widget.existingProduct?['currencyCode'] ?? 'JOD',
          'isAvailable': _isAvailable,
        },
      ),
    );
  }

  Future<void> _pickAndUploadImage() async {
    if (_uploadingImage) return;
    final picked = await pickDishImageFromDevice();
    if (picked == null) {
      if (mounted && widget.onUploadImage == null) {
        showZaadSnack(context, 'يمكنك لصق رابط صورة الطبق مباشرة');
      }
      return;
    }
    if (picked.bytes.length > 5 * 1024 * 1024) {
      if (mounted) {
        showZaadSnack(context, 'حجم الصورة يجب أن لا يتجاوز 5 ميغابايت');
      }
      return;
    }
    if (widget.onUploadImage == null) {
      if (mounted) {
        showZaadSnack(context, 'خدمة رفع الملفات غير مفعلة في هذا الوضع');
      }
      return;
    }
    setState(() => _uploadingImage = true);
    try {
      final url = await widget.onUploadImage!(
        picked.bytes,
        picked.fileName,
        picked.mimeType,
      );
      if (url != null && url.trim().isNotEmpty && mounted) {
        setState(() => _imageController.text = url.trim());
        showZaadSnack(context, 'تم رفع صورة الطبق بنجاح');
      }
    } catch (error) {
      if (mounted) {
        showZaadSnack(context, 'تعذر رفع الصورة: $error');
      }
    } finally {
      if (mounted) setState(() => _uploadingImage = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final existing = widget.existingProduct;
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
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            existing == null
                                ? 'إضافة وجبة بيتية جديدة'
                                : 'تعديل: ${existing['name']}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 15,
                              color: ZaadColors.brown,
                            ),
                          ),
                          const Text(
                            'إدارة الأحجام، الأسعار، التسكير، وخيارات التعديل للعميل',
                            style: TextStyle(
                              fontSize: 11,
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
                Row(
                  children: [
                    Expanded(
                      flex: 2,
                      child: TextField(
                        controller: _nameController,
                        decoration: InputDecoration(
                          labelText: 'اسم الطبخة / الوجبة',
                          filled: true,
                          fillColor: Colors.white,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(14),
                            borderSide: BorderSide.none,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextField(
                        controller: _prepController,
                        decoration: InputDecoration(
                          labelText: 'وقت التحضير',
                          filled: true,
                          fillColor: Colors.white,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(14),
                            borderSide: BorderSide.none,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _descController,
                  maxLines: 2,
                  decoration: InputDecoration(
                    labelText: 'وصف الوجبة والمكونات (اختياري)',
                    filled: true,
                    fillColor: Colors.white,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.88),
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text(
                        'صورة الوجبة (تظهر في تطبيق الزبون)',
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 12,
                          color: ZaadColors.brown,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [
                          Container(
                            width: 74,
                            height: 74,
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(
                                color: ZaadColors.gold.withValues(alpha: 0.45),
                              ),
                            ),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(15),
                              child: Stack(
                                children: [
                                  const Positioned.fill(
                                    child: CustomPaint(
                                      painter: WovenMatPainter(opacity: 0.92),
                                    ),
                                  ),
                                  if (resolveZaadMediaUrl(
                                        _imageController.text,
                                      ) !=
                                      null)
                                    Positioned.fill(
                                      child: Image.network(
                                        resolveZaadMediaUrl(
                                          _imageController.text,
                                        )!,
                                        fit: BoxFit.cover,
                                        errorBuilder: (_, _, _) => const Center(
                                          child: Icon(
                                            Icons.broken_image_outlined,
                                            color: Colors.white,
                                          ),
                                        ),
                                      ),
                                    )
                                  else
                                    const Center(
                                      child: Icon(
                                        Icons.add_a_photo_rounded,
                                        color: Colors.white,
                                        size: 24,
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 6,
                                  children: [
                                    FilledButton.icon(
                                      style: FilledButton.styleFrom(
                                        backgroundColor: ZaadColors.brown,
                                        foregroundColor: Colors.white,
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 12,
                                          vertical: 8,
                                        ),
                                      ),
                                      onPressed: _uploadingImage
                                          ? null
                                          : _pickAndUploadImage,
                                      icon: _uploadingImage
                                          ? const SizedBox(
                                              width: 14,
                                              height: 14,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 2,
                                                color: Colors.white,
                                              ),
                                            )
                                          : const Icon(
                                              Icons.upload_rounded,
                                              size: 16,
                                            ),
                                      label: Text(
                                        _uploadingImage
                                            ? 'جاري الرفع...'
                                            : 'رفع صورة من الجهاز',
                                        style: const TextStyle(fontSize: 11),
                                      ),
                                    ),
                                    if (_imageController.text.trim().isNotEmpty)
                                      TextButton.icon(
                                        onPressed: () => setState(
                                          () => _imageController.clear(),
                                        ),
                                        icon: const Icon(
                                          Icons.delete_outline_rounded,
                                          size: 15,
                                          color: Color(0xFFDC2626),
                                        ),
                                        label: const Text(
                                          'إزالة',
                                          style: TextStyle(
                                            fontSize: 11,
                                            color: Color(0xFFDC2626),
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                TextField(
                                  controller: _imageController,
                                  onChanged: (_) => setState(() {}),
                                  decoration: InputDecoration(
                                    isDense: true,
                                    hintText: 'أو ألصق رابط الصورة (https://...)',
                                    filled: true,
                                    fillColor: ZaadColors.cream,
                                    border: OutlineInputBorder(
                                      borderRadius: BorderRadius.circular(12),
                                      borderSide: BorderSide.none,
                                    ),
                                  ),
                                  style: const TextStyle(fontSize: 11.5),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String?>(
                        initialValue: _categoryId,
                        isExpanded: true,
                        decoration: InputDecoration(
                          labelText: 'القسم',
                          filled: true,
                          fillColor: Colors.white,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(14),
                            borderSide: BorderSide.none,
                          ),
                        ),
                        items: [
                          const DropdownMenuItem<String?>(
                            value: null,
                            child: Text('بدون قسم'),
                          ),
                          for (final c in widget.categories)
                            DropdownMenuItem<String?>(
                              value: c['id'].toString(),
                              child: Text('${c['name']}'),
                            ),
                        ],
                        onChanged: (v) => setState(() => _categoryId = v),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextField(
                        controller: _stockController,
                        keyboardType: TextInputType.number,
                        decoration: InputDecoration(
                          labelText: 'المخزون (اختياري)',
                          filled: true,
                          fillColor: Colors.white,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(14),
                            borderSide: BorderSide.none,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.88),
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Row(
                    children: [
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'حالة توفر الوجبة بالكامل',
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                                color: ZaadColors.brown,
                              ),
                            ),
                            Text(
                              'تسكير الوجبة يخفيها مؤقتاً من الطلب',
                              style: TextStyle(
                                fontSize: 10.5,
                                color: ZaadColors.brownSoft,
                              ),
                            ),
                          ],
                        ),
                      ),
                      FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: _isAvailable
                              ? ZaadColors.olive
                              : const Color(0xFFDC2626),
                          foregroundColor: Colors.white,
                        ),
                        onPressed: () =>
                            setState(() => _isAvailable = !_isAvailable),
                        child: Text(
                          _isAvailable ? 'متاحة للطلب' : 'مغلقة (مسكّرة)',
                          style: const TextStyle(fontSize: 11),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.88),
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          const Expanded(
                            child: Text(
                              'الأحجام والأسعار (د.أ)',
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                                color: ZaadColors.brown,
                              ),
                            ),
                          ),
                          TextButton.icon(
                            onPressed: _addPortion,
                            icon: const Icon(Icons.add_rounded, size: 16),
                            label: const Text('إضافة حجم'),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      for (var i = 0; i < _portions.length; i++) ...[
                        Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: ZaadColors.cream,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                flex: 3,
                                child: TextFormField(
                                  initialValue: _portions[i].label,
                                  onChanged: (v) {
                                    _portions[i] = KitchenPortionSpec(
                                      label: v,
                                      price: _portions[i].price,
                                      available: _portions[i].available,
                                    );
                                  },
                                  decoration: const InputDecoration(
                                    isDense: true,
                                    filled: true,
                                    fillColor: Colors.white,
                                    hintText: 'اسم الحجم',
                                    border: OutlineInputBorder(
                                      borderSide: BorderSide.none,
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 6),
                              Expanded(
                                flex: 2,
                                child: TextFormField(
                                  initialValue: _portions[i].price
                                      .toStringAsFixed(3),
                                  keyboardType:
                                      const TextInputType.numberWithOptions(
                                        decimal: true,
                                      ),
                                  onChanged: (v) {
                                    _portions[i] = KitchenPortionSpec(
                                      label: _portions[i].label,
                                      price: double.tryParse(v) ?? 0.0,
                                      available: _portions[i].available,
                                    );
                                  },
                                  decoration: const InputDecoration(
                                    isDense: true,
                                    filled: true,
                                    fillColor: Colors.white,
                                    hintText: '0.000',
                                    border: OutlineInputBorder(
                                      borderSide: BorderSide.none,
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 6),
                              InkWell(
                                borderRadius: BorderRadius.circular(10),
                                onTap: () => setState(() {
                                  _portions[i] = KitchenPortionSpec(
                                    label: _portions[i].label,
                                    price: _portions[i].price,
                                    available: !_portions[i].available,
                                  );
                                }),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 8,
                                  ),
                                  decoration: BoxDecoration(
                                    color: _portions[i].available
                                        ? ZaadColors.olive.withValues(alpha: 0.14)
                                        : const Color(0xFFFEE2E2),
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                  child: Text(
                                    _portions[i].available ? 'متاح' : 'مسكّر',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w800,
                                      color: _portions[i].available
                                          ? ZaadColors.olive
                                          : const Color(0xFFDC2626),
                                    ),
                                  ),
                                ),
                              ),
                              if (_portions.length > 1)
                                IconButton(
                                  constraints: const BoxConstraints(),
                                  padding: const EdgeInsets.all(4),
                                  onPressed: () =>
                                      setState(() => _portions.removeAt(i)),
                                  icon: const Icon(
                                    Icons.close_rounded,
                                    size: 16,
                                    color: Color(0xFFDC2626),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.88),
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          const Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'السماح للعميل بتعديل المكونات',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 12,
                                    color: ZaadColors.brown,
                                  ),
                                ),
                                Text(
                                  'مثل: إزالة ثوم، بدون بصل، أو ملاحظات خاصة',
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    color: ZaadColors.brownSoft,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          FilledButton(
                            style: FilledButton.styleFrom(
                              backgroundColor: _allowCustomization
                                  ? ZaadColors.brown
                                  : Colors.grey.shade400,
                              foregroundColor: Colors.white,
                            ),
                            onPressed: () => setState(
                              () => _allowCustomization = !_allowCustomization,
                            ),
                            child: Text(
                              _allowCustomization
                                  ? 'مسموح بالتعديل'
                                  : 'غير قابل للتعديل',
                              style: const TextStyle(fontSize: 10.5),
                            ),
                          ),
                        ],
                      ),
                      if (_allowCustomization) ...[
                        const Divider(height: 18),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [
                            for (var i = 0; i < _customOptions.length; i++)
                              Chip(
                                label: Text(
                                  _customOptions[i],
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                backgroundColor: ZaadColors.goldLight,
                                onDeleted: () => setState(
                                  () => _customOptions.removeAt(i),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _newOptController,
                                decoration: InputDecoration(
                                  isDense: true,
                                  hintText: 'أضف خياراً (مثال: زيادة دقوس)',
                                  filled: true,
                                  fillColor: ZaadColors.cream,
                                  border: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(12),
                                    borderSide: BorderSide.none,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            FilledButton(
                              style: FilledButton.styleFrom(
                                backgroundColor: ZaadColors.brown,
                                foregroundColor: Colors.white,
                              ),
                              onPressed: _addCustomOption,
                              child: const Text('إضافة'),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    if (existing != null) ...[
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: const Color(0xFFDC2626),
                          side: const BorderSide(color: Color(0xFFFCA5A5)),
                          backgroundColor: const Color(0xFFFEF2F2),
                          minimumSize: const Size(0, 48),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        onPressed: () => Navigator.pop(
                          context,
                          const KitchenDishEditorResult(deleteRequested: true),
                        ),
                        icon: const Icon(Icons.delete_outline_rounded, size: 18),
                        label: const Text('حذف'),
                      ),
                      const SizedBox(width: 8),
                    ],
                    Expanded(
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: ZaadColors.brown,
                          foregroundColor: Colors.white,
                          minimumSize: const Size.fromHeight(48),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        onPressed: _save,
                        child: const Text(
                          'حفظ التعديلات ونشرها',
                          style: TextStyle(fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class KitchenDeleteConfirmDialog extends StatelessWidget {
  const KitchenDeleteConfirmDialog({required this.dishName, super.key});

  final String dishName;

  @override
  Widget build(BuildContext context) {
    return Dialog(
      backgroundColor: Colors.transparent,
      child: GlassContainer(
        borderRadius: 30,
        padding: const EdgeInsets.all(20),
        tintColor: ZaadColors.cream.withValues(alpha: 0.97),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 50,
              height: 50,
              decoration: BoxDecoration(
                color: const Color(0xFFFEE2E2),
                borderRadius: BorderRadius.circular(16),
              ),
              child: const Icon(
                Icons.delete_outline_rounded,
                color: Color(0xFFDC2626),
                size: 26,
              ),
            ),
            const SizedBox(height: 12),
            const Text(
              'حذف الوجبة نهائياً؟',
              style: TextStyle(
                fontWeight: FontWeight.w900,
                fontSize: 15,
                color: ZaadColors.brown,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              'هل أنت متأكد من حذف "$dishName" وجميع أحجامها نهائياً من المنيو؟',
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 12, color: Color(0xFF57534E)),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: ZaadColors.brown,
                      backgroundColor: Colors.white,
                      side: const BorderSide(color: Colors.white),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: () => Navigator.pop(context, false),
                    child: const Text('تراجع'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFFDC2626),
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: () => Navigator.pop(context, true),
                    child: const Text('نعم، احذف الوجبة'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
