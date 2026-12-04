import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import 'package:zaad_auth/zaad_auth.dart';

import 'features/kitchen_design_widgets.dart';

class RestaurantWorkspace extends StatefulWidget {
  const RestaurantWorkspace({required this.api, this.onLogout, super.key});

  final AuthApi api;
  final Future<void> Function()? onLogout;

  @override
  State<RestaurantWorkspace> createState() => _RestaurantWorkspaceState();
}

class _RestaurantWorkspaceState extends State<RestaurantWorkspace> {
  static const _weekdays = [
    'الأحد',
    'الإثنين',
    'الثلاثاء',
    'الأربعاء',
    'الخميس',
    'الجمعة',
    'السبت',
  ];

  int _section = 0; // 0: الطلبات, 1: المنيو, 2: الأرباح
  int _orderFilterIndex = 0; // 0: جديدة, 1: تحضير, 2: مسبقة, 3: مسلّمة
  int _statusIndex = 0; // 0: مفتوح, 1: مشغول, 2: مغلق مؤقتاً

  List<Map<String, dynamic>> _orders = [];
  List<Map<String, dynamic>> _branches = [];
  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _categories = [];
  List<Map<String, dynamic>> _reviews = [];
  List<Map<String, dynamic>> _quickReplies = [];
  Map<String, dynamic> _dashboard = {};

  bool _loading = true;
  bool _requestingOrders = false;
  bool _pollingNotifications = false;
  bool _savingProduct = false;
  String? _error;
  String _ordersSignature = '';

  final Set<String> _busyOrderIds = {};
  final Set<String> _carOnlyOrders = {};
  final Set<String> _dispatchedOrders = {};
  final Set<String> _promotedPreorders = {};
  final Set<String> _archivedProductIds = {};
  final Random _random = Random();
  Timer? _refreshTimer;

  @override
  void initState() {
    super.initState();
    _loadInitialData();
    _pollNotifications();
    _refreshTimer = Timer.periodic(const Duration(seconds: 8), (_) {
      _loadOrders(silent: true);
      _pollNotifications();
    });
  }

  @override
  void dispose() {
    _refreshTimer?.cancel();
    super.dispose();
  }

  Future<void> _loadInitialData() async {
    await Future.wait([
      _loadOrders(),
      _loadSupportingData(),
    ]);
  }

  Future<void> _loadSupportingData() async {
    try {
      final results = await Future.wait([
        _request(widget.api.get('/restaurant/branches')),
        _request(widget.api.get('/restaurant/quick-replies')),
        _request(widget.api.get('/restaurant/reviews')),
        _request(widget.api.get('/restaurant/dashboard')),
      ]);
      if (!mounted) return;
      final branches = _mapList(results[0]);
      setState(() {
        _branches = branches;
        _quickReplies = _mapList(results[1]);
        _reviews = _mapList(results[2]);
        if (results[3] is Map) {
          _dashboard = Map<String, dynamic>.from(results[3] as Map);
        }
        if (branches.isNotEmpty) {
          final isOpen = branches.first['isOpen'] == true;
          if (!isOpen) {
            _statusIndex = 2;
          } else if (_statusIndex == 2) {
            _statusIndex = 0;
          }
        }
      });
    } catch (error) {
      if (mounted) _showMessage(_errorText(error));
    }
  }

  Future<dynamic> _request(Future<http.Response> request) async {
    final response = await request;
    dynamic decoded;
    try {
      decoded = jsonDecode(response.body);
    } on FormatException {
      throw Exception('استجابة الخادم غير صالحة (HTTP ${response.statusCode})');
    }
    if (response.statusCode < 200 ||
        response.statusCode >= 300 ||
        decoded is! Map ||
        decoded['success'] != true) {
      final message = decoded is Map && decoded['message'] is String
          ? decoded['message'] as String
          : 'فشل الطلب (HTTP ${response.statusCode})';
      throw Exception(message);
    }
    return decoded['data'];
  }

  List<Map<String, dynamic>> _mapList(dynamic value) {
    if (value is! List) return [];
    return value
        .whereType<Map>()
        .map((item) => Map<String, dynamic>.from(item))
        .toList();
  }

  Future<void> _loadSection() async {
    if (mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      switch (_section) {
        case 0:
          await Future.wait([
            _loadOrders(),
            _refreshDashboardAndBranches(),
          ]);
        case 1:
          final results = await Future.wait([
            _request(widget.api.get('/restaurant/products')),
            _request(widget.api.get('/restaurant/categories')),
          ]);
          if (mounted) {
            setState(() {
              _products = _mapList(results[0]);
              _categories = _mapList(results[1]);
            });
          }
        case 2:
          final results = await Future.wait([
            _request(widget.api.get('/restaurant/dashboard')),
            _request(widget.api.get('/orders')),
          ]);
          if (mounted) {
            setState(() {
              if (results[0] is Map) {
                _dashboard = Map<String, dynamic>.from(results[0] as Map);
              }
              _orders = _mapList(results[1]);
            });
          }
      }
    } catch (error) {
      if (mounted) setState(() => _error = _errorText(error));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _refreshDashboardAndBranches() async {
    try {
      final results = await Future.wait([
        _request(widget.api.get('/restaurant/dashboard')),
        _request(widget.api.get('/restaurant/branches')),
      ]);
      if (!mounted) return;
      setState(() {
        if (results[0] is Map) {
          _dashboard = Map<String, dynamic>.from(results[0] as Map);
        }
        _branches = _mapList(results[1]);
      });
    } catch (_) {}
  }

  String _errorText(Object error) =>
      error.toString().replaceFirst('Exception: ', '');

  Future<void> _loadOrders({bool silent = false}) async {
    if (_requestingOrders) return;
    _requestingOrders = true;
    try {
      final orders = _mapList(await _request(widget.api.get('/orders')));
      if (!mounted) return;
      final sig = orders
          .map((o) => '${o['id']}:${o['status']}:${o['updatedAt'] ?? ''}')
          .join('|');
      if (!silent || _loading || sig != _ordersSignature) {
        _ordersSignature = sig;
        setState(() {
          _orders = orders;
          if (!silent) _error = null;
        });
      }
    } catch (error) {
      if (!silent && mounted) setState(() => _error = _errorText(error));
    } finally {
      _requestingOrders = false;
      if (mounted && _loading) setState(() => _loading = false);
    }
  }

  Future<void> _pollNotifications() async {
    if (_pollingNotifications) return;
    _pollingNotifications = true;
    try {
      final notifications = _mapList(
        await _request(widget.api.get('/restaurant/notifications')),
      );
      if (!mounted || notifications.isEmpty) return;
      SystemSound.play(SystemSoundType.alert);
      final latest = notifications.last;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('${latest['title']}: ${latest['body']}'),
          action: SnackBarAction(
            label: 'عرض الطلبات',
            onPressed: () => _changeSection(0),
          ),
        ),
      );
      if (_section == 0) await _loadOrders(silent: true);
    } catch (_) {
    } finally {
      _pollingNotifications = false;
    }
  }

  Future<void> _changeSection(int section) async {
    if (section == _section) {
      await _loadSection();
      return;
    }
    setState(() => _section = section);
    await _loadSection();
  }

  Future<void> _cycleKitchenStatus() async {
    final next = (_statusIndex + 1) % 3;
    setState(() => _statusIndex = next);
    final label = switch (next) {
      1 => 'مشغول (ضغط طلبات)',
      2 => 'مغلق مؤقتاً',
      _ => 'مفتوح للطلبات',
    };
    if (_branches.isNotEmpty) {
      await _updateBranch(_branches.first, {'isOpen': next != 2});
    }
    _showMessage('تم تغيير حالة المطبخ إلى: $label');
  }

  Future<bool> _updateStatus(
    Map<String, dynamic> order,
    String status, {
    String? note,
    int? preparationMinutes,
  }) async {
    final idKey = '${order['id']}';
    if (_busyOrderIds.contains(idKey)) return false;
    setState(() => _busyOrderIds.add(idKey));
    try {
      await _request(
        widget.api.patch(
          '/orders/$idKey/status',
          body: {
            'status': status,
            'note': note,
            'preparationMinutes': preparationMinutes,
          },
        ),
      );
      await Future.wait([
        _loadOrders(),
        _refreshDashboardAndBranches(),
      ]);
      return true;
    } catch (error) {
      _showMessage(_errorText(error));
      return false;
    } finally {
      if (mounted) {
        setState(() => _busyOrderIds.remove(idKey));
      } else {
        _busyOrderIds.remove(idKey);
      }
    }
  }

  Future<void> _acceptAndStartPreparing(
    Map<String, dynamic> order, {
    bool isPreorderPromote = false,
  }) async {
    final idKey = '${order['id']}';
    if (_busyOrderIds.contains(idKey)) return;
    final minutes = await _askPreparationTime(order);
    if (minutes == null || !mounted) return;
    final status = '${order['status'] ?? 'pending'}';

    if (status == 'pending') {
      final okConfirm = await _updateStatus(
        order,
        'confirmed',
        preparationMinutes: minutes,
      );
      if (!okConfirm || !mounted) return;
      await _updateStatus(order, 'preparing');
    } else if (status == 'confirmed') {
      await _updateStatus(order, 'preparing');
    }

    if (isPreorderPromote && mounted) {
      setState(() {
        _promotedPreorders.add(idKey);
        _orderFilterIndex = 1;
      });
      _showMessage('بدأ تجهيز الطلب المسبق #$idKey');
    } else if (mounted) {
      _showMessage('تم قبول الطلب #$idKey وبدء التحضير');
    }
  }

  Future<void> _handleRequestCaptain(
    Map<String, dynamic> order,
    KitchenOrderViewModel vm,
  ) async {
    final idKey = '${order['id']}';
    if (_busyOrderIds.contains(idKey)) return;
    final itemsStr = '${order['itemsSummary'] ?? ''}';
    final suggestCar =
        itemsStr.contains('سدر') ||
        itemsStr.contains('طنجرة') ||
        itemsStr.contains('جاط');
    final carOnly = await showModalBottomSheet<bool>(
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
          bottom: MediaQuery.of(context).viewInsets.bottom,
        ),
        child: KitchenRequestCaptainSheet(
          orderIdLabel: '#${order['id']}',
          areaLabel: '${order['city'] ?? order['branchName'] ?? 'عمّان'}',
          suggestCar: suggestCar,
        ),
      ),
    );
    if (carOnly == null || !mounted) return;

    setState(() {
      if (carOnly) {
        _carOnlyOrders.add(idKey);
      } else {
        _carOnlyOrders.remove(idKey);
      }
      _dispatchedOrders.add(idKey);
    });

    final vehicleNote = carOnly
        ? 'تخصيص سيارة حصراً (Car Only)'
        : (_random.nextBool()
              ? 'سكوتر توصيل حراري (إسناد عشوائي)'
              : 'سيارة توصيل (إسناد عشوائي)');
    await _updateStatus(
      order,
      'ready_for_pickup',
      note: 'طلب كابتن: $vehicleNote',
    );
    if (mounted) {
      _showMessage(
        carOnly
            ? 'تم طلب سيارة حصراً وتجهيز الطلب #$idKey للكابتن'
            : 'تم إرسال طلب كابتن (إسناد عشوائي) للطلب #$idKey',
      );
    }
  }

  Future<int?> _askPreparationTime(Map<String, dynamic> order) async {
    final branch = _branches.cast<Map<String, dynamic>?>().firstWhere(
      (item) => item?['id'].toString() == order['branchId'].toString(),
      orElse: () => null,
    );
    final controller = TextEditingController(
      text: '${branch?['preparationTimeMinutes'] ?? 35}',
    );
    final result = await showDialog<int>(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: ZaadColors.cream,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: const Text('وقت التحضير المتوقع'),
        content: TextField(
          controller: controller,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(
            labelText: 'بالدقائق (1–240)',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: ZaadColors.brown,
              foregroundColor: Colors.white,
            ),
            onPressed: () {
              final minutes = int.tryParse(controller.text.trim());
              if (minutes == null || minutes < 1 || minutes > 240) return;
              Navigator.pop(context, minutes);
            },
            child: const Text('قبول وبدء التحضير'),
          ),
        ],
      ),
    );
    controller.dispose();
    return result;
  }

  Future<String?> _askRejectionReason() async {
    final suggestions = _quickReplies
        .where((reply) => reply['replyType'] == 'rejection')
        .map((reply) => reply['content'].toString())
        .toList();
    final controller = TextEditingController();
    String? selected = suggestions.isEmpty ? null : suggestions.first;
    final result = await showDialog<String>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          backgroundColor: ZaadColors.cream,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24),
          ),
          title: const Text('سبب الاعتذار عن الطلب'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (suggestions.isNotEmpty)
                DropdownButtonFormField<String>(
                  initialValue: selected,
                  decoration: const InputDecoration(labelText: 'قالب سريع'),
                  items: suggestions
                      .map(
                        (reply) => DropdownMenuItem(
                          value: reply,
                          child: Text(reply, maxLines: 2),
                        ),
                      )
                      .toList(),
                  onChanged: (value) => setDialogState(() => selected = value),
                ),
              const SizedBox(height: 12),
              TextField(
                controller: controller,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'اكتب السبب أو استخدم القالب',
                  border: OutlineInputBorder(),
                ),
              ),
              if (selected != null)
                TextButton(
                  onPressed: () => controller.text = selected!,
                  child: const Text('استخدام القالب'),
                ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFFDC2626),
                foregroundColor: Colors.white,
              ),
              onPressed: () {
                final reason = controller.text.trim().isNotEmpty
                    ? controller.text.trim()
                    : selected;
                if (reason != null && reason.trim().isNotEmpty) {
                  Navigator.pop(context, reason.trim());
                }
              },
              child: const Text('تأكيد الاعتذار'),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    return result;
  }

  Future<void> _printOrder(Map<String, dynamic> order) async {
    try {
      final data = Map<String, dynamic>.from(
        await _request(widget.api.get('/orders/${order['id']}')) as Map,
      );
      final items = _mapList(data['items']);
      final document = pw.Document();
      final arabicFont = await PdfGoogleFonts.notoNaskhArabicRegular();
      final arabicBold = await PdfGoogleFonts.notoNaskhArabicBold();
      document.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.roll80,
          theme: pw.ThemeData.withFont(base: arabicFont, bold: arabicBold),
          textDirection: pw.TextDirection.rtl,
          build: (context) => [
            pw.Center(
              child: pw.Text(
                'ZAAD  •  ORDER #${data['id']}',
                style: pw.TextStyle(
                  fontSize: 16,
                  fontWeight: pw.FontWeight.bold,
                ),
              ),
            ),
            pw.SizedBox(height: 10),
            pw.Text('Customer: ${data['customerName'] ?? ''}'),
            pw.Text('Branch: ${data['branchName'] ?? ''}'),
            pw.Text('Status: ${_statusLabel('${data['status']}')}'),
            pw.Divider(),
            ...items.map(
              (item) => pw.Padding(
                padding: const pw.EdgeInsets.symmetric(vertical: 3),
                child: pw.Text(
                  '${item['productName']}  × ${item['quantity']}'
                  '  •  ${item['lineTotal']} ${data['currencyCode'] ?? 'JOD'}',
                ),
              ),
            ),
            pw.Divider(),
            pw.Text(
              'Total: ${data['totalPrice']} ${data['currencyCode'] ?? 'JOD'}',
            ),
            if ('${data['orderNotes'] ?? ''}'.isNotEmpty)
              pw.Text('Notes: ${data['orderNotes']}'),
            pw.SizedBox(height: 8),
            pw.Text('Address: ${data['addressLine'] ?? ''}'),
          ],
        ),
      );
      await Printing.layoutPdf(
        name: 'zaad-order-${data['id']}.pdf',
        format: PdfPageFormat.roll80,
        onLayout: (_) => document.save(),
      );
    } catch (error) {
      _showMessage('تعذرت طباعة الطلب: ${_errorText(error)}');
    }
  }

  Future<String?> _uploadDishImage(
    Uint8List bytes,
    String fileName,
    String mimeType,
  ) async {
    final data = await _request(
      widget.api.post(
        '/restaurant/products/image',
        body: {
          'fileName': fileName,
          'mimeType': mimeType,
          'dataBase64': base64Encode(bytes),
        },
      ),
    );
    if (data is Map && data['imageUrl'] != null) {
      return '${data['imageUrl']}';
    }
    return null;
  }

  Future<void> _saveProduct(
    Map<String, dynamic> product, {
    bool create = false,
  }) async {
    if (_savingProduct) return;
    _savingProduct = true;
    try {
      final response = create
          ? widget.api.post('/restaurant/products', body: product)
          : widget.api.patch(
              '/restaurant/products/${product['id']}',
              body: product,
            );
      await _request(response);
      await _loadSection();
      _showMessage(create ? 'تم نشر الوجبة في قائمة المطبخ!' : 'تم حفظ التعديلات');
    } catch (error) {
      _showMessage(_errorText(error));
    } finally {
      _savingProduct = false;
    }
  }

  Future<void> _openDishEditor([Map<String, dynamic>? existing]) async {
    final result = await showModalBottomSheet<KitchenDishEditorResult>(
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
          bottom: MediaQuery.of(context).viewInsets.bottom,
        ),
        child: KitchenDishEditorSheet(
          categories: _categories,
          existingProduct: existing,
          onUploadImage: _uploadDishImage,
        ),
      ),
    );
    if (result == null || !mounted) return;
    if (result.deleteRequested && existing != null) {
      await _promptDeleteDish(existing);
      return;
    }
    if (result.payload != null) {
      await _saveProduct(result.payload!, create: existing == null);
    }
  }

  Future<void> _togglePortionAvailability(
    Map<String, dynamic> product,
    KitchenDishMeta meta,
    int portionIndex,
  ) async {
    final updated = List<KitchenPortionSpec>.from(meta.portions);
    final target = updated[portionIndex];
    updated[portionIndex] = KitchenPortionSpec(
      label: target.label,
      price: target.price,
      available: !target.available,
    );
    final newMeta = KitchenDishMeta(
      cleanDescription: meta.cleanDescription,
      prepTime: meta.prepTime,
      allowCustomization: meta.allowCustomization,
      customOptions: meta.customOptions,
      portions: updated,
    );
    final basePrice =
        double.tryParse('${product['merchantPrice'] ?? product['price'] ?? 0}') ??
        0.0;
    await _saveProduct({
      'id': product['id'],
      'name': product['name'],
      'description': newMeta.encodeDescription(),
      'price': double.parse(basePrice.toStringAsFixed(3)),
      'inventoryQuantity': product['inventoryQuantity'],
      'sku': product['sku'],
      'imageUrl': '${product['imageUrl'] ?? ''}',
      'categoryId': product['categoryId'],
      'currencyCode': product['currencyCode'] ?? 'JOD',
      'isAvailable': product['isAvailable'] != false,
    });
  }

  Future<void> _promptDeleteDish(Map<String, dynamic> product) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) =>
          KitchenDeleteConfirmDialog(dishName: '${product['name'] ?? ''}'),
    );
    if (confirmed != true || !mounted) return;
    final idStr = '${product['id']}';
    setState(() => _archivedProductIds.add(idStr));
    final price =
        double.tryParse('${product['merchantPrice'] ?? product['price'] ?? 0}') ??
        0.0;
    try {
      await _request(
        widget.api.patch(
          '/restaurant/products/$idStr',
          body: {
            'name': product['name'],
            'description': product['description'] ?? '',
            'price': double.parse(price.toStringAsFixed(3)),
            'inventoryQuantity': 0,
            'sku': 'ARCHIVED_$idStr',
            'imageUrl': '${product['imageUrl'] ?? ''}',
            'categoryId': product['categoryId'],
            'currencyCode': product['currencyCode'] ?? 'JOD',
            'isAvailable': false,
          },
        ),
      );
      await _loadSection();
      _showMessage('تم حذف "${product['name']}" نهائياً من المنيو');
    } catch (error) {
      if (mounted) _showMessage(_errorText(error));
    }
  }

  Future<void> _createCategory() async {
    final controller = TextEditingController();
    final name = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: ZaadColors.cream,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: const Text('إضافة قسم'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(labelText: 'اسم القسم'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: ZaadColors.brown,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(context, controller.text.trim()),
            child: const Text('إضافة'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (name == null || name.isEmpty) return;
    try {
      await _request(
        widget.api.post('/restaurant/categories', body: {'name': name}),
      );
      await _loadSection();
    } catch (error) {
      _showMessage(_errorText(error));
    }
  }

  Future<void> _updateBranch(
    Map<String, dynamic> branch,
    Map<String, dynamic> changes,
  ) async {
    try {
      await _request(
        widget.api.patch('/restaurant/branches/${branch['id']}', body: changes),
      );
      await _refreshDashboardAndBranches();
    } catch (error) {
      _showMessage(_errorText(error));
    }
  }

  Future<void> _editBranchPreparation(Map<String, dynamic> branch) async {
    final controller = TextEditingController(
      text: '${branch['preparationTimeMinutes']}',
    );
    final minutes = await showDialog<int>(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: ZaadColors.cream,
        title: Text('وقت التحضير - ${branch['name']}'),
        content: TextField(
          controller: controller,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(labelText: 'الدقائق (1–240)'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () {
              final value = int.tryParse(controller.text.trim());
              if (value != null && value >= 1 && value <= 240) {
                Navigator.pop(context, value);
              }
            },
            child: const Text('حفظ'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (minutes != null) {
      await _updateBranch(branch, {'preparationTimeMinutes': minutes});
    }
  }

  Future<void> _editOpeningHours(Map<String, dynamic> branch) async {
    final current = _mapList(branch['openingHours']);
    final hours = List.generate(7, (weekday) {
      final saved = current.where((day) => day['weekday'] == weekday);
      final value = saved.isEmpty ? null : saved.first;
      return <String, dynamic>{
        'weekday': weekday,
        'isClosed': value?['isClosed'] ?? false,
        'opensAt': value?['opensAt']?.toString().substring(0, 5) ?? '09:00',
        'closesAt': value?['closesAt']?.toString().substring(0, 5) ?? '22:00',
      };
    });
    final result = await showDialog<List<Map<String, dynamic>>>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          backgroundColor: ZaadColors.cream,
          title: Text('ساعات العمل - ${branch['name']}'),
          content: SizedBox(
            width: MediaQuery.sizeOf(context).width.clamp(280.0, 520.0),
            child: SingleChildScrollView(
              child: Column(
                children: [
                  for (final day in hours)
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            _weekdays[(int.tryParse('${day['weekday']}') ?? 0)
                                .clamp(0, 6)],
                          ),
                        ),
                        SizedBox(
                          width: 58,
                          child: Switch(
                            value: !(day['isClosed'] as bool),
                            onChanged: (open) =>
                                setDialogState(() => day['isClosed'] = !open),
                          ),
                        ),
                        SizedBox(
                          width: 68,
                          child: TextFormField(
                            initialValue: day['opensAt'] as String,
                            enabled: !(day['isClosed'] as bool),
                            textAlign: TextAlign.center,
                            decoration: const InputDecoration(
                              labelText: 'من',
                              isDense: true,
                            ),
                            onChanged: (value) => day['opensAt'] = value,
                          ),
                        ),
                        const SizedBox(width: 6),
                        SizedBox(
                          width: 68,
                          child: TextFormField(
                            initialValue: day['closesAt'] as String,
                            enabled: !(day['isClosed'] as bool),
                            textAlign: TextAlign.center,
                            decoration: const InputDecoration(
                              labelText: 'إلى',
                              isDense: true,
                            ),
                            onChanged: (value) => day['closesAt'] = value,
                          ),
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, hours),
              child: const Text('حفظ الجدول'),
            ),
          ],
        ),
      ),
    );
    if (result == null) return;
    try {
      await _request(
        widget.api.put(
          '/restaurant/branches/${branch['id']}/hours',
          body: {'openingHours': result},
        ),
      );
      await _refreshDashboardAndBranches();
    } catch (error) {
      _showMessage(_errorText(error));
    }
  }

  Future<void> _addQuickReply() async {
    final controller = TextEditingController();
    String replyType = 'rejection';
    final result = await showDialog<Map<String, String>>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          backgroundColor: ZaadColors.cream,
          title: const Text('إضافة قالب رد'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: replyType,
                items: const [
                  DropdownMenuItem(value: 'rejection', child: Text('سبب رفض')),
                  DropdownMenuItem(
                    value: 'comment',
                    child: Text('رد على تقييم'),
                  ),
                ],
                onChanged: (value) =>
                    setDialogState(() => replyType = value ?? 'rejection'),
              ),
              TextField(
                controller: controller,
                maxLines: 3,
                decoration: const InputDecoration(labelText: 'نص القالب'),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () {
                if (controller.text.trim().isNotEmpty) {
                  Navigator.pop(context, {
                    'replyType': replyType,
                    'content': controller.text.trim(),
                  });
                }
              },
              child: const Text('حفظ'),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    if (result == null) return;
    try {
      await _request(
        widget.api.post('/restaurant/quick-replies', body: result),
      );
      await _loadSupportingData();
    } catch (error) {
      _showMessage(_errorText(error));
    }
  }

  Future<void> _deleteQuickReply(Map<String, dynamic> reply) async {
    try {
      await _request(
        widget.api.delete('/restaurant/quick-replies/${reply['id']}'),
      );
      await _loadSupportingData();
    } catch (error) {
      _showMessage(_errorText(error));
    }
  }

  Future<void> _replyToReview(Map<String, dynamic> review) async {
    final controller = TextEditingController();
    final suggestions = _quickReplies
        .where((reply) => reply['replyType'] == 'comment')
        .map((reply) => reply['content'].toString())
        .toList();
    String? selected = suggestions.isEmpty ? null : suggestions.first;
    final reply = await showDialog<String>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          backgroundColor: ZaadColors.cream,
          title: const Text('الرد على التقييم'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (suggestions.isNotEmpty)
                DropdownButtonFormField<String>(
                  initialValue: selected,
                  decoration: const InputDecoration(labelText: 'قالب سريع'),
                  items: suggestions
                      .map(
                        (item) => DropdownMenuItem(
                          value: item,
                          child: Text(item, maxLines: 2),
                        ),
                      )
                      .toList(),
                  onChanged: (value) => setDialogState(() => selected = value),
                ),
              TextField(
                controller: controller,
                maxLines: 3,
                decoration: const InputDecoration(labelText: 'نص الرد'),
              ),
              if (selected != null)
                TextButton(
                  onPressed: () => controller.text = selected!,
                  child: const Text('استخدام القالب'),
                ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () {
                final value = controller.text.trim().isNotEmpty
                    ? controller.text.trim()
                    : selected;
                if (value != null && value.trim().isNotEmpty) {
                  Navigator.pop(context, value.trim());
                }
              },
              child: const Text('إرسال'),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    if (reply == null) return;
    try {
      await _request(
        widget.api.patch(
          '/restaurant/reviews/${review['id']}/reply',
          body: {'reply': reply},
        ),
      );
      await _loadSupportingData();
    } catch (error) {
      _showMessage(_errorText(error));
    }
  }

  void _openOpsSheet() {
    var opsTab = 0;
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width),
      builder: (_) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(ctx).width);
          return Padding(
            padding: EdgeInsets.only(
              left: hPad / 2,
              right: hPad / 2,
              bottom: MediaQuery.of(ctx).viewInsets.bottom,
            ),
            child: GlassContainer(
              borderRadius: 32,
              padding: const EdgeInsets.all(18),
              tintColor: ZaadColors.cream.withValues(alpha: 0.97),
              child: SizedBox(
                height: (MediaQuery.sizeOf(ctx).height * 0.72).clamp(
                  340.0,
                  620.0,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        const Expanded(
                          child: Text(
                            'إعدادات الفروع والتقييمات والردود',
                            style: TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 15,
                              color: ZaadColors.brown,
                            ),
                          ),
                        ),
                        IconButton(
                          onPressed: () => Navigator.pop(ctx),
                          icon: const Icon(Icons.close_rounded),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    ZaadSlidingSegmentTrack(
                      selectedIndex: opsTab,
                      onSelected: (i) => setSheetState(() => opsTab = i),
                      items: const [
                        ZaadSlidingSegmentItem(label: 'الفروع'),
                        ZaadSlidingSegmentItem(label: 'التقييمات'),
                        ZaadSlidingSegmentItem(label: 'الردود السريعة'),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Expanded(
                      child: ListView(
                        children: switch (opsTab) {
                          0 => _buildBranchesChildren(),
                          1 => _buildReviewsChildren(),
                          _ => _buildQuickRepliesChildren(),
                        },
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  List<Widget> _buildBranchesChildren() {
    if (_branches.isEmpty) {
      return const [Center(child: Text('لا توجد فروع مسجلة'))];
    }
    return [
      for (final branch in _branches)
        GlassContainer(
          borderRadius: 22,
          padding: const EdgeInsets.all(14),
          margin: const EdgeInsets.only(bottom: 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${branch['name']} (${branch['city']})',
                          style: const TextStyle(
                            fontWeight: FontWeight.w900,
                            color: ZaadColors.brownDark,
                          ),
                        ),
                        Text(
                          'وقت التحضير: ${branch['preparationTimeMinutes']} دقيقة',
                          style: const TextStyle(
                            fontSize: 12,
                            color: ZaadColors.brownSoft,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Switch(
                    value: branch['isOpen'] == true,
                    onChanged: (isOpen) =>
                        _updateBranch(branch, {'isOpen': isOpen}),
                  ),
                ],
              ),
              Wrap(
                spacing: 8,
                children: [
                  TextButton.icon(
                    onPressed: () => _editBranchPreparation(branch),
                    icon: const Icon(Icons.timer_outlined, size: 16),
                    label: const Text('تعديل وقت التحضير'),
                  ),
                  TextButton.icon(
                    onPressed: () => _editOpeningHours(branch),
                    icon: const Icon(Icons.schedule_outlined, size: 16),
                    label: const Text('جدول ساعات العمل'),
                  ),
                ],
              ),
            ],
          ),
        ),
    ];
  }

  List<Widget> _buildReviewsChildren() {
    if (_reviews.isEmpty) {
      return const [Center(child: Text('لا توجد تقييمات حتى الآن'))];
    }
    return [
      for (final review in _reviews)
        GlassContainer(
          borderRadius: 22,
          padding: const EdgeInsets.all(14),
          margin: const EdgeInsets.only(bottom: 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${review['customerName'] ?? 'عميل'} • ${review['rating']} ★ • طلب #${review['orderId']}',
                style: const TextStyle(
                  fontWeight: FontWeight.w900,
                  color: ZaadColors.espresso,
                ),
              ),
              if ('${review['comment'] ?? ''}'.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Text('${review['comment']}'),
                ),
              if ('${review['restaurantReply'] ?? ''}'.isNotEmpty)
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: ZaadColors.goldLight.withValues(alpha: 0.45),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Text('رد المطبخ: ${review['restaurantReply']}'),
                ),
              Align(
                alignment: AlignmentDirectional.centerEnd,
                child: TextButton.icon(
                  onPressed: () => _replyToReview(review),
                  icon: const Icon(Icons.reply),
                  label: Text(
                    review['restaurantReply'] == null ? 'الرد' : 'تعديل الرد',
                  ),
                ),
              ),
            ],
          ),
        ),
    ];
  }

  List<Widget> _buildQuickRepliesChildren() {
    return [
      Align(
        alignment: AlignmentDirectional.centerEnd,
        child: FilledButton.icon(
          style: FilledButton.styleFrom(
            backgroundColor: ZaadColors.brown,
            foregroundColor: Colors.white,
          ),
          onPressed: _addQuickReply,
          icon: const Icon(Icons.add_rounded, size: 18),
          label: const Text('إضافة قالب رد'),
        ),
      ),
      const SizedBox(height: 10),
      if (_quickReplies.isEmpty)
        const Center(child: Text('أضف قوالب ردود سريعة')),
      for (final reply in _quickReplies)
        GlassContainer(
          borderRadius: 20,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          margin: const EdgeInsets.only(bottom: 8),
          child: ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(
              '${reply['content']}',
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
            subtitle: Text(
              reply['replyType'] == 'rejection' ? 'سبب رفض' : 'رد على تقييم',
            ),
            trailing: IconButton(
              onPressed: () => _deleteQuickReply(reply),
              icon: const Icon(Icons.delete_outline),
            ),
          ),
        ),
    ];
  }

  void _showMessage(String message) {
    if (!mounted) return;
    showZaadSnack(context, message);
  }

  String _statusLabel(String status) => switch (status) {
    'pending' => 'بانتظار قبول المطبخ',
    'confirmed' => 'تم القبول',
    'preparing' => 'قيد التحضير',
    'ready_for_pickup' => 'جاهز للتسليم',
    'assigned_to_captain' => 'تم إسناده لكابتن',
    'picked_up' => 'استلمه الكابتن',
    'on_the_way' => 'في الطريق للعميل',
    'delivered' => 'تم التسليم',
    'rejected' => 'تم الاعتذار',
    'cancelled' => 'ملغي',
    _ => status,
  };

  ({
    List<Map<String, dynamic>> newOrders,
    List<Map<String, dynamic>> prepOrders,
    List<Map<String, dynamic>> preorderOrders,
    List<Map<String, dynamic>> deliveredOrders,
  })
  _partitionOrders() {
    final newOrders = <Map<String, dynamic>>[];
    final prepOrders = <Map<String, dynamic>>[];
    final preorderOrders = <Map<String, dynamic>>[];
    final deliveredOrders = <Map<String, dynamic>>[];

    for (final o in _orders) {
      final status = '${o['status'] ?? 'pending'}';
      final idKey = '${o['id']}';
      final notes = '${o['orderNotes'] ?? ''}';
      final isPre =
          notes.contains('طلب مسبق') && !_promotedPreorders.contains(idKey);
      if (status == 'delivered') {
        deliveredOrders.add(o);
      } else if (isPre && status == 'pending') {
        preorderOrders.add(o);
      } else if (status == 'pending') {
        newOrders.add(o);
      } else if (!['rejected', 'cancelled'].contains(status)) {
        prepOrders.add(o);
      }
    }
    return (
      newOrders: newOrders,
      prepOrders: prepOrders,
      preorderOrders: preorderOrders,
      deliveredOrders: deliveredOrders,
    );
  }

  @override
  Widget build(BuildContext context) {
    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);

    return Scaffold(
      backgroundColor: ZaadColors.shellBg,
      body: Stack(
        children: [
          Positioned.fill(
            child: DecoratedBox(
              decoration: const BoxDecoration(
                gradient: RadialGradient(
                  center: Alignment(0.7, -0.7),
                  radius: 1.4,
                  colors: [
                    Color(0xFFF6EDE0),
                    Color(0xFFEADBC7),
                    Color(0xFFF6F2EC),
                  ],
                ),
              ),
            ),
          ),
          _buildBody(),
          Positioned(
            left: hPad,
            right: hPad,
            bottom: 12,
            child: SafeArea(
              top: false,
              child: KitchenBottomGlassDock(
                selectedIndex: _section,
                onSelect: _changeSection,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBody() {
    if (_error != null && _orders.isEmpty && _products.isEmpty && _section != 2) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: GlassContainer(
            borderRadius: 24,
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(_error!, textAlign: TextAlign.center),
                const SizedBox(height: 12),
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: ZaadColors.brown,
                    foregroundColor: Colors.white,
                  ),
                  onPressed: _loadSection,
                  child: const Text('إعادة المحاولة'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return switch (_section) {
      0 => _buildOrdersScreen(),
      1 => _buildMenuScreen(),
      _ => _buildWalletScreen(),
    };
  }

  Widget _buildOrdersScreen() {
    final firstBranch = _branches.isNotEmpty ? _branches.first : null;
    final kitchenName = '${firstBranch?['name'] ?? 'مطبخ أم عمر الكركية'}';
    final ordersCount =
        int.tryParse('${_dashboard['ordersCount'] ?? _orders.length}') ??
        _orders.length;
    final netSales =
        double.tryParse('${_dashboard['salesTotal'] ?? 0}') ?? 0.0;
    final ratingLabel = _reviews.isNotEmpty
        ? '${_reviews.first['rating']} ★'
        : '4.9 ★';
    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);
    final groups = _partitionOrders();

    final visibleOrders = switch (_orderFilterIndex) {
      0 => groups.newOrders,
      1 => groups.prepOrders,
      2 => groups.preorderOrders,
      _ => groups.deliveredOrders,
    };

    return RefreshIndicator(
      onRefresh: _loadSection,
      child: ListView(
        padding: const EdgeInsets.only(bottom: 110),
        children: [
          Stack(
            children: [
              Padding(
                padding: const EdgeInsets.only(bottom: 22),
                child: KitchenDarkHeroHeader(
                  kitchenName: kitchenName,
                  statusIndex: _statusIndex,
                  todayOrdersCount: ordersCount,
                  todayNetSales: netSales,
                  ratingLabel: ratingLabel,
                  hasBranch: firstBranch != null,
                  onCycleStatus: _cycleKitchenStatus,
                  onOpenOpsSheet: _openOpsSheet,
                  onLogout: widget.onLogout,
                ),
              ),
              Positioned(
                left: hPad,
                right: hPad,
                bottom: 0,
                child: ZaadSlidingSegmentTrack(
                  selectedIndex: _orderFilterIndex,
                  onSelected: (idx) => setState(() => _orderFilterIndex = idx),
                  items: [
                    ZaadSlidingSegmentItem(
                      label: 'جديدة',
                      badge: '${groups.newOrders.length}',
                    ),
                    ZaadSlidingSegmentItem(
                      label: 'تحضير',
                      badge: '${groups.prepOrders.length}',
                    ),
                    ZaadSlidingSegmentItem(
                      label: 'مسبقة',
                      badge: '${groups.preorderOrders.length}',
                    ),
                    ZaadSlidingSegmentItem(
                      label: 'مسلّمة',
                      badge: '${groups.deliveredOrders.length}',
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          if (_loading && _orders.isEmpty)
            const Padding(
              padding: EdgeInsets.all(28),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (visibleOrders.isEmpty)
            Padding(
              padding: EdgeInsets.symmetric(horizontal: hPad),
              child: GlassContainer(
                borderRadius: 28,
                padding: const EdgeInsets.all(28),
                child: const Column(
                  children: [
                    CircleAvatar(
                      radius: 26,
                      backgroundColor: ZaadColors.goldLight,
                      child: Icon(
                        Icons.check_circle_outline_rounded,
                        color: ZaadColors.brown,
                        size: 28,
                      ),
                    ),
                    SizedBox(height: 10),
                    Text(
                      'لا توجد طلبات في هذا القسم حالياً',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: ZaadColors.brown,
                      ),
                    ),
                  ],
                ),
              ),
            )
          else
            Padding(
              padding: EdgeInsets.symmetric(horizontal: hPad),
              child: ZaadResponsiveGrid(
                mobileCols: 1,
                tabletCols: 2,
                desktopCols: 3,
                children: [
                  for (final order in visibleOrders) _buildOrderCard(order),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildOrderCard(Map<String, dynamic> order) {
    final id = order['id'];
    final idKey = '$id';
    final status = '${order['status'] ?? 'pending'}';
    final vm = KitchenOrderViewModel.fromOrder(
      order,
      localCarOnly: _carOnlyOrders.contains(idKey),
    );
    final isDispatched =
        _dispatchedOrders.contains(idKey) ||
        [
          'ready_for_pickup',
          'assigned_to_captain',
          'picked_up',
          'on_the_way',
          'delivered',
        ].contains(status);

    return GlassContainer(
      borderRadius: 28,
      padding: const EdgeInsets.all(16),
      border: status == 'delivered'
          ? Border.all(color: const Color(0xFFA7F3D0), width: 1.4)
          : null,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 6,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          'طلب #$id',
                          style: const TextStyle(
                            fontWeight: FontWeight.w900,
                            fontSize: 13,
                            color: ZaadColors.brown,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: vm.isPickup
                                ? ZaadColors.goldLight
                                : ZaadColors.goldLight.withValues(alpha: 0.7),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            vm.isPickup
                                ? 'استلام من المطبخ'
                                : 'توصيل كابتن زاد',
                            style: const TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              color: ZaadColors.brownDark,
                            ),
                          ),
                        ),
                        if (status == 'delivered')
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: const Color(0xFFD1FAE5),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: const Text(
                              'تم التسليم ✓',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w800,
                                color: Color(0xFF065F46),
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 5),
                    Text(
                      '${order['customerName'] ?? 'عميل زاد'} (${order['city'] ?? order['branchName'] ?? 'عمّان'})',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 13,
                        color: ZaadColors.espresso,
                      ),
                    ),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.92),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: Colors.white),
                    ),
                    child: Text(
                      formatJOD(vm.merchantNet),
                      style: const TextStyle(
                        fontWeight: FontWeight.w900,
                        fontSize: 12,
                        color: ZaadColors.olive,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'طباعة الطلب',
                    visualDensity: VisualDensity.compact,
                    onPressed: () => _printOrder(order),
                    icon: const Icon(
                      Icons.print_outlined,
                      size: 18,
                      color: ZaadColors.brownSoft,
                    ),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.82),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: Colors.white),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${order['itemsSummary'] ?? 'وجبة بيتية'}',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                    color: ZaadColors.brown,
                  ),
                ),
                if ('${order['orderNotes'] ?? ''}'.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    'ملاحظة: ${order['orderNotes']}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF92400E),
                    ),
                  ),
                ],
                const SizedBox(height: 6),
                Row(
                  children: [
                    const Icon(
                      Icons.schedule_rounded,
                      size: 13,
                      color: ZaadColors.brownSoft,
                    ),
                    const SizedBox(width: 4),
                    Expanded(
                      child: Text(
                        '${status == 'delivered' ? 'حالة التسليم:' : 'الموعد:'} ${vm.scheduledLabel}',
                        style: const TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w700,
                          color: ZaadColors.brownSoft,
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: ZaadColors.cream.withValues(alpha: 0.9),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  spacing: 8,
                  runSpacing: 2,
                  children: [
                    Text(
                      'سعر المطبخ: ${formatJOD(vm.merchantSubtotal)}',
                      style: const TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        color: ZaadColors.brown,
                      ),
                    ),
                    Text(
                      'عمولة (${vm.commissionRate}%): -${formatJOD(vm.commissionAmount)}',
                      style: const TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        color: ZaadColors.brownSoft,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  spacing: 8,
                  runSpacing: 2,
                  children: [
                    Text(
                      'صافي المطبخ: ${formatJOD(vm.merchantNet)}',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w900,
                        color: ZaadColors.olive,
                      ),
                    ),
                    Text(
                      vm.paidOnline > 0
                          ? 'فيزا: ${formatJOD(vm.paidOnline)} • متبقي: ${formatJOD(vm.remainingDue)}'
                          : '${vm.remainingMethodLabel}: ${formatJOD(vm.remainingDue)}',
                      style: const TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        color: ZaadColors.brownDark,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          if (!vm.isPickup && isDispatched) ...[
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: const Color(0xFFECFDF5),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFFA7F3D0)),
              ),
              child: Row(
                children: [
                  Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      color: const Color(0xFF059669),
                      borderRadius: BorderRadius.circular(11),
                    ),
                    child: Icon(
                      vm.isCarRequested
                          ? Icons.directions_car_rounded
                          : Icons.two_wheeler_rounded,
                      color: Colors.white,
                      size: 18,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _statusLabel(status),
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFF064E3B),
                          ),
                        ),
                        Text(
                          vm.captainRequestedNote,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFF065F46),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 10),
          _buildOrderActions(order, vm, status, isDispatched),
        ],
      ),
    );
  }

  Widget _buildOrderActions(
    Map<String, dynamic> order,
    KitchenOrderViewModel vm,
    String status,
    bool isDispatched,
  ) {
    final orderBusy = _busyOrderIds.contains('${order['id']}');
    if (status == 'delivered') {
      return Container(
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
        decoration: BoxDecoration(
          color: const Color(0xFFECFDF5),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: const Color(0xFFA7F3D0)),
        ),
        child: const Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.check_circle_rounded, size: 16, color: Color(0xFF059669)),
            SizedBox(width: 6),
            Text(
              'طلب مكتمل ومؤرشف في سجل التسليم',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                color: Color(0xFF064E3B),
              ),
            ),
          ],
        ),
      );
    }

    if (vm.isPreorder &&
        !_promotedPreorders.contains('${order['id']}') &&
        ['pending', 'confirmed'].contains(status)) {
      return FilledButton(
        style: FilledButton.styleFrom(
          backgroundColor: ZaadColors.brown,
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(44),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
        onPressed: orderBusy
            ? null
            : () => _acceptAndStartPreparing(order, isPreorderPromote: true),
        child: const Text(
          'بدء تجهيز العزيمة الآن',
          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
        ),
      );
    }

    if (status == 'pending') {
      return Row(
        children: [
          Expanded(
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(
                foregroundColor: const Color(0xFFDC2626),
                backgroundColor: Colors.white.withValues(alpha: 0.85),
                side: const BorderSide(color: Colors.white),
                minimumSize: const Size.fromHeight(44),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
              onPressed: orderBusy
                  ? null
                  : () async {
                      final reason = await _askRejectionReason();
                      if (reason != null) {
                        await _updateStatus(order, 'rejected', note: reason);
                      }
                    },
              child: const Text(
                'اعتذار',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
              ),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 2,
            child: FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: ZaadColors.brown,
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(44),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
              onPressed: orderBusy ? null : () => _acceptAndStartPreparing(order),
              child: const Text(
                'قبول وبدء التحضير',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
              ),
            ),
          ),
        ],
      );
    }

    if (status == 'confirmed') {
      return FilledButton(
        style: FilledButton.styleFrom(
          backgroundColor: ZaadColors.brown,
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(44),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
        onPressed: orderBusy ? null : () => _updateStatus(order, 'preparing'),
        child: const Text(
          'بدء التحضير الآن',
          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
        ),
      );
    }

    if (status == 'preparing' && !vm.isPickup && !isDispatched) {
      return FilledButton.icon(
        style: FilledButton.styleFrom(
          backgroundColor: ZaadColors.brown,
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(44),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
        onPressed: orderBusy ? null : () => _handleRequestCaptain(order, vm),
        icon: const Icon(Icons.directions_car_rounded, size: 17),
        label: const Text(
          'طلب كابتن',
          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
        ),
      );
    }

    if (status == 'preparing' && vm.isPickup) {
      return FilledButton.icon(
        style: FilledButton.styleFrom(
          backgroundColor: ZaadColors.olive,
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(44),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
        onPressed: orderBusy
            ? null
            : () => _updateStatus(order, 'ready_for_pickup'),
        icon: const Icon(Icons.check_circle_rounded, size: 17),
        label: const Text(
          'الوجبة جاهزة (تسليم للعميل)',
          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
      decoration: BoxDecoration(
        color: ZaadColors.olive.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.delivery_dining_rounded, size: 16, color: ZaadColors.olive),
          const SizedBox(width: 6),
          Text(
            'تم تجهيز الطلب • ${_statusLabel(status)}',
            style: const TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w800,
              color: ZaadColors.olive,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMenuScreen() {
    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);
    final visibleProducts = _products.where((p) {
      final idStr = '${p['id']}';
      final sku = '${p['sku'] ?? ''}';
      return !_archivedProductIds.contains(idStr) && !sku.startsWith('ARCHIVED_');
    }).toList();

    return RefreshIndicator(
      onRefresh: _loadSection,
      child: ListView(
        padding: EdgeInsets.fromLTRB(hPad, 18, hPad, 115),
        children: [
          const SafeArea(bottom: false, child: SizedBox.shrink()),
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 10,
            runSpacing: 10,
            children: [
              const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'إدارة منيو المطبخ',
                    style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w900,
                      color: ZaadColors.brown,
                    ),
                  ),
                  Text(
                    'تحكم بالأحجام، الأسعار، التسكير، وخيارات تعديل العميل',
                    style: TextStyle(fontSize: 12, color: ZaadColors.brownSoft),
                  ),
                ],
              ),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: ZaadColors.brown,
                      backgroundColor: Colors.white.withValues(alpha: 0.85),
                      side: const BorderSide(color: Colors.white),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: _createCategory,
                    icon: const Icon(Icons.create_new_folder_outlined, size: 16),
                    label: const Text('قسم'),
                  ),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: ZaadColors.brown,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: () => _openDishEditor(),
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('وجبة جديدة'),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 16),
          if (_loading && visibleProducts.isEmpty)
            const Padding(
              padding: EdgeInsets.all(28),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (visibleProducts.isEmpty)
            GlassContainer(
              borderRadius: 28,
              padding: const EdgeInsets.all(28),
              child: const Column(
                children: [
                  CircleAvatar(
                    radius: 26,
                    backgroundColor: ZaadColors.goldLight,
                    child: Icon(
                      Icons.restaurant_menu_rounded,
                      color: ZaadColors.brown,
                      size: 28,
                    ),
                  ),
                  SizedBox(height: 10),
                  Text(
                    'قائمة المطبخ فارغة حالياً',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: ZaadColors.brown,
                    ),
                  ),
                  SizedBox(height: 4),
                  Text(
                    'اضغط على "وجبة جديدة" لإضافة أول طبق في منيو مطبخك',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 12, color: ZaadColors.brownSoft),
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
                for (final product in visibleProducts)
                  _buildDishCard(product),
              ],
            ),
        ],
      ),
    );
  }

  Widget _buildDishCard(Map<String, dynamic> product) {
    final isAvailable = product['isAvailable'] == true;
    final meta = KitchenDishMeta.fromProduct(product);
    final merchantPrice =
        double.tryParse('${product['merchantPrice'] ?? product['price'] ?? 0}') ??
        0.0;
    final appPrice = double.tryParse('${product['price'] ?? 0}') ?? 0.0;
    final priceDiffers = (merchantPrice - appPrice).abs() > 0.001;

    return GlassContainer(
      borderRadius: 28,
      padding: const EdgeInsets.all(16),
      child: Opacity(
        opacity: isAvailable ? 1.0 : 0.78,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 54,
                  height: 54,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: Colors.white, width: 1.5),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(16),
                    child: Stack(
                      children: [
                        const Positioned.fill(
                          child: CustomPaint(
                            painter: WovenMatPainter(opacity: 1.0),
                          ),
                        ),
                        if (resolveZaadMediaUrl(
                              product['imageUrl'],
                              apiBaseUrl: widget.api.baseUrl,
                            ) !=
                            null)
                          Positioned.fill(
                            child: Image.network(
                              resolveZaadMediaUrl(
                                product['imageUrl'],
                                apiBaseUrl: widget.api.baseUrl,
                              )!,
                              fit: BoxFit.cover,
                              errorBuilder: (_, _, _) => const Center(
                                child: Icon(
                                  Icons.restaurant_rounded,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          )
                        else
                          const Center(
                            child: Icon(
                              Icons.restaurant_rounded,
                              color: Colors.white,
                              size: 24,
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${product['name']}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 14,
                          color: ZaadColors.brown,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        '${meta.prepTime} • ${meta.portions.length} أحجام',
                        style: const TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w700,
                          color: ZaadColors.brownSoft,
                        ),
                      ),
                      if (priceDiffers)
                        Text(
                          'سعر المطبخ: ${formatJOD(merchantPrice)} (التطبيق: ${formatJOD(appPrice)})',
                          style: const TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            color: ZaadColors.brownDark,
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                InkWell(
                  borderRadius: BorderRadius.circular(12),
                  onTap: () => _saveProduct({
                    ...product,
                    'price': double.parse(merchantPrice.toStringAsFixed(3)),
                    'imageUrl': '${product['imageUrl'] ?? ''}',
                    'isAvailable': !isAvailable,
                  }),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: isAvailable
                          ? const Color(0xFFECFCCB)
                          : const Color(0xFFFEE2E2),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: isAvailable
                            ? const Color(0xFFBEF264)
                            : const Color(0xFFFCA5A5),
                      ),
                    ),
                    child: Text(
                      isAvailable ? 'متاحة' : 'مسكّرة',
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                        color: isAvailable
                            ? ZaadColors.olive
                            : const Color(0xFFB91C1C),
                      ),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.78),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: Colors.white),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'الأحجام والأسعار (اضغط لتسكير/تفعيل حجم):',
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      color: ZaadColors.brownSoft,
                    ),
                  ),
                  const SizedBox(height: 6),
                  for (var pIdx = 0; pIdx < meta.portions.length; pIdx++) ...[
                    Container(
                      margin: const EdgeInsets.only(bottom: 5),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: ZaadColors.cream.withValues(alpha: 0.9),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              meta.portions[pIdx].label,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w800,
                                color: meta.portions[pIdx].available
                                    ? ZaadColors.brown
                                    : Colors.grey,
                                decoration: meta.portions[pIdx].available
                                    ? null
                                    : TextDecoration.lineThrough,
                              ),
                            ),
                          ),
                          Text(
                            formatJOD(meta.portions[pIdx].price),
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 11.5,
                              color: ZaadColors.brown,
                            ),
                          ),
                          const SizedBox(width: 8),
                          InkWell(
                            borderRadius: BorderRadius.circular(8),
                            onTap: () => _togglePortionAvailability(
                              product,
                              meta,
                              pIdx,
                            ),
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 7,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: meta.portions[pIdx].available
                                    ? ZaadColors.olive.withValues(alpha: 0.14)
                                    : const Color(0xFFFEE2E2),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                meta.portions[pIdx].available ? 'مفتوح' : 'مسكّر',
                                style: TextStyle(
                                  fontSize: 9.5,
                                  fontWeight: FontWeight.w800,
                                  color: meta.portions[pIdx].available
                                      ? ZaadColors.olive
                                      : const Color(0xFFDC2626),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Icon(
                  meta.allowCustomization
                      ? Icons.tune_rounded
                      : Icons.lock_outline_rounded,
                  size: 13,
                  color: meta.allowCustomization
                      ? ZaadColors.gold
                      : ZaadColors.brownSoft,
                ),
                const SizedBox(width: 5),
                Expanded(
                  child: Text(
                    meta.allowCustomization
                        ? 'تعديل العميل متاح: ${meta.customOptions.isNotEmpty ? meta.customOptions.join('، ') : 'ملاحظات عامة'}'
                        : 'تعديل المكونات مغلق لهذه الوجبة',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                      color: ZaadColors.brownSoft,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  flex: 2,
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: ZaadColors.brown,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: () => _openDishEditor(product),
                    icon: const Icon(Icons.edit_rounded, size: 15),
                    label: const Text(
                      'تعديل شامل والأحجام',
                      style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: const Color(0xFFDC2626),
                      backgroundColor: const Color(0xFFFEF2F2),
                      side: const BorderSide(color: Color(0xFFFECACA)),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: () => _promptDeleteDish(product),
                    icon: const Icon(Icons.delete_outline_rounded, size: 15),
                    label: const Text(
                      'حذف',
                      style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800),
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

  Widget _buildWalletScreen() {
    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);
    final netTotal =
        double.tryParse('${_dashboard['salesTotal'] ?? 0}') ?? 0.0;
    final grossTotal =
        double.tryParse(
          '${_dashboard['merchantGrossTotal'] ?? _dashboard['salesTotal'] ?? 0}',
        ) ??
        netTotal;
    final commTotal =
        double.tryParse('${_dashboard['commissionTotal'] ?? 0}') ?? 0.0;
    final commRate = '${_dashboard['contractCommissionRate'] ?? '15.00'}';
    final avgOrder =
        double.tryParse('${_dashboard['averageOrderValue'] ?? 0}') ?? 0.0;
    final completedCount = '${_dashboard['completedCount'] ?? 0}';
    final activeCount = '${_dashboard['activeCount'] ?? 0}';

    double visaCollected = 0.0;
    double pickupCashCollected = 0.0;
    double captainCodCollected = 0.0;
    for (final ord in _orders) {
      final vm = KitchenOrderViewModel.fromOrder(ord);
      visaCollected += vm.paidOnline;
      if (ord['status'] == 'delivered') {
        if (vm.isPickup) {
          pickupCashCollected += vm.remainingDue;
        } else {
          captainCodCollected += vm.remainingDue;
        }
      }
    }

    return RefreshIndicator(
      onRefresh: _loadSection,
      child: ListView(
        padding: EdgeInsets.fromLTRB(hPad, 18, hPad, 115),
        children: [
          const SafeArea(bottom: false, child: SizedBox.shrink()),
          const Text(
            'المحفظة والأرباح المالية',
            style: TextStyle(
              fontSize: 19,
              fontWeight: FontWeight.w900,
              color: ZaadColors.brown,
            ),
          ),
          const Text(
            'متوافقة بدقة 3 خانات عشرية (د.أ) مع خصم عمولة الشركة',
            style: TextStyle(fontSize: 12, color: ZaadColors.brownSoft),
          ),
          const SizedBox(height: 16),
          ClipRRect(
            borderRadius: BorderRadius.circular(32),
            child: Stack(
              children: [
                const Positioned.fill(
                  child: CustomPaint(painter: WovenMatPainter(opacity: 1.0)),
                ),
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topRight,
                      end: Alignment.bottomLeft,
                      colors: [
                        ZaadColors.espresso.withValues(alpha: 0.56),
                        ZaadColors.brownDark.withValues(alpha: 0.70),
                      ],
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.28),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: const Text(
                              'صافي مستحق المطبخ (CliQ / بنكي)',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          const Icon(
                            Icons.account_balance_wallet_rounded,
                            color: Colors.white,
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Text(
                        formatJOD(netTotal),
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 30,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.only(top: 12),
                        decoration: BoxDecoration(
                          border: Border(
                            top: BorderSide(
                              color: Colors.white.withValues(alpha: 0.28),
                            ),
                          ),
                        ),
                        child: Wrap(
                          spacing: 16,
                          runSpacing: 8,
                          children: [
                            _walletSubCell(
                              'مبيعات المطبخ (قبل العمولة)',
                              formatJOD(grossTotal),
                            ),
                            _walletSubCell(
                              'عمولة الشركة ($commRate%)',
                              '-${formatJOD(commTotal)}',
                            ),
                            _walletSubCell(
                              'عربون فيزا محصّل',
                              formatJOD(visaCollected),
                            ),
                            if (pickupCashCollected > 0)
                              _walletSubCell(
                                'كاش بالمطبخ (استلام ذاتي)',
                                formatJOD(pickupCashCollected),
                              ),
                            _walletSubCell(
                              'تحصيل الكباتن عند التسليم (عهدة)',
                              formatJOD(captainCodCollected),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 7,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.22),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          'طلبات التوصيل يحصّل الكابتن قيمتها من العميل ويسوّيها مع الإدارة، ويُحوّل صافي مستحق المطبخ (${formatJOD(netTotal)}) لحسابك عبر CliQ / بنكي.',
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.88),
                            fontSize: 10.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          ZaadResponsiveGrid(
            mobileCols: 3,
            tabletCols: 3,
            desktopCols: 3,
            children: [
              _walletMetricCard('طلبات مكتملة', '$completedCount طلب'),
              _walletMetricCard('طلبات نشطة', '$activeCount طلب'),
              _walletMetricCard('متوسط صافي الطلب', formatJOD(avgOrder)),
            ],
          ),
          const SizedBox(height: 18),
          const Text(
            'سجل الحركات المالية للطلبات',
            style: TextStyle(
              fontWeight: FontWeight.w900,
              fontSize: 14.5,
              color: ZaadColors.brown,
            ),
          ),
          const SizedBox(height: 10),
          if (_orders.isEmpty)
            GlassContainer(
              borderRadius: 24,
              padding: const EdgeInsets.all(20),
              child: const Center(
                child: Text(
                  'لا توجد حركات مالية مسجلة حتى الآن',
                  style: TextStyle(color: ZaadColors.brownSoft),
                ),
              ),
            )
          else
            ZaadResponsiveGrid(
              mobileCols: 1,
              tabletCols: 2,
              desktopCols: 3,
              children: [
                for (final ord in _orders)
                  Builder(
                    builder: (_) {
                      final vm = KitchenOrderViewModel.fromOrder(ord);
                      final isOnline = vm.paidOnline > 0;
                      return GlassContainer(
                        borderRadius: 20,
                        padding: const EdgeInsets.all(14),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'طلب #${ord['id']} • ${ord['customerName'] ?? ''}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w800,
                                      fontSize: 12,
                                      color: ZaadColors.brown,
                                    ),
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    '${_statusLabel('${ord['status'] ?? 'pending'}')} • عمولة -${formatJOD(vm.commissionAmount)}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 10.5,
                                      color: ZaadColors.brownSoft,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              '+${formatJOD(vm.merchantNet)}',
                              style: TextStyle(
                                fontWeight: FontWeight.w900,
                                fontSize: 12.5,
                                color: isOnline
                                    ? ZaadColors.olive
                                    : ZaadColors.brown,
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
              ],
            ),
        ],
      ),
    );
  }

  Widget _walletSubCell(String label, String value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label,
          style: TextStyle(
            color: Colors.white.withValues(alpha: 0.80),
            fontSize: 10.5,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          value,
          style: const TextStyle(
            color: Colors.white,
            fontSize: 13.5,
            fontWeight: FontWeight.w900,
          ),
        ),
      ],
    );
  }

  Widget _walletMetricCard(String label, String value) {
    return GlassContainer(
      borderRadius: 20,
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 10),
      child: Column(
        children: [
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontWeight: FontWeight.w900,
              fontSize: 13,
              color: ZaadColors.brownDark,
            ),
          ),
          const SizedBox(height: 3),
          Text(
            label,
            maxLines: 2,
            textAlign: TextAlign.center,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
              color: ZaadColors.brownSoft,
            ),
          ),
        ],
      ),
    );
  }
}
