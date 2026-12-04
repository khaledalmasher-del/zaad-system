import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:zaad_auth/zaad_auth.dart';

import 'constants/api_config.dart';
import 'features/driver_design_widgets.dart';

void main() {
  runApp(const ZaadCaptainApp());
}

class ZaadCaptainApp extends StatefulWidget {
  const ZaadCaptainApp({super.key, this.authApi});

  final AuthApi? authApi;

  @override
  State<ZaadCaptainApp> createState() => _ZaadCaptainAppState();
}

class _ZaadCaptainAppState extends State<ZaadCaptainApp> {
  late final AuthApi _api = widget.authApi ?? AuthApi(baseUrl: ApiConfig.baseUrl);

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'تطبيق زاد للكابتن (ZAAD Captain)',
      debugShowCheckedModeBanner: false,
      theme: buildZaadAppTheme(),
      builder: (context, child) => Directionality(
        textDirection: TextDirection.rtl,
        child: child ?? const SizedBox.shrink(),
      ),
      home: AuthGate(
        api: _api,
        role: 'captain',
        title: 'تطبيق زاد للكابتن (ZAAD Captain)',
        childBuilder: (context, user, onLogout) =>
            CaptainWorkspace(api: _api, user: user, onLogout: onLogout),
      ),
    );
  }
}

class CaptainWorkspace extends StatefulWidget {
  const CaptainWorkspace({
    required this.api,
    required this.user,
    required this.onLogout,
    super.key,
  });

  final AuthApi api;
  final Map<String, dynamic> user;
  final Future<void> Function() onLogout;

  @override
  State<CaptainWorkspace> createState() => _CaptainWorkspaceState();
}

class _CaptainWorkspaceState extends State<CaptainWorkspace> {
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();

  int _tabIndex = 0; // 0: Map & Trips, 1: Deliveries History, 2: Wallet & COD
  bool _loading = true;
  bool _busy = false;
  bool _syncing = false;
  bool _vehiclePromptShown = false;

  Map<String, dynamic>? _profile;
  Map<String, dynamic>? _activeVehicle;
  Map<String, dynamic> _earnings = <String, dynamic>{};
  List<Map<String, dynamic>> _orders = <Map<String, dynamic>>[];
  List<Map<String, dynamic>> _deliveries = <Map<String, dynamic>>[];
  final Set<String> _ignoredOrderIds = <String>{};

  Timer? _refreshTimer;
  Timer? _countdownTimer;
  Timer? _gpsTimer;
  Timer? _toastTimer;
  double? _lastPingLat;
  double? _lastPingLng;
  bool _pingingLocation = false;
  String? _toastMessage;
  String? _offeredOrderId;
  final ValueNotifier<int> _offerSecondsNotifier = ValueNotifier<int>(45);
  String _lastSyncSignature = '';

  @override
  void initState() {
    super.initState();
    _loadAll();
    _refreshTimer = Timer.periodic(
      const Duration(seconds: 12),
      (_) => _loadAll(silent: true),
    );
  }

  @override
  void dispose() {
    _refreshTimer?.cancel();
    _countdownTimer?.cancel();
    _gpsTimer?.cancel();
    _toastTimer?.cancel();
    _offerSecondsNotifier.dispose();
    super.dispose();
  }

  void _showToast(String message) {
    if (!mounted) return;
    _toastTimer?.cancel();
    setState(() => _toastMessage = message);
    _toastTimer = Timer(const Duration(seconds: 3), () {
      if (mounted) {
        setState(() => _toastMessage = null);
      }
    });
  }

  double _toDouble(dynamic value) {
    if (value is num) return value.toDouble();
    return double.tryParse(value?.toString() ?? '') ?? 0.0;
  }

  int _toInt(dynamic value) {
    if (value is num) return value.toInt();
    return int.tryParse(value?.toString() ?? '') ?? 0;
  }

  bool get _isOnline {
    final status = _profile?['availabilityStatus']?.toString().toLowerCase();
    if (status == 'available' || status == 'online' || status == 'busy') {
      return true;
    }
    if (status == 'offline' || status == 'suspended') {
      return false;
    }
    if (_profile?['isAvailable'] is bool) {
      return _profile!['isAvailable'] as bool;
    }
    if (_profile?['isOnline'] is bool) {
      return _profile!['isOnline'] as bool;
    }
    return true;
  }

  List<Map<String, dynamic>> get _vehicles {
    final raw = _profile?['vehicles'];
    if (raw is! List) return const <Map<String, dynamic>>[];
    return raw.whereType<Map<String, dynamic>>().toList();
  }

  List<Map<String, dynamic>> get _activeOrders {
    const activeStatuses = <String>{
      'assigned_to_captain',
      'picked_up',
      'on_the_way',
    };
    return _orders
        .where((o) => activeStatuses.contains(o['status']?.toString()))
        .toList();
  }

  List<Map<String, dynamic>> get _availableOrders {
    return _orders
        .where(
          (o) =>
              o['status'] == 'ready_for_pickup' &&
              !_ignoredOrderIds.contains(o['id']?.toString()),
        )
        .toList();
  }

  bool _isScooterVehicle(Map<String, dynamic>? vehicle) {
    final raw =
        '${vehicle?['vehicleType'] ?? vehicle?['type'] ?? ''} ${vehicle?['model'] ?? ''}'
            .toLowerCase();
    return raw.contains('motorcycle') ||
        raw.contains('scooter') ||
        raw.contains('bike') ||
        raw.contains('دراجة') ||
        raw.contains('سكوتر');
  }

  String _vehicleDisplayLabel(Map<String, dynamic>? vehicle) {
    if (vehicle == null) return 'مركبة غير محددة';
    final explicit = vehicle['label']?.toString().trim();
    if (explicit != null && explicit.isNotEmpty) return explicit;
    final model = vehicle['model']?.toString().trim() ?? '';
    final plate = vehicle['plateNumber']?.toString().trim() ?? '';
    final typeRaw = (vehicle['vehicleType'] ?? vehicle['type'] ?? '')
        .toString()
        .toLowerCase();
    final typeAr = _isScooterVehicle(vehicle)
        ? 'دراجة توصيل'
        : typeRaw.contains('van') || typeRaw.contains('pickup')
        ? 'فان / بيك أب'
        : 'سيارة';
    final namePart = model.isNotEmpty ? model : typeAr;
    return plate.isNotEmpty ? '$namePart ($plate)' : namePart;
  }

  Future<void> _loadAll({bool silent = false}) async {
    if (silent && _syncing) return;
    _syncing = true;
    if (!silent && mounted) {
      setState(() => _loading = true);
    }
    try {
      final results = await Future.wait<dynamic>([
        widget.api.getJson('/captains/me'),
        widget.api.getJson('/orders'),
        widget.api.getJson('/captains/me/deliveries'),
        widget.api.getJson('/captains/me/earnings'),
      ]);
      if (!mounted) return;

      final profileData =
          (results[0] as Map<String, dynamic>?) ?? <String, dynamic>{};
      final rawOrders = (results[1] as List<dynamic>?) ?? <dynamic>[];
      final rawDeliveries = (results[2] as List<dynamic>?) ?? <dynamic>[];
      final earningsData =
          (results[3] as Map<String, dynamic>?) ?? <String, dynamic>{};

      final parsedOrders = rawOrders.whereType<Map<String, dynamic>>().toList();
      final parsedDeliveries =
          rawDeliveries.whereType<Map<String, dynamic>>().toList();

      final sig =
          '${profileData['availabilityStatus']}|${earningsData['netEarnings']}|${earningsData['codCollectedTotal']}|${parsedOrders.map((o) => '${o['id']}:${o['status']}').join(',')}|${parsedDeliveries.length}';
      if (!silent || _loading || sig != _lastSyncSignature) {
        _lastSyncSignature = sig;
        setState(() {
          _profile = profileData;
          _orders = parsedOrders;
          _deliveries = parsedDeliveries;
          _earnings = earningsData;
          _loading = false;
          _syncSelectedVehicle();
        });
      }

      _syncOfferCountdown();
      _syncGpsTimer();
      _maybePromptVehiclePicker();
    } on AuthException catch (e) {
      if (!mounted) return;
      if (_loading) setState(() => _loading = false);
      if (!silent) _showToast(e.message);
    } catch (_) {
      if (!mounted) return;
      if (_loading) setState(() => _loading = false);
      if (!silent) {
        _showToast('تعذر تحميل بيانات الكابتن من الخادم');
      }
    } finally {
      _syncing = false;
    }
  }

  void _syncSelectedVehicle() {
    final vehicles = _vehicles;
    if (vehicles.isEmpty) {
      _activeVehicle = null;
      return;
    }
    if (_activeVehicle != null) {
      final activeId = _activeVehicle!['id']?.toString();
      final existing = vehicles.where((v) => v['id']?.toString() == activeId);
      if (existing.isNotEmpty) {
        _activeVehicle = existing.first;
        return;
      }
    }
    final primary = vehicles.where((v) => v['isPrimary'] == true);
    _activeVehicle = primary.isNotEmpty ? primary.first : vehicles.first;
  }

  void _maybePromptVehiclePicker() {
    if (_vehiclePromptShown || _vehicles.length <= 1) return;
    _vehiclePromptShown = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        _showVehiclePicker(isInitialPrompt: true);
      }
    });
  }

  void _syncOfferCountdown() {
    if (_activeOrders.isNotEmpty || _availableOrders.isEmpty || !_isOnline) {
      _countdownTimer?.cancel();
      _countdownTimer = null;
      _offeredOrderId = null;
      return;
    }

    final firstOfferId = _availableOrders.first['id']?.toString();
    if (firstOfferId == null || firstOfferId == _offeredOrderId) return;

    _countdownTimer?.cancel();
    _offeredOrderId = firstOfferId;
    _offerSecondsNotifier.value = 45;
    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_activeOrders.isNotEmpty || _availableOrders.isEmpty || !_isOnline) {
        timer.cancel();
        return;
      }
      if (_offerSecondsNotifier.value <= 1) {
        timer.cancel();
        setState(() {
          if (_offeredOrderId != null) {
            _ignoredOrderIds.add(_offeredOrderId!);
          }
          _offeredOrderId = null;
          _offerSecondsNotifier.value = 45;
        });
        _syncOfferCountdown();
      } else {
        _offerSecondsNotifier.value = _offerSecondsNotifier.value - 1;
      }
    });
  }

  Future<void> _toggleAvailability(bool online) async {
    if (_busy) return;
    if (!online && _activeOrders.isNotEmpty) {
      _showToast(
        'لا يمكنك التحويل إلى غير متصل أثناء وجود رحلة نشطة',
      );
      return;
    }

    setState(() => _busy = true);
    try {
      await widget.api.patchJson(
        '/captains/me/availability',
        body: {'availabilityStatus': online ? 'available' : 'offline'},
      );
      await _loadAll(silent: true);
      if (mounted) {
        _showToast(
          online
              ? 'أنت متاح الآن لاستقبال طلبات التوصيل'
              : 'تم إيقاف استقبال الطلبات مؤقتاً',
        );
      }
    } on AuthException catch (e) {
      if (mounted) _showToast(e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _updateOrderStatus(
    dynamic orderId,
    String status, {
    String? note,
    String? successMessage,
  }) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await widget.api.patchJson(
        '/orders/$orderId/status',
        body: <String, Object?>{
          'status': status,
          if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
        },
      );
      if (status == 'assigned_to_captain' || status == 'on_the_way') {
        await _pingOrderLocation(orderId, silent: true);
      }
      await _loadAll(silent: true);
      if (mounted && successMessage != null) {
        _showToast(successMessage);
      }
    } on AuthException catch (e) {
      if (mounted) _showToast(e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _advancePickupToOnTheWay(Map<String, dynamic> order) async {
    if (_busy) return;
    final id = order['id'];
    final currentStatus = order['status']?.toString() ?? '';
    setState(() => _busy = true);
    try {
      if (currentStatus == 'assigned_to_captain') {
        await widget.api.patchJson(
          '/orders/$id/status',
          body: <String, Object?>{'status': 'picked_up'},
        );
      }
      await widget.api.patchJson(
        '/orders/$id/status',
        body: <String, Object?>{'status': 'on_the_way'},
      );
      await _pingOrderLocation(id, silent: true);
      await _loadAll(silent: true);
      if (mounted) {
        _showToast(
          'تم استلام الطلب من المطبخ وأنت الآن في الطريق للعميل',
        );
      }
    } on AuthException catch (e) {
      if (mounted) _showToast(e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _completeCustomerDelivery(Map<String, dynamic> order) async {
    if (_busy) return;
    final id = order['id'];
    final currentStatus = order['status']?.toString() ?? '';
    final fee = _toDouble(order['deliveryFee']);
    setState(() => _busy = true);
    try {
      if (currentStatus == 'assigned_to_captain') {
        await widget.api.patchJson(
          '/orders/$id/status',
          body: <String, Object?>{'status': 'picked_up'},
        );
        await widget.api.patchJson(
          '/orders/$id/status',
          body: <String, Object?>{'status': 'on_the_way'},
        );
      } else if (currentStatus == 'picked_up') {
        await widget.api.patchJson(
          '/orders/$id/status',
          body: <String, Object?>{'status': 'on_the_way'},
        );
      }
      await widget.api.patchJson(
        '/orders/$id/status',
        body: <String, Object?>{'status': 'delivered'},
      );
      await _loadAll(silent: true);
      if (mounted) {
        _showToast(
          'تم تسليم الطلب #$id للعميل بنجاح (+${formatJOD(fee)})',
        );
      }
    } on AuthException catch (e) {
      if (mounted) _showToast(e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pingOrderLocation(
    dynamic orderId, {
    bool silent = false,
    bool force = true,
  }) async {
    if (_pingingLocation) return;
    final active = _activeOrders.isNotEmpty ? _activeOrders.first : null;
    final areaHint = active?['status'] == 'assigned_to_captain'
        ? '${active?['restaurantAddress'] ?? active?['branchName'] ?? 'عمّان'}'
        : '${active?['deliveryAddress'] ?? 'عمّان'}';
    final coords = zaadLookupAmmanCoords(areaHint);

    // تصفية البث حسب المسافة (لا ترسل نبضة إلا عند التحرك >= 20 متر أو الإلزام اليدوي)
    if (!force && _lastPingLat != null && _lastPingLng != null) {
      final movedMeters = zaadHaversineMeters(
        _lastPingLat!,
        _lastPingLng!,
        coords.lat,
        coords.lng,
      );
      if (movedMeters < 20.0) return;
    }

    _pingingLocation = true;
    try {
      await widget.api.patchJson(
        '/orders/$orderId/location',
        body: <String, Object?>{
          'latitude': coords.lat,
          'longitude': coords.lng,
          'accuracyMeters': 15,
        },
      );
      _lastPingLat = coords.lat;
      _lastPingLng = coords.lng;
      if (mounted && !silent) {
        _showToast('تم تحديث موقعك المباشر بنجاح (عمّان)');
      }
    } on AuthException catch (e) {
      if (mounted && !silent) _showToast(e.message);
    } catch (_) {
      if (mounted && !silent) {
        _showToast('تعذر إرسال تحديث الموقع حالياً');
      }
    } finally {
      _pingingLocation = false;
    }
  }

  void _syncGpsTimer() {
    if (!_isOnline || _activeOrders.isEmpty) {
      _gpsTimer?.cancel();
      _gpsTimer = null;
      _lastPingLat = null;
      _lastPingLng = null;
      return;
    }
    if (_gpsTimer != null) return;
    _gpsTimer = Timer.periodic(const Duration(seconds: 10), (_) {
      if (!mounted || !_isOnline || _activeOrders.isEmpty) {
        _gpsTimer?.cancel();
        _gpsTimer = null;
        return;
      }
      _pingOrderLocation(
        _activeOrders.first['id'],
        silent: true,
        force: false,
      );
    });
  }

  void _showVehiclePicker({bool isInitialPrompt = false}) {
    if (_activeOrders.isNotEmpty) {
      _showToast('يرجى إنهاء الرحلة النشطة قبل تبديل المركبة');
      return;
    }

    final vehicles = _vehicles;
    if (vehicles.isEmpty) {
      _showToast('لا توجد مركبات مسجلة في حسابك حالياً');
      return;
    }

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final w = MediaQuery.sizeOf(ctx).width;
        final hPad = zaadHorizontalPadding(w);
        return SafeArea(
          child: Padding(
            padding: EdgeInsets.fromLTRB(hPad, 12, hPad, 16),
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: w > 640 ? 520 : w),
              child: GlassContainer(
                borderRadius: 28,
                padding: const EdgeInsets.all(20),
                tintColor: ZaadColors.cream.withValues(alpha: 0.96),
                border: Border.all(
                  color: ZaadColors.gold.withValues(alpha: 0.55),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: ZaadColors.goldLight.withValues(alpha: 0.6),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(
                            Icons.commute_rounded,
                            color: ZaadColors.brownDark,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                isInitialPrompt
                                    ? 'اختيار المركبة للعمل اليوم'
                                    : 'تبديل مركبة التوصيل',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w900,
                                  fontSize: 16,
                                  color: ZaadColors.brownDark,
                                ),
                              ),
                              const Text(
                                'يتم فلترة طلبات السفر والولائم حسب مركبتك الحالية',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: ZaadColors.brownSoft,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          onPressed: () => Navigator.of(ctx).pop(),
                          icon: const Icon(Icons.close_rounded),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    for (final v in vehicles)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(18),
                          onTap: () {
                            setState(() => _activeVehicle = v);
                            Navigator.of(ctx).pop();
                            _showToast(
                              'تم اعتماد المركبة: ${_vehicleDisplayLabel(v)}',
                            );
                          },
                          child: Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(18),
                              color:
                                  _activeVehicle?['id']?.toString() ==
                                      v['id']?.toString()
                                  ? ZaadColors.goldLight.withValues(alpha: 0.65)
                                  : Colors.white.withValues(alpha: 0.85),
                              border: Border.all(
                                color:
                                    _activeVehicle?['id']?.toString() ==
                                        v['id']?.toString()
                                    ? ZaadColors.brown
                                    : ZaadColors.gold.withValues(alpha: 0.3),
                                width:
                                    _activeVehicle?['id']?.toString() ==
                                        v['id']?.toString()
                                    ? 1.5
                                    : 1,
                              ),
                            ),
                            child: Row(
                              children: [
                                Icon(
                                  _isScooterVehicle(v)
                                      ? Icons.two_wheeler_rounded
                                      : Icons.directions_car_rounded,
                                  color: ZaadColors.brownDark,
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        _vehicleDisplayLabel(v),
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w800,
                                          color: ZaadColors.brownDark,
                                        ),
                                      ),
                                      if ((v['color'] ?? '')
                                          .toString()
                                          .isNotEmpty)
                                        Text(
                                          'اللون: ${v['color']}',
                                          style: const TextStyle(
                                            fontSize: 11,
                                            color: ZaadColors.brownSoft,
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                                if (_activeVehicle?['id']?.toString() ==
                                    v['id']?.toString())
                                  const Icon(
                                    Icons.check_circle_rounded,
                                    color: ZaadColors.olive,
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
          ),
        );
      },
    );
  }

  void _showSupportSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => const CaptainSupportSheet(),
    );
  }

  void _showQuickChatSheet(Map<String, dynamic> order) {
    final customerName = order['customerName']?.toString() ?? 'العميل';
    final presets = <String>[
      'مرحباً $customerName، أنا كابتن زاد في طريقي إليك الآن 🚗',
      'اقتربت من موقعك وسأصل خلال 5 دقائق تقريباً.',
      'وصلت عند العنوان المحدد في الطلب، يرجى التفضل بالاستلام.',
      'أحاول الاتصال بك عند المدخل، يرجى الرد مشكوراً.',
    ];
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(ctx).width);
        return SafeArea(
          child: Padding(
            padding: EdgeInsets.fromLTRB(hPad, 10, hPad, 16),
            child: GlassContainer(
              borderRadius: 26,
              padding: const EdgeInsets.all(18),
              tintColor: ZaadColors.cream.withValues(alpha: 0.96),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.chat_bubble_rounded,
                        color: ZaadColors.brown,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'رسالة سريعة إلى $customerName',
                          style: const TextStyle(
                            fontWeight: FontWeight.w900,
                            color: ZaadColors.brownDark,
                          ),
                        ),
                      ),
                      IconButton(
                        onPressed: () => Navigator.of(ctx).pop(),
                        icon: const Icon(Icons.close_rounded),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  for (final msg in presets)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          alignment: Alignment.centerRight,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 12,
                          ),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                        onPressed: () async {
                          await Clipboard.setData(ClipboardData(text: msg));
                          if (ctx.mounted) Navigator.of(ctx).pop();
                          if (mounted) {
                            _showToast(
                              'تم نسخ الرسالة لإرسالها مباشرة للعميل',
                            );
                          }
                        },
                        child: Text(
                          msg,
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: ZaadColors.brownDark,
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
    );
  }

  void _showCodHandoverSheet(double codTotal) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final w = MediaQuery.sizeOf(ctx).width;
        final hPad = zaadHorizontalPadding(w);
        return SafeArea(
          child: Padding(
            padding: EdgeInsets.fromLTRB(hPad, 10, hPad, 16),
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: w > 640 ? 520 : w),
              child: GlassContainer(
                borderRadius: 28,
                padding: const EdgeInsets.all(20),
                tintColor: ZaadColors.cream.withValues(alpha: 0.96),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: ZaadColors.brown.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(
                            Icons.payments_rounded,
                            color: ZaadColors.brownDark,
                          ),
                        ),
                        const SizedBox(width: 12),
                        const Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'توريد عهدة الكاش (COD)',
                                style: TextStyle(
                                  fontWeight: FontWeight.w900,
                                  fontSize: 16,
                                  color: ZaadColors.brownDark,
                                ),
                              ),
                              Text(
                                'نقاط إيداع زاد المعتمدة • عمّان',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: ZaadColors.brownSoft,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          onPressed: () => Navigator.of(ctx).pop(),
                          icon: const Icon(Icons.close_rounded),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(20),
                        color: ZaadColors.goldLight.withValues(alpha: 0.45),
                        border: Border.all(
                          color: ZaadColors.gold.withValues(alpha: 0.55),
                        ),
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'المبلغ المطلوب توريده للإدارة',
                            style: TextStyle(
                              fontSize: 12,
                              color: ZaadColors.brownSoft,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            formatJOD(codTotal),
                            style: const TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w900,
                              color: ZaadColors.brownDark,
                            ),
                          ),
                          const SizedBox(height: 8),
                          const Text(
                            '• مركز زاد الرئيسي — الدوار السابع\n• تطبيق كليك (CliQ): ZAADCASH\n• يتم اعتماد السند فور التحقق المحاسبي في لوحة الإدارة',
                            style: TextStyle(
                              fontSize: 11,
                              height: 1.5,
                              color: ZaadColors.brownDark,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: ZaadColors.brown,
                        foregroundColor: Colors.white,
                        minimumSize: const Size.fromHeight(48),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(18),
                        ),
                      ),
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        _showToast(
                          'تم تسجيل إشعار توريد بقيمة ${formatJOD(codTotal)}، يرجى التسليم في الدوار السابع أو عبر كليك ZAADCASH',
                        );
                      },
                      icon: const Icon(Icons.verified_rounded),
                      label: const Text('تأكيد إشعار التوريد'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  _CollectBreakdown _collectBreakdown(Map<String, dynamic> order) {
    final total = _toDouble(order['totalPrice']);
    final payment = (order['paymentMethod'] ?? 'cash').toString().toLowerCase();
    final notes = (order['orderNotes'] ?? order['notes'] ?? '').toString();

    if (payment == 'visa' || payment == 'card' || notes.contains('دفع كامل بالفيزا')) {
      return const _CollectBreakdown(
        amount: 0.0,
        badge: 'Visa 100%',
        subtitle: 'مدفوع بالكامل عبر Visa • لا يُحصّل كاش (0.000 د.أ)',
        isFullVisa: true,
      );
    }

    final remainingPatterns = <RegExp>[
      RegExp(r'المتبقي عند الاستلام:\s*([0-9]+(?:\.[0-9]+)?)'),
      RegExp(r'متبقي\s*([0-9]+(?:\.[0-9]+)?)'),
    ];
    for (final re in remainingPatterns) {
      final m = re.firstMatch(notes);
      if (m != null) {
        final rem = double.tryParse(m.group(1)!) ?? total;
        return _CollectBreakdown(
          amount: rem,
          badge: 'حجز 20% Visa',
          subtitle:
              'تم حجز 20% أونلاين • المطلوب تحصيله نقداً: ${formatJOD(rem)}',
          isFullVisa: false,
        );
      }
    }

    return _CollectBreakdown(
      amount: total,
      badge: 'نقداً 100%',
      subtitle: 'الدفع نقداً عند الاستلام • تحصيل: ${formatJOD(total)}',
      isFullVisa: false,
    );
  }

  String _requestedVehicleLabel(Map<String, dynamic> order) {
    final raw = (order['requestedVehicleType'] ??
            order['vehicleRequirement'] ??
            order['orderNotes'] ??
            '')
        .toString();
    if (raw.contains('سيارة حصراً') || raw.toLowerCase().contains('car')) {
      return 'سيارة حصراً';
    }
    return 'أي مركبة';
  }

  String _estimateDistanceLabel(Map<String, dynamic> order) {
    final fromArea =
        '${order['restaurantAddress'] ?? order['branchName'] ?? 'تلاع العلي'}';
    final toArea = '${order['deliveryAddress'] ?? 'خلدا'}';
    final km = zaadEstimateAmmanDistanceKm(fromArea, toArea);
    return '${km.toStringAsFixed(1)} كم';
  }

  String _cleanOrderNotes(String raw) {
    if (raw.isEmpty) return '';
    return raw
        .replaceAll(RegExp(r'\[ZAAD_META:[^\]]*\]'), '')
        .trim();
  }

  String _statusLabel(String status) {
    switch (status) {
      case 'ready_for_pickup':
        return 'جاهز للاستلام';
      case 'assigned_to_captain':
        return 'تم الإسناد للكابتن';
      case 'picked_up':
        return 'تم الاستلام من المطبخ';
      case 'on_the_way':
        return 'في الطريق للعميل';
      case 'delivered':
        return 'تم التسليم';
      case 'cancelled':
        return 'ملغي';
      default:
        return status;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      key: _scaffoldKey,
      backgroundColor: ZaadColors.cream,
      drawer: _buildDrawer(),
      body: Stack(
        children: [
          _loading
              ? const Center(child: CircularProgressIndicator())
              : AnimatedSwitcher(
                  duration: const Duration(milliseconds: 280),
                  switchInCurve: Curves.easeOutCubic,
                  switchOutCurve: Curves.easeInCubic,
                  child: KeyedSubtree(
                    key: ValueKey('captain_tab_$_tabIndex'),
                    child: _tabIndex == 0
                        ? _buildMapAndTripsTab()
                        : _tabIndex == 1
                        ? _buildDeliveriesTab()
                        : _buildWalletTab(),
                  ),
                ),
          if (_toastMessage != null)
            Positioned(
              top: _tabIndex == 0 ? 156 : 86,
              left: 20,
              right: 20,
              child: SafeArea(
                bottom: false,
                child: IgnorePointer(
                  child: Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xF02D1E12),
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(
                          color: ZaadColors.gold.withValues(alpha: 0.45),
                        ),
                      ),
                      child: Text(
                        _toastMessage!,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w700,
                          fontSize: 12,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildDrawer() {
    final fullName =
        _profile?['fullName']?.toString() ??
        widget.user['fullName']?.toString() ??
        'كابتن زاد';
    final codTotal = _toDouble(_earnings['codCollectedTotal']);
    final netEarnings = _toDouble(_earnings['netEarnings']);

    return Drawer(
      backgroundColor: ZaadColors.cream,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(22),
                  gradient: const LinearGradient(
                    colors: [Color(0xFF3E2716), ZaadColors.brownDark],
                    begin: Alignment.topRight,
                    end: Alignment.bottomLeft,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: ZaadColors.gold.withValues(alpha: 0.25),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(
                            Icons.delivery_dining_rounded,
                            color: ZaadColors.goldLight,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                fullName,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w900,
                                  fontSize: 15,
                                ),
                              ),
                              Row(
                                children: [
                                  Container(
                                    width: 8,
                                    height: 8,
                                    decoration: BoxDecoration(
                                      color: _isOnline
                                          ? const Color(0xFF4ADE80)
                                          : Colors.white54,
                                      shape: BoxShape.circle,
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  Flexible(
                                    child: Text(
                                      _isOnline
                                          ? 'متاح لاستقبال الطلبات'
                                          : 'غير متصل الآن',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        color: ZaadColors.goldLight,
                                        fontSize: 12,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            _isScooterVehicle(_activeVehicle)
                                ? Icons.two_wheeler_rounded
                                : Icons.directions_car_rounded,
                            size: 15,
                            color: ZaadColors.goldLight,
                          ),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              _vehicleDisplayLabel(_activeVehicle),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'الأرباح: ${formatJOD(netEarnings)}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: Colors.white70,
                              fontSize: 11,
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Flexible(
                          child: Text(
                            'العهدة: ${formatJOD(codTotal)}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: ZaadColors.goldLight,
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Expanded(
                child: ListView(
                  padding: EdgeInsets.zero,
                  children: [
                    _drawerItem(
                      icon: Icons.map_rounded,
                      title: 'الرحلات والخريطة',
                      selected: _tabIndex == 0,
                      onTap: () {
                        Navigator.of(context).pop();
                        setState(() => _tabIndex = 0);
                      },
                    ),
                    _drawerItem(
                      icon: Icons.history_rounded,
                      title: 'سجل التوصيلات',
                      selected: _tabIndex == 1,
                      onTap: () {
                        Navigator.of(context).pop();
                        setState(() => _tabIndex = 1);
                      },
                    ),
                    _drawerItem(
                      icon: Icons.account_balance_wallet_rounded,
                      title: 'المحفظة والعهدة',
                      selected: _tabIndex == 2,
                      onTap: () {
                        Navigator.of(context).pop();
                        setState(() => _tabIndex = 2);
                      },
                    ),
                    const Divider(height: 22),
                    _drawerItem(
                      icon: Icons.commute_rounded,
                      title: 'تبديل المركبة',
                      selected: false,
                      onTap: () {
                        Navigator.of(context).pop();
                        _showVehiclePicker();
                      },
                    ),
                    _drawerItem(
                      icon: Icons.support_agent_rounded,
                      title: 'الدعم والطوارئ',
                      selected: false,
                      onTap: () {
                        Navigator.of(context).pop();
                        _showSupportSheet();
                      },
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              FilledButton.tonalIcon(
                style: FilledButton.styleFrom(
                  backgroundColor: Colors.red.withValues(alpha: 0.12),
                  foregroundColor: Colors.red.shade800,
                  minimumSize: const Size.fromHeight(46),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(18),
                  ),
                ),
                onPressed: widget.onLogout,
                icon: const Icon(Icons.logout_rounded),
                label: const Text('تسجيل الخروج'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _drawerItem({
    required IconData icon,
    required String title,
    required bool selected,
    required VoidCallback onTap,
  }) {
    return ListTile(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      selected: selected,
      selectedTileColor: ZaadColors.goldLight.withValues(alpha: 0.72),
      leading: Icon(
        icon,
        color: selected ? ZaadColors.brownDark : ZaadColors.brown,
      ),
      title: Text(
        title,
        style: TextStyle(
          fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
          color: ZaadColors.brownDark,
        ),
      ),
      onTap: onTap,
    );
  }

  Widget _buildMapAndTripsTab() {
    final screenW = MediaQuery.sizeOf(context).width;
    final hPad = zaadHorizontalPadding(screenW);
    final activeOrder = _activeOrders.isNotEmpty ? _activeOrders.first : null;
    final available = _availableOrders;
    final incomingOffer =
        (activeOrder == null && _isOnline && available.isNotEmpty)
        ? available.first
        : null;
    final focusOrder = activeOrder ?? incomingOffer;

    final deliveredCount = _toInt(_earnings['deliveredCount']) > 0
        ? _toInt(_earnings['deliveredCount'])
        : _deliveries.where((d) => d['status'] == 'delivered').length;
    final netEarnings = _toDouble(_earnings['netEarnings']);
    final codTotal = _toDouble(_earnings['codCollectedTotal']);

    return Stack(
      children: [
        Positioned.fill(
          child: RepaintBoundary(
            child: CaptainAmmanMapBackground(
              showRoute: focusOrder != null,
              kitchenLabel:
                  focusOrder?['restaurantName']?.toString() ?? 'المطبخ',
              customerLabel:
                  focusOrder?['deliveryAddress']?.toString() ??
                  focusOrder?['customerName']?.toString() ??
                  'العميل',
            ),
          ),
        ),
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: EdgeInsets.fromLTRB(hPad, 10, hPad, 0),
              child: CaptainFloatingDarkHeader(
                fullName:
                    _profile?['fullName']?.toString() ??
                    widget.user['fullName']?.toString() ??
                    'كابتن زاد',
                vehicleLabel: _vehicleDisplayLabel(_activeVehicle),
                isScooter: _isScooterVehicle(_activeVehicle),
                isOnline: _isOnline,
                busy: _busy,
                deliveredCount: deliveredCount,
                netEarnings: netEarnings,
                codTotal: codTotal,
                onOpenDrawer: () => _scaffoldKey.currentState?.openDrawer(),
                onSwitchVehicle: () => _showVehiclePicker(),
                onToggleOnline: _toggleAvailability,
                onOpenSupport: _showSupportSheet,
                onRefresh: () => _loadAll(),
              ),
            ),
          ),
        ),
        if (incomingOffer != null)
          Positioned.fill(
            child: SafeArea(
              child: Align(
                alignment: Alignment.center,
                child: SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(hPad, 165, hPad, 24),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      maxWidth: screenW > 900 ? 600 : double.infinity,
                    ),
                    child: AnimatedSwitcher(
                      duration: const Duration(milliseconds: 260),
                      child: _buildIncomingOrderCard(incomingOffer),
                    ),
                  ),
                ),
              ),
            ),
          ),
        if (activeOrder != null)
          Positioned(
            left: hPad,
            right: hPad,
            bottom: 14,
            child: SafeArea(
              top: false,
              child: Center(
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    maxWidth: screenW > 900 ? 780 : double.infinity,
                  ),
                  child: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 280),
                    switchInCurve: Curves.easeOutCubic,
                    switchOutCurve: Curves.easeInCubic,
                    child: KeyedSubtree(
                      key: ValueKey(
                        'active_trip_${activeOrder['id']}_${activeOrder['status']}',
                      ),
                      child: _buildActiveTripSheet(activeOrder),
                    ),
                  ),
                ),
              ),
            ),
          )
        else if (incomingOffer == null)
          Positioned(
            left: hPad,
            right: hPad,
            bottom: 16,
            child: SafeArea(
              top: false,
              child: Center(
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    maxWidth: screenW > 900 ? 780 : double.infinity,
                  ),
                  child: GlassContainer(
                    blur: true,
                    borderRadius: 24,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 14,
                    ),
                    tintColor: ZaadColors.white.withValues(alpha: 0.92),
                    border: Border.all(
                      color: ZaadColors.gold.withValues(alpha: 0.45),
                    ),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: _isOnline
                                ? ZaadColors.olive.withValues(alpha: 0.14)
                                : ZaadColors.goldLight,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Icon(
                            _isOnline
                                ? Icons.my_location_rounded
                                : Icons.pause_circle_outline_rounded,
                            color: _isOnline
                                ? ZaadColors.olive
                                : ZaadColors.brown,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                _isOnline
                                    ? 'أنت متاح الآن • بانتظار إشعارات الطلبات من مطابخ عمّان'
                                    : 'فعّل مفتاح "متاح" في الأعلى لاستقبال طلبات التوصيل',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                  color: ZaadColors.brownDark,
                                  fontSize: 13,
                                ),
                              ),
                              if (available.isNotEmpty && !_isOnline)
                                Text(
                                  'يوجد ${available.length} طلب جاهز للاستلام عند تفعيل الاتصال',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    color: ZaadColors.brownSoft,
                                  ),
                                ),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'تحديث',
                          onPressed: () => _loadAll(),
                          icon: const Icon(
                            Icons.refresh_rounded,
                            color: ZaadColors.brown,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildIncomingOrderCard(Map<String, dynamic> order) {
    final fee = _toDouble(order['deliveryFee']);
    final total = _toDouble(order['totalPrice']);
    final vehicleReq = _requestedVehicleLabel(order);
    final breakdown = _collectBreakdown(order);
    final kitchenName =
        order['restaurantName']?.toString() ?? 'مطبخ شريك زاد';
    final address = order['deliveryAddress']?.toString() ?? 'عمّان';

    return GlassContainer(
      key: ValueKey('offer_${order['id']}'),
      blur: true,
      borderRadius: 28,
      padding: const EdgeInsets.all(18),
      tintColor: ZaadColors.white.withValues(alpha: 0.95),
      border: Border.all(
        color: ZaadColors.gold.withValues(alpha: 0.65),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: ZaadColors.goldLight.withValues(alpha: 0.8),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        'طلب جاهز للتوصيل #${order['id']}',
                        style: const TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 12,
                          color: ZaadColors.brownDark,
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: vehicleReq.contains('سيارة')
                            ? Colors.blue.withValues(alpha: 0.12)
                            : ZaadColors.sand,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        vehicleReq,
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 11,
                          color: vehicleReq.contains('سيارة')
                              ? Colors.blue.shade800
                              : ZaadColors.brownDark,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 5,
                ),
                decoration: BoxDecoration(
                  color: Colors.orange.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.timer_rounded,
                      size: 14,
                      color: Colors.deepOrange,
                    ),
                    const SizedBox(width: 4),
                    ValueListenableBuilder<int>(
                      valueListenable: _offerSecondsNotifier,
                      builder: (_, seconds, _) => Text(
                        '$seconds ث',
                        style: const TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 12,
                          color: Colors.deepOrange,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(18),
              gradient: LinearGradient(
                colors: [
                  ZaadColors.olive.withValues(alpha: 0.14),
                  ZaadColors.goldLight.withValues(alpha: 0.35),
                ],
              ),
              border: Border.all(
                color: ZaadColors.olive.withValues(alpha: 0.30),
              ),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'صافي ربح التوصيل',
                        style: TextStyle(
                          fontSize: 11,
                          color: ZaadColors.brownSoft,
                        ),
                      ),
                      Text(
                        '+${formatJOD(fee)}',
                        style: const TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.w900,
                          color: ZaadColors.olive,
                        ),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      'المسافة: ${_estimateDistanceLabel(order)}',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        color: ZaadColors.brownDark,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'إجمالي الطلب: ${formatJOD(total)}',
                      style: const TextStyle(
                        fontSize: 11,
                        color: ZaadColors.brownSoft,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: ZaadColors.cream.withValues(alpha: 0.9),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: ZaadColors.gold.withValues(alpha: 0.3)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(
                      Icons.storefront_rounded,
                      size: 16,
                      color: ZaadColors.brown,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'من: $kitchenName',
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 13,
                          color: ZaadColors.brownDark,
                        ),
                      ),
                    ),
                  ],
                ),
                const Padding(
                  padding: EdgeInsets.only(right: 7),
                  child: SizedBox(
                    height: 12,
                    child: VerticalDivider(
                      color: ZaadColors.gold,
                      thickness: 1.5,
                    ),
                  ),
                ),
                Row(
                  children: [
                    const Icon(
                      Icons.person_pin_circle_rounded,
                      size: 16,
                      color: ZaadColors.olive,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'إلى: $address',
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 12,
                          color: ZaadColors.brownDark,
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(14),
              color: breakdown.isFullVisa
                  ? ZaadColors.olive.withValues(alpha: 0.12)
                  : ZaadColors.goldLight.withValues(alpha: 0.45),
            ),
            child: Row(
              children: [
                Icon(
                  breakdown.isFullVisa
                      ? Icons.credit_score_rounded
                      : Icons.payments_rounded,
                  size: 16,
                  color: breakdown.isFullVisa
                      ? ZaadColors.olive
                      : ZaadColors.brownDark,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    breakdown.subtitle,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      color: breakdown.isFullVisa
                          ? ZaadColors.olive
                          : ZaadColors.brownDark,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(46),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                  onPressed: _busy
                      ? null
                      : () {
                          _countdownTimer?.cancel();
                          setState(() {
                            _ignoredOrderIds.add(order['id'].toString());
                            _offeredOrderId = null;
                          });
                          _syncOfferCountdown();
                        },
                  child: const Text('تخطي'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                flex: 2,
                child: FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: ZaadColors.brown,
                    foregroundColor: Colors.white,
                    minimumSize: const Size.fromHeight(46),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                  onPressed: _busy
                      ? null
                      : () => _updateOrderStatus(
                          order['id'],
                          'assigned_to_captain',
                          successMessage:
                              'تم قبول الرحلة #${order['id']} • توجه إلى المطبخ للاستلام',
                        ),
                  icon: const Icon(Icons.check_circle_outline_rounded),
                  label: Text(
                    'قبول الرحلة (+${formatJOD(fee)})',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildActiveTripSheet(Map<String, dynamic> order) {
    final status = order['status']?.toString() ?? 'assigned_to_captain';
    final isPickupPhase = status == 'assigned_to_captain';
    final stepIndex = isPickupPhase
        ? 0
        : status == 'picked_up'
        ? 1
        : 2;
    final breakdown = _collectBreakdown(order);
    final kitchenName =
        order['restaurantName']?.toString() ?? 'مطبخ شريك زاد';
    final kitchenAddress =
        order['restaurantAddress']?.toString() ??
        order['branchName']?.toString() ??
        'عمّان';
    final kitchenPhone = order['restaurantPhone']?.toString() ?? '+962790000001';
    final customerName = order['customerName']?.toString() ?? 'عميل زاد';
    final customerPhone = order['customerPhone']?.toString() ?? '+962790000002';
    final deliveryAddress = order['deliveryAddress']?.toString() ?? 'عمّان';
    final cleanedNotes = _cleanOrderNotes(
      (order['orderNotes'] ?? order['itemsSummary'] ?? '').toString(),
    );

    final rawItems = order['items'];
    final itemsSummary = rawItems is List && rawItems.isNotEmpty
        ? rawItems
              .whereType<Map<String, dynamic>>()
              .map(
                (it) =>
                    '${it['quantity'] ?? 1}× ${it['productName'] ?? it['name'] ?? 'صنف'}',
              )
              .join(' • ')
        : (order['itemsSummary']?.toString() ?? 'وجبة منزلية طازجة');

    return ConstrainedBox(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(context).height * 0.58,
      ),
      child: GlassContainer(
        blur: true,
        borderRadius: 28,
        padding: const EdgeInsets.all(16),
        tintColor: ZaadColors.white.withValues(alpha: 0.96),
        border: Border.all(
          color: ZaadColors.gold.withValues(alpha: 0.6),
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
          Row(
            children: [
              Expanded(
                child: Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: isPickupPhase
                            ? ZaadColors.goldLight.withValues(alpha: 0.75)
                            : ZaadColors.olive.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        isPickupPhase
                            ? 'المرحلة ١: الاستلام من المطبخ'
                            : 'المرحلة ٢: التسليم للعميل',
                        style: TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 12,
                          color: isPickupPhase
                              ? ZaadColors.brownDark
                              : ZaadColors.olive,
                        ),
                      ),
                    ),
                    Text(
                      'طلب #${order['id']}',
                      style: const TextStyle(
                        fontWeight: FontWeight.w900,
                        color: ZaadColors.brownDark,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'تحديث موقعي GPS',
                onPressed: _busy ? null : () => _pingOrderLocation(order['id']),
                icon: const Icon(
                  Icons.my_location_rounded,
                  color: ZaadColors.brown,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: List.generate(4, (i) {
              final active = i <= stepIndex;
              return Expanded(
                child: Container(
                  height: 5,
                  margin: EdgeInsets.only(left: i == 3 ? 0 : 6),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(4),
                    color: active
                        ? (isPickupPhase ? ZaadColors.brown : ZaadColors.olive)
                        : ZaadColors.sand,
                  ),
                ),
              );
            }),
          ),
          const SizedBox(height: 12),
          if (isPickupPhase) ...[
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: ZaadColors.cream,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(
                  color: ZaadColors.gold.withValues(alpha: 0.35),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.storefront_rounded,
                        color: ZaadColors.brown,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              kitchenName,
                              style: const TextStyle(
                                fontWeight: FontWeight.w900,
                                color: ZaadColors.brownDark,
                                fontSize: 14,
                              ),
                            ),
                            Text(
                              kitchenAddress,
                              style: const TextStyle(
                                fontSize: 11,
                                color: ZaadColors.brownSoft,
                              ),
                            ),
                          ],
                        ),
                      ),
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 6,
                          ),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                        ),
                        onPressed: () async {
                          await Clipboard.setData(
                            ClipboardData(text: kitchenPhone),
                          );
                          if (mounted) {
                            _showToast(
                              'تم نسخ رقم المطبخ: $kitchenPhone',
                            );
                          }
                        },
                        icon: const Icon(Icons.call_rounded, size: 15),
                        label: const Text('اتصال'),
                      ),
                    ],
                  ),
                  const Divider(height: 16),
                  Text(
                    'محتويات الطلب: $itemsSummary',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: ZaadColors.brownDark,
                    ),
                  ),
                  if (cleanedNotes.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      'ملاحظات: $cleanedNotes',
                      style: const TextStyle(
                        fontSize: 11,
                        color: ZaadColors.brownSoft,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 10),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: ZaadColors.brown,
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(48),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
              onPressed: _busy ? null : () => _advancePickupToOnTheWay(order),
              icon: const Icon(Icons.inventory_2_rounded),
              label: const Text('تم الاستلام من المطبخ'),
            ),
          ] else ...[
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: ZaadColors.cream,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(
                  color: ZaadColors.olive.withValues(alpha: 0.35),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.person_pin_circle_rounded,
                        color: ZaadColors.olive,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              customerName,
                              style: const TextStyle(
                                fontWeight: FontWeight.w900,
                                color: ZaadColors.brownDark,
                                fontSize: 14,
                              ),
                            ),
                            Text(
                              deliveryAddress,
                              style: const TextStyle(
                                fontSize: 11,
                                color: ZaadColors.brownSoft,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          onPressed: () async {
                            await Clipboard.setData(
                              ClipboardData(text: customerPhone),
                            );
                            if (mounted) {
                              _showToast(
                                'تم نسخ رقم العميل: $customerPhone',
                              );
                            }
                          },
                          icon: const Icon(Icons.phone_in_talk_rounded, size: 16),
                          label: const Text('اتصال بالعميل'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          onPressed: () => _showQuickChatSheet(order),
                          icon: const Icon(
                            Icons.chat_bubble_outline_rounded,
                            size: 16,
                          ),
                          label: const Text('محادثة سريعة'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(16),
                color: breakdown.isFullVisa
                    ? ZaadColors.olive.withValues(alpha: 0.14)
                    : ZaadColors.goldLight.withValues(alpha: 0.6),
                border: Border.all(
                  color: breakdown.isFullVisa
                      ? ZaadColors.olive.withValues(alpha: 0.45)
                      : ZaadColors.gold,
                ),
              ),
              child: Row(
                children: [
                  Icon(
                    breakdown.isFullVisa
                        ? Icons.verified_rounded
                        : Icons.payments_rounded,
                    color: breakdown.isFullVisa
                        ? ZaadColors.olive
                        : ZaadColors.brownDark,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      breakdown.subtitle,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w900,
                        color: breakdown.isFullVisa
                            ? ZaadColors.olive
                            : ZaadColors.brownDark,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: ZaadColors.olive,
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(48),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
              onPressed: _busy ? null : () => _completeCustomerDelivery(order),
              icon: const Icon(Icons.task_alt_rounded),
              label: const Text('تم تسليم الطلب للعميل بنجاح'),
            ),
          ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildDeliveriesTab() {
    final screenW = MediaQuery.sizeOf(context).width;
    final hPad = zaadHorizontalPadding(screenW);

    return SafeArea(
      child: RefreshIndicator(
        onRefresh: () => _loadAll(),
        child: ListView(
          padding: EdgeInsets.fromLTRB(hPad, 12, hPad, 32),
          children: [
            GlassContainer(
              borderRadius: 24,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              tintColor: ZaadColors.white.withValues(alpha: 0.90),
              child: Row(
                children: [
                  IconButton(
                    tooltip: 'القائمة',
                    onPressed: () => _scaffoldKey.currentState?.openDrawer(),
                    icon: const Icon(Icons.menu_rounded),
                  ),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'سجل التوصيلات المكتملة',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w900,
                            color: ZaadColors.brownDark,
                          ),
                        ),
                        Text(
                          'كافة الرحلات والتوصيلات المسندة والمنجزة',
                          style: TextStyle(
                            fontSize: 12,
                            color: ZaadColors.brownSoft,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: ZaadColors.goldLight.withValues(alpha: 0.65),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Text(
                      '${_deliveries.length} رحلة',
                      style: const TextStyle(
                        fontWeight: FontWeight.w900,
                        color: ZaadColors.brownDark,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            if (_deliveries.isEmpty)
              GlassContainer(
                borderRadius: 24,
                padding: const EdgeInsets.all(28),
                child: const Column(
                  children: [
                    Icon(
                      Icons.local_shipping_outlined,
                      size: 46,
                      color: ZaadColors.brownSoft,
                    ),
                    SizedBox(height: 10),
                    Text(
                      'لا توجد توصيلات مسجلة بعد',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: ZaadColors.brownDark,
                      ),
                    ),
                  ],
                ),
              )
            else
              ZaadResponsiveGrid(
                mobileCols: 1,
                tabletCols: 2,
                desktopCols: 3,
                children: [
                  for (final d in _deliveries)
                    GlassContainer(
                      borderRadius: 22,
                      padding: const EdgeInsets.all(16),
                      tintColor: ZaadColors.white.withValues(alpha: 0.90),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  'طلب #${d['id']} • ${d['restaurantName'] ?? ''}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w900,
                                    color: ZaadColors.brownDark,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: d['status'] == 'delivered'
                                      ? ZaadColors.olive.withValues(alpha: 0.14)
                                      : ZaadColors.goldLight,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(
                                  _statusLabel(d['status']?.toString() ?? ''),
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                    color: d['status'] == 'delivered'
                                        ? ZaadColors.olive
                                        : ZaadColors.brownDark,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'العميل: ${d['customerName'] ?? '-'}',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: ZaadColors.brownDark,
                            ),
                          ),
                          Text(
                            'الوجهة: ${d['deliveryAddress'] ?? '-'}',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 11,
                              color: ZaadColors.brownSoft,
                            ),
                          ),
                          const SizedBox(height: 10),
                          const Divider(height: 12),
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  'أجرة التوصيل: ${formatJOD(_toDouble(d['deliveryFee']))}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w900,
                                    fontSize: 12,
                                    color: ZaadColors.olive,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Text(
                                d['paymentMethod'] == 'visa'
                                    ? 'دفع Visa'
                                    : 'نقدي (COD)',
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  color: ZaadColors.brownSoft,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                ],
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildWalletTab() {
    final screenW = MediaQuery.sizeOf(context).width;
    final hPad = zaadHorizontalPadding(screenW);

    final walletMap =
        (_earnings['wallet'] as Map<String, dynamic>?) ?? <String, dynamic>{};
    final walletBalance = _toDouble(walletMap['balance']);
    final netEarnings = _toDouble(_earnings['netEarnings']);
    final grossFees = _toDouble(_earnings['grossDeliveryFees']);
    final commissions = _toDouble(_earnings['platformCommissions']);
    final codTotal = _toDouble(_earnings['codCollectedTotal']);
    final deliveredCount = _toInt(_earnings['deliveredCount']);

    const codLimit = 100.0;
    final codProgress = (codTotal / codLimit).clamp(0.0, 1.0);
    final codNearLimit = codTotal >= 80.0;

    return SafeArea(
      child: RefreshIndicator(
        onRefresh: () => _loadAll(),
        child: ListView(
          padding: EdgeInsets.fromLTRB(hPad, 12, hPad, 32),
          children: [
            GlassContainer(
              borderRadius: 24,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              tintColor: ZaadColors.white.withValues(alpha: 0.90),
              child: Row(
                children: [
                  IconButton(
                    tooltip: 'القائمة',
                    onPressed: () => _scaffoldKey.currentState?.openDrawer(),
                    icon: const Icon(Icons.menu_rounded),
                  ),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'المحفظة وعهدة الكاش',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w900,
                            color: ZaadColors.brownDark,
                          ),
                        ),
                        Text(
                          'أرباحك المعتمدة بالدينار الأردني وحساب العهدة',
                          style: TextStyle(
                            fontSize: 12,
                            color: ZaadColors.brownSoft,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'تحديث',
                    onPressed: () => _loadAll(),
                    icon: const Icon(
                      Icons.refresh_rounded,
                      color: ZaadColors.brown,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            ClipRRect(
              borderRadius: BorderRadius.circular(28),
              child: SizedBox(
                width: double.infinity,
                child: CustomPaint(
                  painter: WovenMatPainter(),
                  child: Container(
                    padding: const EdgeInsets.all(22),
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        colors: [
                          const Color(0xFF3E2716).withValues(alpha: 0.80),
                          ZaadColors.brownDark.withValues(alpha: 0.88),
                        ],
                        begin: Alignment.topRight,
                        end: Alignment.bottomLeft,
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Flexible(
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 5,
                                ),
                                decoration: BoxDecoration(
                                  color: ZaadColors.gold.withValues(alpha: 0.25),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: const Text(
                                  'رصيد محفظة الكابتن المتاح',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    color: ZaadColors.goldLight,
                                    fontWeight: FontWeight.w800,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            const Icon(
                              Icons.account_balance_wallet_rounded,
                              color: ZaadColors.goldLight,
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        Text(
                          formatJOD(walletBalance),
                          style: const TextStyle(
                            fontSize: 32,
                            fontWeight: FontWeight.w900,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'صافي أرباح التوصيل المسجلة: ${formatJOD(netEarnings)} ($deliveredCount رحلة منجزة)',
                          style: const TextStyle(
                            fontSize: 12,
                            color: Colors.white70,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 16),
            GlassContainer(
              borderRadius: 24,
              padding: const EdgeInsets.all(18),
              tintColor: ZaadColors.white.withValues(alpha: 0.92),
              border: Border.all(
                color: codNearLimit
                    ? Colors.orange.withValues(alpha: 0.65)
                    : ZaadColors.gold.withValues(alpha: 0.45),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Icon(
                        Icons.payments_rounded,
                        color: codNearLimit
                            ? Colors.deepOrange
                            : ZaadColors.brownDark,
                      ),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text(
                          'عهدة الكاش (COD) المطلوب توريدها',
                          style: TextStyle(
                            fontWeight: FontWeight.w900,
                            fontSize: 15,
                            color: ZaadColors.brownDark,
                          ),
                        ),
                      ),
                      Text(
                        formatJOD(codTotal),
                        style: TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 17,
                          color: codNearLimit
                              ? Colors.deepOrange
                              : ZaadColors.brownDark,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: LinearProgressIndicator(
                      value: codProgress,
                      minHeight: 8,
                      backgroundColor: ZaadColors.sand,
                      valueColor: AlwaysStoppedAnimation<Color>(
                        codNearLimit ? Colors.deepOrange : ZaadColors.gold,
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          codNearLimit
                              ? 'اقتربت من الحد الأعلى! يرجى التوريد'
                              : 'ضمن الحد التشغيلي المسموح',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: codNearLimit
                                ? Colors.deepOrange
                                : ZaadColors.brownSoft,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      const Text(
                        'الحد الأقصى: 100.000 د.أ',
                        style: TextStyle(
                          fontSize: 11,
                          color: ZaadColors.brownSoft,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: ZaadColors.brown,
                      foregroundColor: Colors.white,
                      minimumSize: const Size.fromHeight(46),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                      ),
                    ),
                    onPressed: () => _showCodHandoverSheet(codTotal),
                    icon: const Icon(Icons.account_balance_rounded),
                    label: const Text('توريد عهدة الكاش الحالية'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            ZaadResponsiveGrid(
              mobileCols: 1,
              tabletCols: 2,
              desktopCols: 4,
              children: [
                _metricTile(
                  icon: Icons.check_circle_outline_rounded,
                  label: 'الطلبات المنجزة',
                  value: '$deliveredCount طلب',
                  color: ZaadColors.olive,
                ),
                _metricTile(
                  icon: Icons.monetization_on_rounded,
                  label: 'إجمالي رسوم التوصيل',
                  value: formatJOD(grossFees),
                  color: ZaadColors.brownDark,
                ),
                _metricTile(
                  icon: Icons.percent_rounded,
                  label: 'عمولة المنصة المخصومة',
                  value: formatJOD(commissions),
                  color: Colors.deepOrange.shade700,
                ),
                _metricTile(
                  icon: Icons.savings_rounded,
                  label: 'صافي دخل الكابتن',
                  value: formatJOD(netEarnings),
                  color: ZaadColors.olive,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _metricTile({
    required IconData icon,
    required String label,
    required String value,
    required Color color,
  }) {
    return GlassContainer(
      borderRadius: 20,
      padding: const EdgeInsets.all(16),
      tintColor: ZaadColors.white.withValues(alpha: 0.90),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: color, size: 22),
          const SizedBox(height: 10),
          Text(
            label,
            style: const TextStyle(
              fontSize: 12,
              color: ZaadColors.brownSoft,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w900,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _CollectBreakdown {
  const _CollectBreakdown({
    required this.amount,
    required this.badge,
    required this.subtitle,
    required this.isFullVisa,
  });

  final double amount;
  final String badge;
  final String subtitle;
  final bool isFullVisa;
}
