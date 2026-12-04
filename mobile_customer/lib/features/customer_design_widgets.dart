import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:zaad_auth/zaad_auth.dart';

class ZaadCategorySpec {
  const ZaadCategorySpec({
    required this.id,
    required this.label,
    required this.subtitle,
    required this.icon,
    required this.subcategories,
  });

  final String id;
  final String label;
  final String subtitle;
  final IconData icon;
  final List<(String id, String label)> subcategories;
}

const zaadCategories = <ZaadCategorySpec>[
  ZaadCategorySpec(
    id: 'mains',
    label: 'طبخات رئيسية',
    subtitle: 'منسف، مقلوبة، دوالي، أوزي',
    icon: Icons.soup_kitchen_rounded,
    subcategories: [
      ('all', 'الكل'),
      ('منسف', 'منسف كركي'),
      ('مقلوبة', 'مقلوبة'),
      ('دوالي', 'دوالي ويلنجي'),
    ],
  ),
  ZaadCategorySpec(
    id: 'feasts',
    label: 'عزائم وولائم',
    subtitle: 'سدر منسف، خروف محشي، مناسبات',
    icon: Icons.workspace_premium_rounded,
    subcategories: [
      ('all', 'الكل'),
      ('منسف', 'صدور منسف'),
      ('ولائم', 'ولائم عائلية'),
      ('مقلوبة', 'طناجر عزائم'),
    ],
  ),
  ZaadCategorySpec(
    id: 'pastries',
    label: 'معجنات ومسخن',
    subtitle: 'مسخن رول، فطائر، شيشبرك',
    icon: Icons.bakery_dining_rounded,
    subcategories: [
      ('all', 'الكل'),
      ('مسخن', 'مسخن بلدي'),
      ('معجنات', 'فطائر ومعجنات'),
      ('شيشبرك', 'شيشبرك'),
    ],
  ),
  ZaadCategorySpec(
    id: 'grills',
    label: 'صواني فرن ومشاوي',
    subtitle: 'كفتة بالطحينية، دجاج محمر',
    icon: Icons.local_fire_department_rounded,
    subcategories: [
      ('all', 'الكل'),
      ('صواني', 'صواني فرن'),
      ('دجاج', 'دجاج محمر'),
    ],
  ),
  ZaadCategorySpec(
    id: 'appetizers',
    label: 'مقبلات وكبة',
    subtitle: 'كبة مقلية، ورق عنب، سلطات',
    icon: Icons.restaurant_rounded,
    subcategories: [
      ('all', 'الكل'),
      ('كبة', 'كبة مقلية ومشوية'),
      ('ورق عنب', 'ورق عنب'),
    ],
  ),
  ZaadCategorySpec(
    id: 'sweets',
    label: 'حلويات بيتية',
    subtitle: 'كنافة، معمول، هريسة',
    icon: Icons.cake_rounded,
    subcategories: [
      ('all', 'الكل'),
      ('كنافة', 'كنافة نابلسية'),
      ('معمول', 'معمول بالتمر'),
      ('هريسة', 'هريسة بالقشطة'),
    ],
  ),
  ZaadCategorySpec(
    id: 'mouneh',
    label: 'مونة ومخللات',
    subtitle: 'مكدوس، لبنة، زيتون ومخللات',
    icon: Icons.kitchen_rounded,
    subcategories: [
      ('all', 'الكل'),
      ('مكدوس', 'مكدوس بالجوز'),
      ('لبنة', 'لبنة بلدية'),
      ('مخلل', 'مخللات بيتية'),
    ],
  ),
  ZaadCategorySpec(
    id: 'healthy',
    label: 'أكل صحي ودايت',
    subtitle: 'وجبات متوازنة قليلة الدسم',
    icon: Icons.eco_rounded,
    subcategories: [
      ('all', 'الكل'),
      ('مشوي', 'مشويات صحية'),
      ('سلطات', 'سلطات وشوربات'),
    ],
  ),
];

String zaadFormatArabicDateTime(DateTime dt) {
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final targetDay = DateTime(dt.year, dt.month, dt.day);
  final diff = targetDay.difference(today).inDays;
  const weekdays = [
    'الإثنين',
    'الثلاثاء',
    'الأربعاء',
    'الخميس',
    'الجمعة',
    'السبت',
    'الأحد',
  ];
  final String dayLabel;
  if (diff == 0) {
    dayLabel = 'اليوم';
  } else if (diff == 1) {
    dayLabel = 'غداً';
  } else {
    dayLabel = '${weekdays[dt.weekday - 1]} ${dt.day}/${dt.month}';
  }
  final hour12 = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
  final minute = dt.minute.toString().padLeft(2, '0');
  final period = dt.hour >= 12 ? 'مساءً' : 'صباحاً';
  return '$dayLabel - الساعة $hour12:$minute $period';
}

String zaadDefaultPreorderLabel() {
  final target = DateTime.now().add(const Duration(hours: 3));
  final roundedMin = ((target.minute / 5).ceil() * 5) % 60;
  final hourShift = target.minute > 55 ? 1 : 0;
  return zaadFormatArabicDateTime(
    DateTime(
      target.year,
      target.month,
      target.day,
      target.hour + hourShift,
      roundedMin,
    ),
  );
}

DateTime zaadParseArabicDateTime(String label) {
  final now = DateTime.now();
  final base = DateTime(now.year, now.month, now.day);
  DateTime day = base;
  if (label.startsWith('غداً')) {
    day = base.add(const Duration(days: 1));
  } else if (!label.startsWith('اليوم')) {
    final dateMatch = RegExp(r'(\d{1,2})/(\d{1,2})').firstMatch(label);
    if (dateMatch != null) {
      final d = int.tryParse(dateMatch.group(1) ?? '') ?? now.day;
      final m = int.tryParse(dateMatch.group(2) ?? '') ?? now.month;
      var yr = now.year;
      final candidate = DateTime(yr, m, d);
      if (candidate.isBefore(base)) yr += 1;
      day = DateTime(yr, m, d);
    }
  }
  final timeMatch = RegExp(r'(\d{1,2}):(\d{2})').firstMatch(label);
  var hour24 = (now.hour + 3) % 24;
  var minute = ((now.minute / 5).ceil() * 5) % 60;
  if (timeMatch != null) {
    final h12 = (int.tryParse(timeMatch.group(1) ?? '') ?? 12).clamp(1, 12);
    minute = (int.tryParse(timeMatch.group(2) ?? '') ?? 0).clamp(0, 59);
    final isPm = label.contains('مساءً') || label.contains('ظهراً');
    if (isPm) {
      hour24 = h12 == 12 ? 12 : h12 + 12;
    } else {
      hour24 = h12 == 12 ? 0 : h12;
    }
  }
  return DateTime(day.year, day.month, day.day, hour24, minute);
}

class ZaadGlassDateTimeField extends StatelessWidget {
  const ZaadGlassDateTimeField({
    required this.value,
    required this.onChanged,
    this.label = 'تحديد التاريخ والوقت',
    super.key,
  });

  final String value;
  final ValueChanged<String> onChanged;
  final String label;

  Future<void> _openPicker(BuildContext context) async {
    final initial = value.trim().isNotEmpty
        ? zaadParseArabicDateTime(value)
        : DateTime.now().add(const Duration(hours: 3));
    final picked = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      constraints: BoxConstraints(
        maxWidth: MediaQuery.sizeOf(context).width,
      ),
      builder: (_) => Padding(
        padding: EdgeInsets.only(
          left: zaadHorizontalPadding(MediaQuery.sizeOf(context).width) / 2,
          right: zaadHorizontalPadding(MediaQuery.sizeOf(context).width) / 2,
          bottom: MediaQuery.of(context).viewInsets.bottom + 12,
        ),
        child: ZaadGlassDateTimeSheet(initialDateTime: initial),
      ),
    );
    if (picked != null) {
      onChanged(picked);
    }
  }

  @override
  Widget build(BuildContext context) {
    final displayValue = value.trim().isNotEmpty
        ? value
        : zaadDefaultPreorderLabel();
    return InkWell(
      borderRadius: BorderRadius.circular(18),
      onTap: () => _openPicker(context),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topRight,
            end: Alignment.bottomLeft,
            colors: [
              Colors.white.withValues(alpha: 0.90),
              ZaadColors.goldLight.withValues(alpha: 0.42),
            ],
          ),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: Colors.white.withValues(alpha: 0.94),
            width: 1.2,
          ),
          boxShadow: [
            BoxShadow(
              color: ZaadColors.brown.withValues(alpha: 0.08),
              blurRadius: 12,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [ZaadColors.gold, ZaadColors.brown],
                    ),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(
                    Icons.schedule_rounded,
                    color: Colors.white,
                    size: 18,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        label,
                        style: const TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                          color: ZaadColors.brownSoft,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        displayValue,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                          color: ZaadColors.brownDark,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.88),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.white),
                  ),
                  child: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        Icons.tune_rounded,
                        size: 14,
                        color: ZaadColors.brown,
                      ),
                      SizedBox(width: 4),
                      Text(
                        'تغيير',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          color: ZaadColors.brown,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
      ),
    );
  }
}

class ZaadGlassDateTimeSheet extends StatefulWidget {
  const ZaadGlassDateTimeSheet({required this.initialDateTime, super.key});

  final DateTime initialDateTime;

  @override
  State<ZaadGlassDateTimeSheet> createState() => _ZaadGlassDateTimeSheetState();
}

class _ZaadGlassDateTimeSheetState extends State<ZaadGlassDateTimeSheet> {
  late DateTime _selectedDate;
  late int _hour12;
  late int _minute;
  late bool _isPm;
  late FixedExtentScrollController _hourController;
  late FixedExtentScrollController _minuteController;

  @override
  void initState() {
    super.initState();
    final dt = widget.initialDateTime;
    _selectedDate = DateTime(dt.year, dt.month, dt.day);
    _isPm = dt.hour >= 12;
    _hour12 = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
    _minute = dt.minute;
    _hourController = FixedExtentScrollController(initialItem: _hour12 - 1);
    _minuteController = FixedExtentScrollController(initialItem: _minute);
  }

  @override
  void dispose() {
    _hourController.dispose();
    _minuteController.dispose();
    super.dispose();
  }

  DateTime get _combinedDateTime {
    final hour24 = _isPm
        ? (_hour12 == 12 ? 12 : _hour12 + 12)
        : (_hour12 == 12 ? 0 : _hour12);
    return DateTime(
      _selectedDate.year,
      _selectedDate.month,
      _selectedDate.day,
      hour24,
      _minute,
    );
  }

  Future<void> _pickCalendarDate() async {
    final now = DateTime.now();
    final first = DateTime(now.year, now.month, now.day);
    final picked = await showDatePicker(
      context: context,
      initialDate: _selectedDate.isBefore(first) ? first : _selectedDate,
      firstDate: first,
      lastDate: first.add(const Duration(days: 60)),
      builder: (ctx, child) => Theme(
        data: Theme.of(ctx).copyWith(
          colorScheme: const ColorScheme.light(
            primary: ZaadColors.brown,
            secondary: ZaadColors.gold,
            surface: ZaadColors.cream,
            onSurface: ZaadColors.espresso,
          ),
        ),
        child: child ?? const SizedBox.shrink(),
      ),
    );
    if (picked != null && mounted) {
      setState(() => _selectedDate = DateTime(picked.year, picked.month, picked.day));
    }
  }

  void _stepHour(int delta) {
    final nextIdx = ((_hour12 - 1 + delta) % 12 + 12) % 12;
    _hourController.animateToItem(
      nextIdx,
      duration: const Duration(milliseconds: 200),
      curve: Curves.easeOutCubic,
    );
    setState(() => _hour12 = nextIdx + 1);
  }

  void _stepMinute(int delta) {
    final nextIdx = ((_minute + delta) % 60 + 60) % 60;
    _minuteController.animateToItem(
      nextIdx,
      duration: const Duration(milliseconds: 200),
      curve: Curves.easeOutCubic,
    );
    setState(() => _minute = nextIdx);
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final days = List<DateTime>.generate(
      14,
      (i) => today.add(Duration(days: i)),
    );
    const weekdaysShort = [
      'إثنين',
      'ثلاثاء',
      'أربعاء',
      'خميس',
      'جمعة',
      'سبت',
      'أحد',
    ];

    return ClipRRect(
      borderRadius: BorderRadius.circular(32),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
        child: Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topRight,
              end: Alignment.bottomLeft,
              colors: [
                Colors.white.withValues(alpha: 0.88),
                ZaadColors.cream.withValues(alpha: 0.84),
              ],
            ),
            borderRadius: BorderRadius.circular(32),
            border: Border.all(
              color: Colors.white.withValues(alpha: 0.96),
              width: 1.5,
            ),
            boxShadow: [
              BoxShadow(
                color: ZaadColors.espressoDeep.withValues(alpha: 0.24),
                blurRadius: 34,
                offset: const Offset(0, 12),
              ),
            ],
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
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [ZaadColors.gold, ZaadColors.brown],
                        ),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: const Icon(
                        Icons.calendar_month_rounded,
                        color: Colors.white,
                        size: 20,
                      ),
                    ),
                    const SizedBox(width: 10),
                    const Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'تحديد الموعد والوقت المناسب',
                            style: TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 15,
                              color: ZaadColors.brown,
                            ),
                          ),
                          Text(
                            'اختر اليوم والساعة والدقيقة بالضبط',
                            style: TextStyle(
                              fontSize: 11,
                              color: ZaadColors.brownSoft,
                            ),
                          ),
                        ],
                      ),
                    ),
                    InkWell(
                      borderRadius: BorderRadius.circular(999),
                      onTap: () => Navigator.pop(context),
                      child: Container(
                        width: 32,
                        height: 32,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.9),
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          Icons.close_rounded,
                          size: 18,
                          color: ZaadColors.brown,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    const Text(
                      'اختر اليوم',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 12.5,
                        color: ZaadColors.brown,
                      ),
                    ),
                    const Spacer(),
                    InkWell(
                      borderRadius: BorderRadius.circular(999),
                      onTap: _pickCalendarDate,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 5,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.85),
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(
                            color: ZaadColors.gold.withValues(alpha: 0.45),
                          ),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.date_range_rounded,
                              size: 14,
                              color: ZaadColors.brown,
                            ),
                            SizedBox(width: 4),
                            Text(
                              'التقويم الكامل',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w800,
                                color: ZaadColors.brown,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                SizedBox(
                  height: 68,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: days.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 8),
                    itemBuilder: (_, idx) {
                      final d = days[idx];
                      final selected =
                          d.year == _selectedDate.year &&
                          d.month == _selectedDate.month &&
                          d.day == _selectedDate.day;
                      final topLabel = idx == 0
                          ? 'اليوم'
                          : idx == 1
                          ? 'غداً'
                          : weekdaysShort[d.weekday - 1];
                      return InkWell(
                        borderRadius: BorderRadius.circular(18),
                        onTap: () => setState(() => _selectedDate = d),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 200),
                          curve: Curves.easeOutCubic,
                          width: 72,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 8,
                          ),
                          decoration: BoxDecoration(
                            gradient: selected
                                ? const LinearGradient(
                                    colors: [
                                      ZaadColors.brown,
                                      ZaadColors.brownDark,
                                    ],
                                  )
                                : LinearGradient(
                                    colors: [
                                      Colors.white.withValues(alpha: 0.86),
                                      Colors.white.withValues(alpha: 0.60),
                                    ],
                                  ),
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(
                              color: selected
                                  ? ZaadColors.goldLight
                                  : Colors.white,
                            ),
                            boxShadow: selected
                                ? [
                                    BoxShadow(
                                      color: ZaadColors.brown.withValues(
                                        alpha: 0.25,
                                      ),
                                      blurRadius: 12,
                                      offset: const Offset(0, 4),
                                    ),
                                  ]
                                : null,
                          ),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Text(
                                topLabel,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: selected
                                      ? Colors.white
                                      : ZaadColors.brown,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${d.day}/${d.month}',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w700,
                                  color: selected
                                      ? ZaadColors.goldLight
                                      : ZaadColors.brownSoft,
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    const Text(
                      'تحديد الساعة والدقيقة',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 12.5,
                        color: ZaadColors.brown,
                      ),
                    ),
                    const Spacer(),
                    SizedBox(
                      width: 146,
                      child: _CapsuleTrack(
                        leftLabel: 'صباحاً',
                        rightLabel: 'مساءً',
                        rightSelected: _isPm,
                        onChanged: (pm) => setState(() => _isPm = pm),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 12,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.72),
                    borderRadius: BorderRadius.circular(24),
                    border: Border.all(color: Colors.white, width: 1.3),
                  ),
                  child: Directionality(
                    textDirection: TextDirection.ltr,
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        Container(
                          height: 44,
                          decoration: BoxDecoration(
                            color: ZaadColors.goldLight.withValues(alpha: 0.55),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: ZaadColors.gold.withValues(alpha: 0.55),
                            ),
                          ),
                        ),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Expanded(
                              child: _glassTimeWheelColumn(
                                label: 'الساعة',
                                controller: _hourController,
                                itemCount: 12,
                                labelForIndex: (i) =>
                                    '${i + 1}'.padLeft(2, '0'),
                                isSelected: (i) => i + 1 == _hour12,
                                onChanged: (i) =>
                                    setState(() => _hour12 = i + 1),
                                onIncrement: () => _stepHour(1),
                                onDecrement: () => _stepHour(-1),
                              ),
                            ),
                            const Padding(
                              padding: EdgeInsets.symmetric(horizontal: 6),
                              child: Text(
                                ':',
                                style: TextStyle(
                                  fontSize: 28,
                                  fontWeight: FontWeight.w900,
                                  color: ZaadColors.brown,
                                ),
                              ),
                            ),
                            Expanded(
                              child: _glassTimeWheelColumn(
                                label: 'الدقيقة',
                                controller: _minuteController,
                                itemCount: 60,
                                labelForIndex: (i) => '$i'.padLeft(2, '0'),
                                isSelected: (i) => i == _minute,
                                onChanged: (i) => setState(() => _minute = i),
                                onIncrement: () => _stepMinute(1),
                                onDecrement: () => _stepMinute(-1),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 10,
                  ),
                  decoration: BoxDecoration(
                    color: ZaadColors.goldLight.withValues(alpha: 0.68),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.verified_rounded,
                        size: 16,
                        color: ZaadColors.brown,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'الموعد المختار: ${zaadFormatArabicDateTime(_combinedDateTime)}',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: ZaadColors.brownDark,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: ZaadColors.brown,
                    foregroundColor: Colors.white,
                    minimumSize: const Size.fromHeight(50),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(18),
                    ),
                  ),
                  onPressed: () => Navigator.pop(
                    context,
                    zaadFormatArabicDateTime(_combinedDateTime),
                  ),
                  icon: const Icon(Icons.check_rounded, size: 18),
                  label: const Text(
                    'تأكيد التاريخ والوقت',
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

  Widget _glassTimeWheelColumn({
    required String label,
    required FixedExtentScrollController controller,
    required int itemCount,
    required String Function(int index) labelForIndex,
    required bool Function(int index) isSelected,
    required ValueChanged<int> onChanged,
    required VoidCallback onIncrement,
    required VoidCallback onDecrement,
  }) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          visualDensity: VisualDensity.compact,
          onPressed: onDecrement,
          icon: const Icon(
            Icons.keyboard_arrow_up_rounded,
            color: ZaadColors.brownSoft,
          ),
        ),
        SizedBox(
          height: 112,
          child: ListWheelScrollView.useDelegate(
            controller: controller,
            itemExtent: 38,
            perspective: 0.003,
            diameterRatio: 1.5,
            physics: const FixedExtentScrollPhysics(),
            onSelectedItemChanged: onChanged,
            childDelegate: ListWheelChildBuilderDelegate(
              childCount: itemCount,
              builder: (_, idx) {
                final selected = isSelected(idx);
                return Center(
                  child: Text(
                    labelForIndex(idx),
                    style: TextStyle(
                      fontSize: selected ? 23 : 16,
                      fontWeight: selected ? FontWeight.w900 : FontWeight.w600,
                      color: selected
                          ? ZaadColors.brownDark
                          : ZaadColors.brownSoft.withValues(alpha: 0.72),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
        IconButton(
          visualDensity: VisualDensity.compact,
          onPressed: onIncrement,
          icon: const Icon(
            Icons.keyboard_arrow_down_rounded,
            color: ZaadColors.brownSoft,
          ),
        ),
        Text(
          label,
          style: const TextStyle(
            fontSize: 10.5,
            fontWeight: FontWeight.w700,
            color: ZaadColors.brownSoft,
          ),
        ),
      ],
    );
  }
}

({
  IconData icon,
  String badge,
  String rating,
  int reviews,
  double avgPerPerson,
  String prepTime,
  String specialty,
  String story,
  List<String> hygieneTags,
}) zaadEnrichStoreMeta(Map<String, dynamic> store) {
  final name = '${store['name'] ?? ''}';
  final type = '${store['restaurantType'] ?? ''}';
  final avg =
      double.tryParse('${store['averagePerPerson'] ?? ''}') ??
      (name.contains('أم عمر') ? 6.500 : 4.500);
  final prep = store['preparationTimeMinutes'] != null
      ? '${store['preparationTimeMinutes']} دقيقة'
      : '45 دقيقة';
  final icon = type.contains('حلويات')
      ? Icons.cake_rounded
      : type.contains('معجنات')
      ? Icons.bakery_dining_rounded
      : type.contains('ولائم')
      ? Icons.workspace_premium_rounded
      : Icons.soup_kitchen_rounded;
  final badge = name.contains('أم عمر') ? 'الأكثر طلباً' : 'مطبخ معتمد';
  final specialty = '${store['specialty'] ?? ''}'.isNotEmpty
      ? '${store['specialty']}'
      : [
          if (type.isNotEmpty) type,
          if (store['branchName'] != null) '${store['branchName']}',
          if (store['city'] != null) '${store['city']}',
        ].join(' • ');
  final story = '${store['story'] ?? ''}'.isNotEmpty
      ? '${store['story']}'
      : 'مطبخ بيتي أردني مرخص ومعتمد بإشراف ستات البيوت، يُحضّر طازجاً عند الطلب وبمكونات بلدية أصلية.';
  return (
    icon: icon,
    badge: badge,
    rating: '${store['rating'] ?? '4.9'}',
    reviews: int.tryParse('${store['reviewsCount'] ?? 214}') ?? 214,
    avgPerPerson: avg,
    prepTime: prep,
    specialty: specialty.isNotEmpty
        ? specialty
        : 'أكلات بيتية أردنية طازجة على الأصول',
    story: story,
    hygieneTags: const [
      'مطبخ مرخص صحياً',
      'تغليف حراري محكم',
      'تحضير يومي طازج',
    ],
  );
}

class DarkLiquidGlassHero extends StatelessWidget {
  const DarkLiquidGlassHero({
    required this.userName,
    required this.locationLabel,
    required this.searchController,
    required this.onLocationTap,
    required this.onSearchChanged,
    required this.onSearchSubmitted,
    this.onAccountTap,
    super.key,
  });

  final String userName;
  final String locationLabel;
  final TextEditingController searchController;
  final VoidCallback onLocationTap;
  final ValueChanged<String> onSearchChanged;
  final VoidCallback onSearchSubmitted;
  final VoidCallback? onAccountTap;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(40)),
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
              padding: EdgeInsets.fromLTRB(
                zaadHorizontalPadding(MediaQuery.sizeOf(context).width),
                12,
                zaadHorizontalPadding(MediaQuery.sizeOf(context).width),
                44,
              ),
              child: Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.10),
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(
                    color: Colors.white.withValues(alpha: 0.24),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'أهلاً بك في زاد، $userName',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              const SizedBox(height: 5),
                              InkWell(
                                borderRadius: BorderRadius.circular(999),
                                onTap: onLocationTap,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 5,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.12),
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
                                      const Icon(
                                        Icons.location_on_rounded,
                                        size: 14,
                                        color: Color(0xFFFCD34D),
                                      ),
                                      const SizedBox(width: 5),
                                      Flexible(
                                        child: Text(
                                          locationLabel,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 4),
                                      Icon(
                                        Icons.keyboard_arrow_down_rounded,
                                        size: 15,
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
                        ),
                        const SizedBox(width: 8),
                        InkWell(
                          borderRadius: BorderRadius.circular(999),
                          onTap: onAccountTap,
                          child: Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.12),
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: Colors.white.withValues(alpha: 0.26),
                              ),
                            ),
                            child: const Icon(
                              Icons.person_outline_rounded,
                              color: Colors.white,
                              size: 18,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Container(
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: Colors.white.withValues(alpha: 0.26),
                        ),
                      ),
                      child: TextField(
                        controller: searchController,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                        ),
                        textInputAction: TextInputAction.search,
                        onChanged: onSearchChanged,
                        onSubmitted: (_) => onSearchSubmitted(),
                        decoration: InputDecoration(
                          hintText:
                              'ابحث عن مطبخ بيتي أو أكلة (منسف، دوالي...)',
                          hintStyle: TextStyle(
                            color: Colors.white.withValues(alpha: 0.72),
                            fontSize: 11.5,
                          ),
                          prefixIcon: Icon(
                            Icons.search_rounded,
                            color: Colors.white.withValues(alpha: 0.78),
                            size: 18,
                          ),
                          border: InputBorder.none,
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 11,
                          ),
                        ),
                      ),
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
}

class DualGlassCapsules extends StatelessWidget {
  const DualGlassCapsules({
    required this.isPickup,
    required this.isPreorder,
    required this.selectedSlot,
    required this.onPickupChanged,
    required this.onPreorderChanged,
    required this.onSlotChanged,
    this.includePreorderCard = true,
    super.key,
  });

  final bool isPickup;
  final bool isPreorder;
  final String selectedSlot;
  final ValueChanged<bool> onPickupChanged;
  final ValueChanged<bool> onPreorderChanged;
  final ValueChanged<String> onSlotChanged;
  final bool includePreorderCard;

  @override
  Widget build(BuildContext context) {
    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: hPad),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final pickupTrack = _CapsuleTrack(
            leftLabel: 'توصيل',
            rightLabel: 'استلام',
            rightSelected: isPickup,
            onChanged: onPickupChanged,
          );
          final timingTrack = _CapsuleTrack(
            leftLabel: 'فوري',
            rightLabel: 'لاحقاً',
            rightSelected: isPreorder,
            onChanged: onPreorderChanged,
          );
          return Column(
            children: [
              if (constraints.maxWidth < 330) ...[
                pickupTrack,
                const SizedBox(height: 8),
                timingTrack,
              ] else
                Row(
                  children: [
                    Expanded(flex: 3, child: pickupTrack),
                    const SizedBox(width: 8),
                    Expanded(flex: 2, child: timingTrack),
                  ],
                ),
              if (includePreorderCard && isPreorder) ...[
                const SizedBox(height: 10),
                ZaadPreorderTimingCard(
                  isPickup: isPickup,
                  selectedSlot: selectedSlot,
                  onSlotChanged: onSlotChanged,
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}

class ZaadPreorderTimingCard extends StatelessWidget {
  const ZaadPreorderTimingCard({
    required this.isPickup,
    required this.selectedSlot,
    required this.onSlotChanged,
    super.key,
  });

  final bool isPickup;
  final String selectedSlot;
  final ValueChanged<String> onSlotChanged;

  @override
  Widget build(BuildContext context) {
    return GlassContainer(
      borderRadius: 18,
      padding: const EdgeInsets.all(10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(
                Icons.event_available_rounded,
                size: 15,
                color: ZaadColors.gold,
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  isPickup ? 'موعد الاستلام المسبق:' : 'موعد التوصيل المسبق:',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: ZaadColors.brown,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 8,
                  vertical: 3,
                ),
                decoration: BoxDecoration(
                  color: ZaadColors.goldLight,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: const Text(
                  'يتطلب حجز بالفيزا',
                  style: TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w800,
                    color: ZaadColors.brown,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          ZaadGlassDateTimeField(
            value: selectedSlot,
            onChanged: onSlotChanged,
            label: isPickup
                ? 'تحديد موعد الاستلام المسبق'
                : 'تحديد موعد التوصيل المسبق',
          ),
        ],
      ),
    );
  }
}

class _CapsuleTrack extends StatelessWidget {
  const _CapsuleTrack({
    required this.leftLabel,
    required this.rightLabel,
    required this.rightSelected,
    required this.onChanged,
  });

  final String leftLabel;
  final String rightLabel;
  final bool rightSelected;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onHorizontalDragEnd: (details) {
        final v = details.primaryVelocity ?? 0;
        if (v < -60) {
          onChanged(true);
        } else if (v > 60) {
          onChanged(false);
        }
      },
      child: Container(
        height: 44,
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0xF0F6EFE5), Color(0xEAEBE2D4)],
          ),
          borderRadius: BorderRadius.circular(999),
              border: Border.all(
                color: Colors.white.withValues(alpha: 0.94),
                width: 1.5,
              ),
              boxShadow: [
                BoxShadow(
                  color: ZaadColors.textDark.withValues(alpha: 0.16),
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
                  alignment: rightSelected
                      ? AlignmentDirectional.centerEnd
                      : AlignmentDirectional.centerStart,
                  child: FractionallySizedBox(
                    widthFactor: 0.5,
                    heightFactor: 1.0,
                    child: Container(
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [Color(0xFFFFFFFF), Color(0xFFF3EAE0)],
                        ),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: Colors.white.withValues(alpha: 0.98),
                          width: 1.2,
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: const Color(0xFF4E2E14).withValues(
                              alpha: 0.18,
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
                    Expanded(
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTap: () => onChanged(false),
                        child: Center(
                          child: AnimatedDefaultTextStyle(
                            duration: const Duration(milliseconds: 240),
                            curve: Curves.easeOutCubic,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              color: !rightSelected
                                  ? ZaadColors.brownDark
                                  : ZaadColors.brownSoft,
                            ),
                            child: Text(
                              leftLabel,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ),
                      ),
                    ),
                    Expanded(
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTap: () => onChanged(true),
                        child: Center(
                          child: AnimatedDefaultTextStyle(
                            duration: const Duration(milliseconds: 240),
                            curve: Curves.easeOutCubic,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              color: rightSelected
                                  ? ZaadColors.brownDark
                                  : ZaadColors.brownSoft,
                            ),
                            child: Text(
                              rightLabel,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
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
    );
  }
}

class ZaadWovenKitchenCard extends StatelessWidget {
  const ZaadWovenKitchenCard({
    required this.store,
    required this.isFavorite,
    required this.onToggleFavorite,
    required this.onTap,
    this.margin,
    super.key,
  });

  final Map<String, dynamic> store;
  final bool isFavorite;
  final VoidCallback onToggleFavorite;
  final VoidCallback onTap;
  final EdgeInsetsGeometry? margin;

  @override
  Widget build(BuildContext context) {
    final meta = zaadEnrichStoreMeta(store);
    final isOpen = store['isOpen'] == true;

    return WovenGlassTile(
      borderRadius: 28,
      padding: const EdgeInsets.all(15),
      margin: margin ?? const EdgeInsets.only(bottom: 12),
      onTap: onTap,
      child: Row(
        children: [
          Container(
            width: 56,
            height: 56,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(18),
              border: Border.all(
                color: Colors.white.withValues(alpha: 0.85),
                width: 1.2,
              ),
              boxShadow: [
                BoxShadow(
                  color: ZaadColors.brown.withValues(alpha: 0.2),
                  blurRadius: 8,
                  offset: const Offset(0, 3),
                ),
              ],
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(17),
              child: Stack(
                children: [
                  const Positioned.fill(
                    child: CustomPaint(painter: WovenMatPainter(opacity: 1.0)),
                  ),
                  Center(
                    child: Icon(meta.icon, color: Colors.white, size: 25),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(width: 13),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${store['name'] ?? 'مطبخ بيتي'}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                          color: ZaadColors.brown,
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    InkWell(
                      borderRadius: BorderRadius.circular(999),
                      onTap: onToggleFavorite,
                      child: Container(
                        width: 28,
                        height: 28,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.84),
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white),
                        ),
                        child: Icon(
                          isFavorite
                              ? Icons.favorite_rounded
                              : Icons.favorite_border_rounded,
                          size: 15,
                          color: isFavorite ? Colors.red : ZaadColors.brown,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Row(
                  children: [
                    const Icon(
                      Icons.star_rounded,
                      size: 14,
                      color: Color(0xFFF59E0B),
                    ),
                    const SizedBox(width: 3),
                    Text(
                      meta.rating,
                      style: const TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w800,
                        color: ZaadColors.brown,
                      ),
                    ),
                    const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 5),
                      child: Text(
                        '•',
                        style: TextStyle(color: Color(0xFFD6D3D1)),
                      ),
                    ),
                    Flexible(
                      child: Text(
                        'متوسط الفرد: ${formatJOD(meta.avgPerPerson)}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: ZaadColors.brown,
                        ),
                      ),
                    ),
                    if (!isOpen) ...[
                      const SizedBox(width: 6),
                      const Text(
                        '(مغلق)',
                        style: TextStyle(
                          fontSize: 10,
                          color: ZaadColors.brownSoft,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  meta.specialty,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 11,
                    color: Color(0xFF78716C),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class ZaadDishThumbnail extends StatelessWidget {
  const ZaadDishThumbnail({
    this.imageUrl,
    this.size = 64,
    this.borderRadius = 16,
    super.key,
  });

  final String? imageUrl;
  final double size;
  final double borderRadius;

  @override
  Widget build(BuildContext context) {
    final fallback = Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(borderRadius),
        border: Border.all(color: Colors.white),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(borderRadius),
        child: const Stack(
          children: [
            Positioned.fill(
              child: CustomPaint(painter: WovenMatPainter(opacity: 0.92)),
            ),
            Center(
              child: Icon(
                Icons.dinner_dining_rounded,
                color: Colors.white,
                size: 26,
              ),
            ),
          ],
        ),
      ),
    );

    final resolvedUrl = resolveZaadMediaUrl(imageUrl);
    if (resolvedUrl == null) return fallback;
    return ClipRRect(
      borderRadius: BorderRadius.circular(borderRadius),
      child: Image.network(
        resolvedUrl,
        width: size,
        height: size,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => fallback,
      ),
    );
  }
}

class CategoryDetailsScreen extends StatefulWidget {
  const CategoryDetailsScreen({
    required this.category,
    required this.stores,
    required this.favoriteIds,
    required this.onToggleFavorite,
    required this.onOpenKitchen,
    super.key,
  });

  final ZaadCategorySpec category;
  final List<Map<String, dynamic>> stores;
  final Set<int> favoriteIds;
  final ValueChanged<int> onToggleFavorite;
  final ValueChanged<Map<String, dynamic>> onOpenKitchen;

  @override
  State<CategoryDetailsScreen> createState() => _CategoryDetailsScreenState();
}

class _CategoryDetailsScreenState extends State<CategoryDetailsScreen> {
  String _selectedSubId = 'all';
  int _feastGuests = 8;

  String _feastRecommendation(int guests) => switch (guests) {
    4 => 'التوصية: سدر عائلي (4 أشخاص) أو طنجرة مقلوبة عائلية مع جاط مقبلات.',
    8 => 'التوصية: سدر عزيمة (8 أشخاص) أو جاط مسخن ضيافة (18 قطعة) + ورق عنب.',
    12 => 'التوصية: سدر عزيمة كبير + طنجرة عائلية إضافية وجاط مقبلات مشكل.',
    _ => 'التوصية: وليمة متكاملة (سدرين عزيمة + 50 حبة ورق عنب + صينية كنافة).',
  };

  @override
  Widget build(BuildContext context) {
    final matching = widget.stores.where((store) {
      if (_selectedSubId == 'all') return true;
      final text =
          '${store['name'] ?? ''} ${store['restaurantType'] ?? ''} ${store['specialty'] ?? ''}';
      return text.contains(_selectedSubId);
    }).toList();
    final visible = matching.isEmpty && _selectedSubId == 'all'
        ? widget.stores
        : (matching.isEmpty ? widget.stores : matching);

    return Scaffold(
      backgroundColor: ZaadColors.shellBg,
      body: Column(
        children: [
          ClipRRect(
            borderRadius: const BorderRadius.vertical(
              bottom: Radius.circular(36),
            ),
            child: Stack(
              children: [
                const Positioned.fill(
                  child: CustomPaint(painter: WovenMatPainter(opacity: 1.0)),
                ),
                SafeArea(
                  bottom: false,
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(
                      zaadHorizontalPadding(MediaQuery.sizeOf(context).width),
                      12,
                      zaadHorizontalPadding(MediaQuery.sizeOf(context).width),
                      20,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            InkWell(
                              borderRadius: BorderRadius.circular(14),
                              onTap: () => Navigator.pop(context),
                              child: Container(
                                width: 38,
                                height: 38,
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.16),
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.28),
                                  ),
                                ),
                                child: const Icon(
                                  Icons.arrow_forward_rounded,
                                  color: Colors.white,
                                  size: 18,
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 10,
                                      vertical: 3,
                                    ),
                                    decoration: BoxDecoration(
                                      color: ZaadColors.gold,
                                      borderRadius: BorderRadius.circular(999),
                                    ),
                                    child: const Text(
                                      'تصنيفات زاد',
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontSize: 10,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    widget.category.label,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 17,
                                      fontWeight: FontWeight.w900,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Container(
                              width: 48,
                              height: 48,
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.16),
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                  color: Colors.white.withValues(alpha: 0.28),
                                ),
                              ),
                              child: Icon(
                                widget.category.icon,
                                color: Colors.white,
                                size: 22,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Text(
                          'تصفح أنواع ${widget.category.label} والمطابخ البيتية المتخصصة',
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.92),
                            fontSize: 11.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView(
              padding: EdgeInsets.fromLTRB(
                zaadHorizontalPadding(MediaQuery.sizeOf(context).width),
                16,
                zaadHorizontalPadding(MediaQuery.sizeOf(context).width),
                28,
              ),
              children: [
                if (widget.category.id == 'feasts') ...[
                  GlassContainer(
                    borderRadius: 24,
                    padding: const EdgeInsets.all(14),
                    margin: const EdgeInsets.only(bottom: 14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Icon(
                              Icons.groups_rounded,
                              size: 16,
                              color: ZaadColors.gold,
                            ),
                            const SizedBox(width: 6),
                            const Expanded(
                              child: Text(
                                'حاسبة ضيوف العزيمة',
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 13,
                                  color: ZaadColors.brown,
                                ),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: ZaadColors.goldLight,
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                'مناسب لـ $_feastGuests ضيوف',
                                style: const TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                  color: ZaadColors.brown,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            for (final count in [4, 8, 12, 20])
                              Expanded(
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 3,
                                  ),
                                  child: InkWell(
                                    borderRadius: BorderRadius.circular(12),
                                    onTap: () =>
                                        setState(() => _feastGuests = count),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 7,
                                      ),
                                      decoration: BoxDecoration(
                                        color: _feastGuests == count
                                            ? ZaadColors.brown
                                            : Colors.white.withValues(
                                                alpha: 0.85,
                                              ),
                                        borderRadius: BorderRadius.circular(12),
                                        border: Border.all(color: Colors.white),
                                      ),
                                      child: Text(
                                        count == 20 ? '20+ ضيف' : '$count ضيوف',
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w800,
                                          color: _feastGuests == count
                                              ? Colors.white
                                              : ZaadColors.brown,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text(
                          _feastRecommendation(_feastGuests),
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: Color(0xFF57534E),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                GlassContainer(
                  borderRadius: 24,
                  padding: const EdgeInsets.all(14),
                  margin: const EdgeInsets.only(bottom: 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Text(
                            'التصنيفات الداخلية',
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 12.5,
                              color: ZaadColors.brown,
                            ),
                          ),
                          const Spacer(),
                          Text(
                            '${visible.length} مطبخ',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: ZaadColors.brownSoft,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          for (final sub in widget.category.subcategories)
                            ChoiceChip(
                              selected: _selectedSubId == sub.$1,
                              selectedColor: ZaadColors.brown,
                              backgroundColor: Colors.white.withValues(
                                alpha: 0.88,
                              ),
                              label: Text(
                                sub.$2,
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w800,
                                  color: _selectedSubId == sub.$1
                                      ? Colors.white
                                      : ZaadColors.brown,
                                ),
                              ),
                              onSelected: (_) =>
                                  setState(() => _selectedSubId = sub.$1),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                const Text(
                  'المطابخ المتوفرة في هذا التصنيف',
                  style: TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 14,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(height: 10),
                ZaadResponsiveGrid(
                  mobileCols: 1,
                  tabletCols: 2,
                  desktopCols: 3,
                  children: [
                    for (final store in visible)
                      ZaadWovenKitchenCard(
                        store: store,
                        margin: EdgeInsets.zero,
                        isFavorite: widget.favoriteIds.contains(
                          int.tryParse('${store['id'] ?? 0}') ?? 0,
                        ),
                        onToggleFavorite: () => widget.onToggleFavorite(
                          int.tryParse('${store['id'] ?? 0}') ?? 0,
                        ),
                        onTap: () => widget.onOpenKitchen(store),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class FloatingCheckoutBar extends StatelessWidget {
  const FloatingCheckoutBar({
    required this.itemCount,
    required this.totalPrice,
    required this.onTap,
    super.key,
  });

  final int itemCount;
  final double totalPrice;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: BoxDecoration(
            color: ZaadColors.brown,
            borderRadius: BorderRadius.circular(18),
            boxShadow: [
              BoxShadow(
                color: ZaadColors.brown.withValues(alpha: 0.35),
                blurRadius: 18,
                offset: const Offset(0, 8),
              ),
            ],
          ),
          child: Row(
            children: [
              Container(
                width: 26,
                height: 26,
                decoration: BoxDecoration(
                  color: ZaadColors.gold,
                  borderRadius: BorderRadius.circular(9),
                ),
                alignment: Alignment.center,
                child: Text(
                  '$itemCount',
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w900,
                    fontSize: 12,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              const Text(
                'تنفيذ الطلب',
                style: TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w800,
                  fontSize: 13,
                ),
              ),
              const Spacer(),
              Text(
                formatJOD(totalPrice),
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w800,
                  fontSize: 13,
                ),
              ),
              const SizedBox(width: 6),
              const Icon(
                Icons.arrow_back_rounded,
                color: Colors.white,
                size: 16,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class BottomGlassDock extends StatelessWidget {
  const BottomGlassDock({
    required this.selectedIndex,
    required this.cartCount,
    required this.onSelect,
    super.key,
  });

  final int selectedIndex;
  final int cartCount;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    final items = [
      (0, Icons.home_rounded, 'الرئيسية', 0),
      (1, Icons.storefront_rounded, 'المطابخ', 0),
      (2, Icons.shopping_bag_outlined, 'السلة', cartCount),
      (3, Icons.access_time_rounded, 'طلباتي', 0),
    ];

    return Container(
      height: 58,
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            const Color(0xFFFFFDFA).withValues(alpha: 0.90),
            const Color(0xFFF4EDE3).withValues(alpha: 0.86),
          ],
        ),
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color: Colors.white.withValues(alpha: 0.96),
          width: 1.5,
        ),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF4E2E14).withValues(alpha: 0.22),
            blurRadius: 30,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: Row(
        children: [
          for (final item in items)
            Expanded(
              child: InkWell(
                borderRadius: BorderRadius.circular(18),
                onTap: () => onSelect(item.$1),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 4,
                    vertical: 7,
                  ),
                  decoration: BoxDecoration(
                    gradient: selectedIndex == item.$1
                        ? LinearGradient(
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                            colors: [
                              Colors.white.withValues(alpha: 0.96),
                              const Color(0xFFF3EBE0).withValues(alpha: 0.85),
                            ],
                          )
                        : null,
                    borderRadius: BorderRadius.circular(18),
                    border: selectedIndex == item.$1
                        ? Border.all(color: Colors.white)
                        : null,
                    boxShadow: selectedIndex == item.$1
                        ? [
                            BoxShadow(
                              color: ZaadColors.brownDark.withValues(
                                alpha: 0.18,
                              ),
                              blurRadius: 12,
                              offset: const Offset(0, 4),
                            ),
                          ]
                        : null,
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        item.$2,
                        size: 16,
                        color: selectedIndex == item.$1
                            ? ZaadColors.brownDark
                            : ZaadColors.brownSoft,
                      ),
                      const SizedBox(width: 4),
                      Flexible(
                        child: Text(
                          item.$3,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            color: selectedIndex == item.$1
                                ? ZaadColors.brownDark
                                : ZaadColors.brownSoft,
                          ),
                        ),
                      ),
                      if (item.$4 > 0) ...[
                        const SizedBox(width: 3),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 5,
                            vertical: 1,
                          ),
                          decoration: BoxDecoration(
                            color: ZaadColors.gold,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            '${item.$4}',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 9,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class AmmanMapLocationSelection {
  const AmmanMapLocationSelection({
    required this.area,
    required this.street,
    required this.tag,
    required this.latitude,
    required this.longitude,
    this.savedAddressId,
  });

  final String area;
  final String street;
  final String tag;
  final double latitude;
  final double longitude;
  final int? savedAddressId;

  String get displayLabel => '$area ($tag)';
}

class AmmanInteractiveMapSheet extends StatefulWidget {
  const AmmanInteractiveMapSheet({
    required this.initialLocation,
    required this.savedAddresses,
    super.key,
  });

  final AmmanMapLocationSelection initialLocation;
  final List<Map<String, dynamic>> savedAddresses;

  @override
  State<AmmanInteractiveMapSheet> createState() =>
      _AmmanInteractiveMapSheetState();
}

class _AmmanInteractiveMapSheetState extends State<AmmanInteractiveMapSheet> {
  static const _presets = [
    ('خلدا', 'عمّان - خلدا', 'شارع وصفي التل، مجمع 42', 0.42, 0.46, 31.9963, 35.8458),
    ('عبدون', 'عمّان - عبدون', 'قرب السفارة الأمريكية', 0.25, 0.72, 31.9462, 35.8756),
    ('الجبيهة', 'عمّان - الجبيهة', 'شارع الملكة رانيا', 0.28, 0.25, 32.0203, 35.8691),
    ('دابوق', 'عمّان - دابوق', 'قرب سيتي مول', 0.68, 0.42, 31.9845, 35.8165),
  ];

  late String _area = widget.initialLocation.area;
  late String _street = widget.initialLocation.street;
  late String _tag = widget.initialLocation.tag;
  late double _lat = widget.initialLocation.latitude;
  late double _lng = widget.initialLocation.longitude;
  int? _savedAddressId;
  double _pinX = 0.42;
  double _pinY = 0.46;

  @override
  void initState() {
    super.initState();
    _savedAddressId = widget.initialLocation.savedAddressId;
  }

  @override
  Widget build(BuildContext context) {
    return GlassContainer(
      borderRadius: 32,
      padding: const EdgeInsets.all(18),
      tintColor: ZaadColors.cream.withValues(alpha: 0.97),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'حدد موقع التوصيل في عمّان',
                        style: TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 15,
                          color: ZaadColors.brown,
                        ),
                      ),
                      Text(
                        'اضغط على الخريطة لتحريك الدبوس أو اختر حياً قريباً',
                        style: TextStyle(
                          fontSize: 10.5,
                          color: ZaadColors.brownSoft,
                        ),
                      ),
                    ],
                  ),
                ),
                InkWell(
                  borderRadius: BorderRadius.circular(999),
                  onTap: () => Navigator.pop(context),
                  child: Container(
                    width: 32,
                    height: 32,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.88),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(
                      Icons.close_rounded,
                      size: 18,
                      color: ZaadColors.brown,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            LayoutBuilder(
              builder: (context, constraints) {
                final w = constraints.maxWidth;
                final h = (MediaQuery.sizeOf(context).height * 0.26).clamp(
                  160.0,
                  280.0,
                );
                return GestureDetector(
                  onTapDown: (details) {
                    final nx = (details.localPosition.dx / w).clamp(0.12, 0.88);
                    final ny = (details.localPosition.dy / h).clamp(0.18, 0.82);
                    setState(() {
                      _pinX = nx;
                      _pinY = ny;
                      _area = 'عمّان - موقع محدد على الخريطة';
                      _street = 'شارع فرعي - بالقرب من الدوار';
                      _lat = 31.95 + (0.5 - ny) * 0.08;
                      _lng = 35.85 + (0.5 - nx) * 0.08;
                      _savedAddressId = null;
                    });
                  },
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(24),
                    child: SizedBox(
                      height: h,
                      width: w,
                      child: Stack(
                        children: [
                          const Positioned.fill(
                            child: CustomPaint(
                              painter: AmmanRouteMapPainter(showRoute: false),
                            ),
                          ),
                          _mapLabel('خلدا', top: 12, right: 12),
                          _mapLabel('عبدون', bottom: 12, left: 16),
                          _mapLabel('الجبيهة', top: 14, left: 22),
                          Positioned(
                            left: (_pinX * w) - 18,
                            top: (_pinY * h) - 38,
                            child: Column(
                              children: [
                                Container(
                                  width: 36,
                                  height: 36,
                                  decoration: BoxDecoration(
                                    color: ZaadColors.brown,
                                    shape: BoxShape.circle,
                                    border: Border.all(
                                      color: Colors.white,
                                      width: 2,
                                    ),
                                    boxShadow: [
                                      BoxShadow(
                                        color: ZaadColors.brownDark.withValues(
                                          alpha: 0.35,
                                        ),
                                        blurRadius: 8,
                                      ),
                                    ],
                                  ),
                                  child: const Icon(
                                    Icons.location_on_rounded,
                                    color: Colors.white,
                                    size: 18,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Positioned(
                            bottom: 10,
                            right: 10,
                            child: InkWell(
                              onTap: () {
                                setState(() {
                                  _pinX = 0.42;
                                  _pinY = 0.46;
                                  _area = 'عمّان - خلدا';
                                  _street = 'شارع وصفي التل، مجمع 42';
                                  _lat = 31.9963;
                                  _lng = 35.8458;
                                  _savedAddressId = null;
                                });
                              },
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 6,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.95),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: const Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      Icons.my_location_rounded,
                                      size: 14,
                                      color: ZaadColors.gold,
                                    ),
                                    SizedBox(width: 4),
                                    Text(
                                      'موقعي الحالي',
                                      style: TextStyle(
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w800,
                                        color: ZaadColors.brown,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
            const SizedBox(height: 10),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (final p in _presets)
                    Padding(
                      padding: const EdgeInsetsDirectional.only(end: 6),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: () => setState(() {
                          _area = p.$2;
                          _street = p.$3;
                          _pinX = p.$4;
                          _pinY = p.$5;
                          _lat = p.$6;
                          _lng = p.$7;
                          _savedAddressId = null;
                        }),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: _area == p.$2
                                ? ZaadColors.goldLight
                                : Colors.white.withValues(alpha: 0.88),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: Colors.white),
                          ),
                          child: Text(
                            p.$1,
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: ZaadColors.brown,
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            if (widget.savedAddresses.isNotEmpty) ...[
              const SizedBox(height: 10),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (final addr in widget.savedAddresses)
                      Padding(
                        padding: const EdgeInsetsDirectional.only(end: 6),
                        child: ActionChip(
                          avatar: const Icon(
                            Icons.bookmark_rounded,
                            size: 14,
                            color: ZaadColors.brown,
                          ),
                          label: Text(
                            '${addr['label'] ?? addr['addressLine']}',
                            style: const TextStyle(fontSize: 11),
                          ),
                          onPressed: () {
                            setState(() {
                              _savedAddressId = int.tryParse('${addr['id']}');
                              _area = '${addr['city'] ?? 'عمّان'}';
                              _street = '${addr['addressLine'] ?? ''}';
                              _tag = '${addr['label'] ?? 'محفوظ'}';
                              _lat =
                                  double.tryParse('${addr['latitude']}') ??
                                  31.9963;
                              _lng =
                                  double.tryParse('${addr['longitude']}') ??
                                  35.8458;
                            });
                          },
                        ),
                      ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.85),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: Colors.white),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _area,
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: ZaadColors.brown,
                    ),
                  ),
                  Text(
                    _street,
                    style: const TextStyle(
                      fontSize: 10.5,
                      color: ZaadColors.brownSoft,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      for (final tag in [
                        ('المنزل', Icons.home_rounded),
                        ('العمل', Icons.work_outline_rounded),
                        ('عزيمة', Icons.groups_rounded),
                      ])
                        Expanded(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 3),
                            child: InkWell(
                              borderRadius: BorderRadius.circular(12),
                              onTap: () => setState(() => _tag = tag.$1),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 7,
                                ),
                                decoration: BoxDecoration(
                                  color: _tag == tag.$1
                                      ? ZaadColors.brown
                                      : Colors.white,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Icon(
                                      tag.$2,
                                      size: 13,
                                      color: _tag == tag.$1
                                          ? Colors.white
                                          : ZaadColors.brown,
                                    ),
                                    const SizedBox(width: 4),
                                    Text(
                                      tag.$1,
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w800,
                                        color: _tag == tag.$1
                                            ? Colors.white
                                            : ZaadColors.brown,
                                      ),
                                    ),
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
            const SizedBox(height: 12),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: ZaadColors.brown,
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(48),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(18),
                ),
              ),
              onPressed: () => Navigator.pop(
                context,
                AmmanMapLocationSelection(
                  area: _area,
                  street: _street,
                  tag: _tag,
                  latitude: _lat,
                  longitude: _lng,
                  savedAddressId: _savedAddressId,
                ),
              ),
              child: const Text(
                'اعتماد عنوان التوصيل',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _mapLabel(
    String text, {
    double? top,
    double? bottom,
    double? left,
    double? right,
  }) {
    return Positioned(
      top: top,
      bottom: bottom,
      left: left,
      right: right,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.8),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(
          text,
          style: const TextStyle(
            fontSize: 10,
            fontWeight: FontWeight.w800,
            color: ZaadColors.brown,
          ),
        ),
      ),
    );
  }
}

class VisaPaymentSheet extends StatefulWidget {
  const VisaPaymentSheet({
    required this.chargeAmount,
    this.cardHolder = 'SARA AL-AJLOUNI',
    super.key,
  });

  final double chargeAmount;
  final String cardHolder;

  @override
  State<VisaPaymentSheet> createState() => _VisaPaymentSheetState();
}

class _VisaPaymentSheetState extends State<VisaPaymentSheet> {
  final _cvvController = TextEditingController(text: '842');
  String? _cvvError;

  @override
  void dispose() {
    _cvvController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GlassContainer(
      borderRadius: 32,
      padding: const EdgeInsets.all(20),
      tintColor: ZaadColors.cream.withValues(alpha: 0.98),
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
                decoration: BoxDecoration(
                  color: ZaadColors.brown,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: const Icon(
                  Icons.credit_card_rounded,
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
                      'الدفع الآمن عبر فيزا (Visa)',
                      style: TextStyle(
                        fontWeight: FontWeight.w900,
                        fontSize: 14,
                        color: ZaadColors.brown,
                      ),
                    ),
                    Text(
                      'مشفّر ومعتمد من البنوك الأردنية',
                      style: TextStyle(
                        fontSize: 10.5,
                        color: ZaadColors.brownSoft,
                      ),
                    ),
                  ],
                ),
              ),
              InkWell(
                borderRadius: BorderRadius.circular(999),
                onTap: () => Navigator.pop(context, false),
                child: Container(
                  width: 32,
                  height: 32,
                  decoration: const BoxDecoration(
                    color: Colors.white,
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(Icons.close_rounded, size: 18),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                begin: Alignment.centerRight,
                end: Alignment.centerLeft,
                colors: [ZaadColors.espresso, ZaadColors.brownDark],
              ),
              borderRadius: BorderRadius.circular(20),
              boxShadow: [
                BoxShadow(
                  color: ZaadColors.espresso.withValues(alpha: 0.35),
                  blurRadius: 14,
                  offset: const Offset(0, 6),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Text(
                      'البطاقة المحفوظة',
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.8),
                        fontSize: 10.5,
                      ),
                    ),
                    const Spacer(),
                    const Text(
                      'VISA',
                      style: TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w900,
                        fontStyle: FontStyle.italic,
                        letterSpacing: 1.5,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                const Directionality(
                  textDirection: TextDirection.ltr,
                  child: Text(
                    '•••• •••• •••• 4829',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 15,
                      letterSpacing: 2.2,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Text(
                      widget.cardHolder.toUpperCase(),
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.86),
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const Spacer(),
                    Text(
                      'EXP 09/28',
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.86),
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'رمز الأمان (CVV)',
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                        color: ZaadColors.brown,
                      ),
                    ),
                    const SizedBox(height: 4),
                    TextField(
                      controller: _cvvController,
                      maxLength: 3,
                      obscureText: true,
                      textAlign: TextAlign.center,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        counterText: '',
                        filled: true,
                        fillColor: Colors.white,
                        contentPadding: const EdgeInsets.symmetric(
                          vertical: 10,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide.none,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 12,
                  ),
                  decoration: BoxDecoration(
                    color: ZaadColors.goldLight.withValues(alpha: 0.78),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Column(
                    children: [
                      const Text(
                        'المبلغ المطلوب الآن',
                        style: TextStyle(
                          fontSize: 10,
                          color: ZaadColors.brownSoft,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        formatJOD(widget.chargeAmount),
                        style: const TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 13.5,
                          color: ZaadColors.brown,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          if (_cvvError != null) ...[
            const SizedBox(height: 6),
            Text(
              _cvvError!,
              style: const TextStyle(
                color: Colors.red,
                fontSize: 11,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
          const SizedBox(height: 14),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: ZaadColors.brown,
              foregroundColor: Colors.white,
              minimumSize: const Size.fromHeight(50),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(18),
              ),
            ),
            onPressed: () {
              if (_cvvController.text.trim().length < 3) {
                setState(
                  () => _cvvError = 'يرجى إدخال رمز CVV المكون من 3 أرقام',
                );
                return;
              }
              Navigator.pop(context, true);
            },
            icon: const Icon(Icons.lock_rounded, size: 16),
            label: const Text(
              'إتمام الدفع وتأكيد الطلب',
              style: TextStyle(fontWeight: FontWeight.w800),
            ),
          ),
          ],
        ),
      ),
    );
  }
}
