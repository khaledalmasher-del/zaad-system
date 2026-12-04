import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:zaad_auth/zaad_auth.dart';

import 'customer_design_widgets.dart';

Map<String, dynamic> _readPayload(http.Response response) {
  final decoded = jsonDecode(response.body);
  if (decoded is! Map<String, dynamic>) {
    throw const FormatException('استجابة الخادم غير صالحة');
  }
  if (response.statusCode < 200 || response.statusCode >= 300) {
    final message = decoded['message'];
    throw FormatException(message is String ? message : 'تعذر إكمال الطلب');
  }
  return decoded;
}

List<Map<String, dynamic>> _readList(http.Response response) {
  final data = _readPayload(response)['data'];
  if (data is! List) throw const FormatException('قائمة البيانات غير صالحة');
  return data.map((item) => Map<String, dynamic>.from(item as Map)).toList();
}

Map<String, dynamic> _readObject(http.Response response) {
  final data = _readPayload(response)['data'];
  if (data is! Map) throw const FormatException('بيانات الخادم غير صالحة');
  return Map<String, dynamic>.from(data);
}

String _cleanProductDesc(dynamic raw) =>
    '${raw ?? ''}'.replaceAll(RegExp(r'\s*\[ZAAD_META:.*\]', dotAll: true), '').trim();

int _id(dynamic value) {
  if (value is int) return value;
  return int.parse(value.toString());
}

double _number(dynamic value) => double.tryParse('${value ?? 0}') ?? 0;

String _price(dynamic value) => _number(value).toStringAsFixed(3);

String _statusLabel(dynamic status) => switch (status) {
  'draft' => 'مسودة',
  'pending' => 'تم استلام الطلب',
  'confirmed' => 'تم قبول الطلب',
  'preparing' => 'جاري التحضير البيتي',
  'ready_for_pickup' => 'جاهز للاستلام',
  'assigned_to_captain' => 'تم إسناده لكابتن',
  'picked_up' => 'استلمه الكابتن',
  'on_the_way' => 'خرج للتوصيل',
  'delivered' => 'تم التسليم',
  'cancelled' => 'ملغي',
  'rejected' => 'مرفوض',
  'refunded' => 'مسترد',
  _ => '$status',
};

class CartEntry {
  const CartEntry({
    required this.product,
    required this.optionIds,
    required this.addonIds,
    this.quantity = 1,
    this.specialInstructions = '',
    this.isPreorder = false,
    this.preorderTime = '',
    this.kitchenId = 0,
    this.kitchenName = '',
    this.portionLabel = '',
    this.unitPriceOverride,
  });

  final Map<String, dynamic> product;
  final List<int> optionIds;
  final List<int> addonIds;
  final int quantity;
  final String specialInstructions;
  final bool isPreorder;
  final String preorderTime;
  final int kitchenId;
  final String kitchenName;
  final String portionLabel;
  final double? unitPriceOverride;

  int get productId => _id(product['id']);
  int get branchId =>
      _id(product['branchId'] ?? (kitchenId > 0 ? kitchenId : 1));
  double get effectiveUnitPrice =>
      unitPriceOverride ?? _number(product['price']);

  CartEntry copyWith({int? quantity}) => CartEntry(
    product: product,
    optionIds: optionIds,
    addonIds: addonIds,
    quantity: quantity ?? this.quantity,
    specialInstructions: specialInstructions,
    isPreorder: isPreorder,
    preorderTime: preorderTime,
    kitchenId: kitchenId,
    kitchenName: kitchenName,
    portionLabel: portionLabel,
    unitPriceOverride: unitPriceOverride,
  );

  Map<String, Object?> toJson() => {
    'productId': productId,
    'quantity': quantity,
    'optionIds': optionIds,
    'addonIds': addonIds,
    if (specialInstructions.trim().isNotEmpty)
      'specialInstructions': specialInstructions.trim(),
  };

  Map<String, Object?> toDraftJson() => {
    'product': product,
    'optionIds': optionIds,
    'addonIds': addonIds,
    'quantity': quantity,
    'specialInstructions': specialInstructions,
    'isPreorder': isPreorder,
    'preorderTime': preorderTime,
    'kitchenId': kitchenId,
    'kitchenName': kitchenName,
    'portionLabel': portionLabel,
    'unitPriceOverride': unitPriceOverride,
  };

  static CartEntry? fromDraftJson(dynamic raw) {
    if (raw is! Map) return null;
    final prod = raw['product'];
    if (prod is! Map) return null;
    final optRaw = (raw['optionIds'] as List?) ?? const [];
    final addRaw = (raw['addonIds'] as List?) ?? const [];
    return CartEntry(
      product: Map<String, dynamic>.from(prod),
      optionIds: optRaw.map((e) => int.tryParse('$e') ?? 0).where((i) => i > 0).toList(),
      addonIds: addRaw.map((e) => int.tryParse('$e') ?? 0).where((i) => i > 0).toList(),
      quantity: (int.tryParse('${raw['quantity'] ?? 1}') ?? 1).clamp(1, 99),
      specialInstructions: '${raw['specialInstructions'] ?? ''}',
      isPreorder: raw['isPreorder'] == true,
      preorderTime: '${raw['preorderTime'] ?? ''}',
      kitchenId: int.tryParse('${raw['kitchenId'] ?? 0}') ?? 0,
      kitchenName: '${raw['kitchenName'] ?? ''}',
      portionLabel: '${raw['portionLabel'] ?? ''}',
      unitPriceOverride: raw['unitPriceOverride'] == null
          ? null
          : double.tryParse('${raw['unitPriceOverride']}'),
    );
  }
}

Future<List<CartEntry>> zaadLoadOrderEntriesForCart(
  AuthApi api,
  int orderId,
) async {
  final order = _readObject(await api.get('/orders/$orderId'));
  final rawBranchId = _id(order['branchId'] ?? order['storeId']);
  final branchId = rawBranchId > 0 ? rawBranchId : 1;
  final restaurantId = _id(order['restaurantId']);
  final kitchenName = '${order['restaurantName'] ?? 'مطبخ بيتي'}'.trim();
  final rawItems = (order['items'] as List? ?? const [])
      .map((e) => Map<String, dynamic>.from(e as Map))
      .toList();

  final entries = <CartEntry>[];
  for (final item in rawItems) {
    final pid = _id(item['productId']);
    if (pid <= 0) continue;
    final selectedOptions = (item['selectedOptions'] as List? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final optionIds = selectedOptions
        .where((o) => o['kind'] == 'option')
        .map((o) => _id(o['id']))
        .where((id) => id > 0)
        .toList();
    final addonIds = selectedOptions
        .where((o) => o['kind'] == 'addon')
        .map((o) => _id(o['id']))
        .where((id) => id > 0)
        .toList();
    final portionLabel = selectedOptions
        .map((o) => '${o['name'] ?? ''}'.trim())
        .where((s) => s.isNotEmpty)
        .join(' • ');
    final qty = _id(item['quantity']);
    final unitPrice = _number(item['unitPrice']);
    entries.add(
      CartEntry(
        product: {
          'id': pid,
          'name': '${item['productName'] ?? 'وجبة بيتية'}',
          'price': unitPrice,
          'branchId': branchId,
          'restaurantId': restaurantId,
          'kitchenName': kitchenName.isNotEmpty ? kitchenName : 'مطبخ بيتي',
        },
        optionIds: optionIds,
        addonIds: addonIds,
        quantity: qty > 0 ? qty : 1,
        specialInstructions: '${item['specialInstructions'] ?? ''}',
        kitchenId: branchId,
        kitchenName: kitchenName.isNotEmpty ? kitchenName : 'مطبخ بيتي',
        portionLabel: portionLabel,
        unitPriceOverride: unitPrice,
      ),
    );
  }
  return entries;
}

class StoresScreen extends StatefulWidget {
  const StoresScreen({
    required this.api,
    this.onLogout,
    this.user,
    this.location = const AmmanMapLocationSelection(
      area: 'عمّان - خلدا',
      street: 'شارع وصفي التل، مجمع 42',
      tag: 'المنزل',
      latitude: 31.9963,
      longitude: 35.8458,
    ),
    this.isPickup = false,
    this.isPreorder = false,
    this.preorderSlot = 'اليوم - الساعة 6:30 مساءً',
    this.favoriteIds = const <int>{},
    this.cart = const <CartEntry>[],
    this.orders = const <Map<String, dynamic>>[],
    this.onLocationSelected,
    this.onPickupChanged,
    this.onPreorderChanged,
    this.onSlotChanged,
    this.onToggleFavorite,
    this.onAddEntry,
    this.onOrdersTabTap,
    this.onReorderOrder,
    super.key,
  });

  final AuthApi api;
  final Future<void> Function()? onLogout;
  final Map<String, dynamic>? user;
  final AmmanMapLocationSelection location;
  final bool isPickup;
  final bool isPreorder;
  final String preorderSlot;
  final Set<int> favoriteIds;
  final List<CartEntry> cart;
  final List<Map<String, dynamic>> orders;
  final ValueChanged<AmmanMapLocationSelection>? onLocationSelected;
  final ValueChanged<bool>? onPickupChanged;
  final ValueChanged<bool>? onPreorderChanged;
  final ValueChanged<String>? onSlotChanged;
  final ValueChanged<int>? onToggleFavorite;
  final Future<void> Function(CartEntry entry)? onAddEntry;
  final VoidCallback? onOrdersTabTap;
  final Future<void> Function(int orderId)? onReorderOrder;

  @override
  State<StoresScreen> createState() => _StoresScreenState();
}

class _StoresScreenState extends State<StoresScreen> {
  final _searchController = TextEditingController();
  bool _loading = true;
  bool _onlyFavorites = false;
  String? _error;
  List<Map<String, dynamic>> _stores = [];
  List<Map<String, dynamic>> _addresses = [];

  @override
  void initState() {
    super.initState();
    _loadStores();
    _loadAddresses();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadAddresses() async {
    try {
      final list = _readList(await widget.api.get('/addresses'));
      if (mounted) setState(() => _addresses = list);
    } catch (_) {
      // Optional preload for map modal
    }
  }

  Future<void> _loadStores() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final query = <String, String>{};
    if (_searchController.text.trim().isNotEmpty) {
      query['search'] = _searchController.text.trim();
    }
    try {
      final uri = Uri(
        path: '/stores',
        queryParameters: query.isEmpty ? null : query,
      ).toString();
      final stores = _readList(await widget.api.get(uri));
      if (!mounted) return;
      setState(() {
        _stores = stores;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString().replaceFirst('FormatException: ', '');
        _loading = false;
      });
    }
  }

  Future<void> _openMapPicker() async {
    await _loadAddresses();
    if (!mounted) return;
    final picked = await showModalBottomSheet<AmmanMapLocationSelection>(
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
          bottom: MediaQuery.of(context).viewInsets.bottom + 10,
        ),
        child: AmmanInteractiveMapSheet(
          initialLocation: widget.location,
          savedAddresses: _addresses,
        ),
      ),
    );
    if (picked == null || !mounted) return;
    widget.onLocationSelected?.call(picked);
    showZaadSnack(context, 'تم اعتماد عنوان التوصيل بنجاح');
  }

  Future<void> _openMenu(Map<String, dynamic> store) async {
    try {
      final menu = _readObject(
        await widget.api.get('/stores/${store['id']}/menu'),
      );
      if (!mounted) return;
      final storeId = _id(store['id'] ?? store['restaurantId'] ?? 1);
      await Navigator.of(context).push<void>(
        MaterialPageRoute<void>(
          builder: (_) => RestaurantMenuScreen(
            api: widget.api,
            menu: menu,
            defaultPreorder: widget.isPreorder,
            defaultPreorderSlot: widget.preorderSlot,
            isFavorite: widget.favoriteIds.contains(storeId),
            onToggleFavorite: () => widget.onToggleFavorite?.call(storeId),
            onAdd: (entry) async {
              if (widget.onAddEntry != null) {
                await widget.onAddEntry!(entry);
              }
            },
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      showZaadSnack(
        context,
        error.toString().replaceFirst('FormatException: ', ''),
      );
    }
  }

  void _openCategoryPage(ZaadCategorySpec cat) {
    Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (_) => CategoryDetailsScreen(
          category: cat,
          stores: _stores,
          favoriteIds: widget.favoriteIds,
          onToggleFavorite: (id) => widget.onToggleFavorite?.call(id),
          onOpenKitchen: (store) {
            Navigator.of(context).pop();
            _openMenu(store);
          },
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final fullName = '${widget.user?['fullName'] ?? 'سارة'}'.trim();
    final firstName = fullName.isEmpty ? 'سارة' : fullName.split(' ').first;
    final query = _searchController.text.trim().toLowerCase();

    final filteredStores = _stores.where((store) {
      final id = _id(store['id'] ?? store['restaurantId'] ?? 0);
      final hay =
          '${store['name'] ?? ''} ${store['restaurantType'] ?? ''} ${store['branchName'] ?? ''} ${store['city'] ?? ''}'
              .toLowerCase();
      final matchesSearch = query.isEmpty || hay.contains(query);
      final matchesFav = !_onlyFavorites || widget.favoriteIds.contains(id);
      return matchesSearch && matchesFav;
    }).toList();

    final activeOrder = widget.orders.isNotEmpty ? widget.orders.first : null;
    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);

    return RefreshIndicator(
      onRefresh: _loadStores,
      child: ListView(
        padding: const EdgeInsets.only(bottom: 145),
        children: [
          Stack(
            children: [
              Padding(
                padding: const EdgeInsets.only(bottom: 22),
                child: DarkLiquidGlassHero(
                  userName: firstName,
                  locationLabel: widget.location.displayLabel,
                  searchController: _searchController,
                  onLocationTap: _openMapPicker,
                  onSearchChanged: (_) => setState(() {}),
                  onSearchSubmitted: _loadStores,
                  onAccountTap: widget.onLogout,
                ),
              ),
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: DualGlassCapsules(
                  includePreorderCard: false,
                  isPickup: widget.isPickup,
                  isPreorder: widget.isPreorder,
                  selectedSlot: widget.preorderSlot,
                  onPickupChanged: (v) => widget.onPickupChanged?.call(v),
                  onPreorderChanged: (v) => widget.onPreorderChanged?.call(v),
                  onSlotChanged: (v) => widget.onSlotChanged?.call(v),
                ),
              ),
            ],
          ),
          if (widget.isPreorder)
            Padding(
              padding: EdgeInsets.fromLTRB(hPad, 12, hPad, 8),
              child: ZaadPreorderTimingCard(
                isPickup: widget.isPickup,
                selectedSlot: widget.preorderSlot,
                onSlotChanged: (v) => widget.onSlotChanged?.call(v),
              ),
            )
          else
            const SizedBox(height: 12),
          if (activeOrder != null) _buildHomeOrderBanner(activeOrder),
          Padding(
            padding: EdgeInsets.fromLTRB(hPad, 4, hPad, 10),
            child: Row(
              children: [
                Container(
                  width: 24,
                  height: 24,
                  decoration: BoxDecoration(
                    color: ZaadColors.goldLight.withValues(alpha: 0.85),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.white),
                  ),
                  child: const Icon(
                    Icons.grid_view_rounded,
                    size: 14,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(width: 6),
                const Text(
                  'التصنيفات',
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 14,
                    color: ZaadColors.brown,
                  ),
                ),
                const Spacer(),
                Text(
                  '${zaadCategories.length} أقسام بيتية',
                  style: const TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w700,
                    color: ZaadColors.brownSoft,
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: EdgeInsets.symmetric(horizontal: hPad),
            child: ZaadResponsiveGrid(
              smallPhoneCols: 3,
              mobileCols: 4,
              tabletCols: 4,
              desktopCols: 8,
              fillSingleRowWhenFewer: false,
              spacing: 10,
              runSpacing: 10,
              children: [
                for (final cat in zaadCategories)
                  WovenGlassTile(
                    borderRadius: 24,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 12,
                    ),
                    onTap: () => _openCategoryPage(cat),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          width: 42,
                          height: 42,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.90),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: Colors.white),
                          ),
                          child: Icon(
                            cat.icon,
                            color: ZaadColors.brown,
                            size: 20,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          cat.label,
                          textAlign: TextAlign.center,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w800,
                            color: ZaadColors.espresso,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.72),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            '${cat.subcategories.length - 1} أصناف',
                            maxLines: 1,
                            style: const TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w700,
                              color: ZaadColors.brownDark,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(hPad, 18, hPad, 10),
            child: Row(
              children: [
                Container(
                  width: 24,
                  height: 24,
                  decoration: BoxDecoration(
                    color: ZaadColors.goldLight.withValues(alpha: 0.85),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.white),
                  ),
                  child: const Icon(
                    Icons.soup_kitchen_rounded,
                    size: 14,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(width: 6),
                const Expanded(
                  child: Text(
                    'المطابخ البيتية المقترحة',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 14,
                      color: ZaadColors.brown,
                    ),
                  ),
                ),
                InkWell(
                  borderRadius: BorderRadius.circular(999),
                  onTap: () => setState(() => _onlyFavorites = !_onlyFavorites),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: _onlyFavorites
                          ? ZaadColors.brown
                          : Colors.white.withValues(alpha: 0.80),
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: Colors.white),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.favorite_rounded,
                          size: 12,
                          color: _onlyFavorites
                              ? Colors.white
                              : ZaadColors.brownSoft,
                        ),
                        const SizedBox(width: 4),
                        Text(
                          'المفضلة',
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
                            color: _onlyFavorites
                                ? Colors.white
                                : ZaadColors.brownSoft,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                if (query.isNotEmpty || _onlyFavorites) ...[
                  const SizedBox(width: 8),
                  InkWell(
                    onTap: () {
                      _searchController.clear();
                      setState(() => _onlyFavorites = false);
                      _loadStores();
                    },
                    child: const Text(
                      'مسح',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        color: ZaadColors.brown,
                        decoration: TextDecoration.underline,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (_loading)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_error != null)
            Padding(
              padding: const EdgeInsets.all(20),
              child: GlassContainer(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: [
                    Text(_error!, textAlign: TextAlign.center),
                    const SizedBox(height: 8),
                    FilledButton(
                      onPressed: _loadStores,
                      child: const Text('إعادة المحاولة'),
                    ),
                  ],
                ),
              ),
            )
          else if (filteredStores.isEmpty)
            Padding(
              padding: EdgeInsets.symmetric(horizontal: hPad),
              child: GlassContainer(
                borderRadius: 24,
                padding: const EdgeInsets.all(24),
                child: Column(
                  children: [
                    const Icon(
                      Icons.search_off_rounded,
                      size: 32,
                      color: ZaadColors.brown,
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'لا توجد مطاعم مطابقة حالياً',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: ZaadColors.brown,
                      ),
                    ),
                    TextButton(
                      onPressed: () {
                        _searchController.clear();
                        setState(() => _onlyFavorites = false);
                        _loadStores();
                      },
                      child: const Text('عرض جميع المطابخ'),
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
                  for (final store in filteredStores)
                    ZaadWovenKitchenCard(
                      store: store,
                      margin: EdgeInsets.zero,
                      isFavorite: widget.favoriteIds.contains(
                        _id(store['id'] ?? store['restaurantId'] ?? 0),
                      ),
                      onToggleFavorite: () => widget.onToggleFavorite?.call(
                        _id(store['id'] ?? store['restaurantId'] ?? 0),
                      ),
                      onTap: () => _openMenu(store),
                    ),
                ],
              ),
            ),
          if (widget.orders.isNotEmpty) ...[
            Padding(
              padding: EdgeInsets.fromLTRB(hPad, 14, hPad, 10),
              child: Row(
                children: [
                  Container(
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      color: ZaadColors.brown.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Icon(
                      Icons.history_rounded,
                      size: 14,
                      color: ZaadColors.brown,
                    ),
                  ),
                  const SizedBox(width: 6),
                  const Text(
                    'طلباتك السابقة',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 14,
                      color: ZaadColors.brown,
                    ),
                  ),
                  const Spacer(),
                  const Text(
                    'اطلبها مجدداً بلمسة',
                    style: TextStyle(
                      fontSize: 10.5,
                      color: ZaadColors.brownSoft,
                    ),
                  ),
                ],
              ),
            ),
            LayoutBuilder(
              builder: (context, constraints) {
                final recentOrders = widget.orders.take(6).toList();
                Widget buildOrderCard(Map<String, dynamic> ord) {
                  final oid = _id(ord['id']);
                  return GlassContainer(
                    borderRadius: 24,
                    padding: const EdgeInsets.all(13),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            const ZaadDishThumbnail(size: 44, borderRadius: 14),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${ord['itemsSummary'] ?? 'وجبة بيتية'}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w800,
                                      fontSize: 12,
                                      color: ZaadColors.brown,
                                    ),
                                  ),
                                  Text(
                                    '${ord['restaurantName'] ?? ''} • #$oid',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 10,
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
                            Text(
                              formatJOD(_number(ord['totalPrice'])),
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                                color: ZaadColors.brown,
                              ),
                            ),
                            const Spacer(),
                            InkWell(
                              borderRadius: BorderRadius.circular(12),
                              onTap: () => widget.onReorderOrder?.call(oid),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 5,
                                ),
                                decoration: BoxDecoration(
                                  color: ZaadColors.brown,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: const Text(
                                  'إعادة الطلب',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  );
                }

                if (constraints.maxWidth >= 640) {
                  return Padding(
                    padding: EdgeInsets.symmetric(horizontal: hPad),
                    child: ZaadResponsiveGrid(
                      mobileCols: 1,
                      tabletCols: 2,
                      desktopCols: 3,
                      children: [
                        for (final ord in recentOrders) buildOrderCard(ord),
                      ],
                    ),
                  );
                }

                final cardW = ((constraints.maxWidth - (hPad * 2)) * 0.78)
                    .clamp(220.0, 320.0);
                return SizedBox(
                  height: 124,
                  child: ListView.separated(
                    padding: EdgeInsets.symmetric(horizontal: hPad),
                    scrollDirection: Axis.horizontal,
                    itemCount: recentOrders.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 12),
                    itemBuilder: (_, idx) => SizedBox(
                      width: cardW,
                      child: buildOrderCard(recentOrders[idx]),
                    ),
                  ),
                );
              },
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildHomeOrderBanner(Map<String, dynamic> ord) {
    final status = '${ord['status'] ?? 'pending'}';
    final notes = '${ord['orderNotes'] ?? ''}';
    final isPreorder = notes.contains('طلب مسبق');
    final progress = switch (status) {
      'pending' => 0.25,
      'confirmed' || 'preparing' => 0.50,
      'ready_for_pickup' || 'assigned_to_captain' || 'on_the_way' => 0.75,
      'delivered' => 1.0,
      _ => 0.25,
    };

    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);
    return Padding(
      padding: EdgeInsets.fromLTRB(hPad, 0, hPad, 12),
      child: InkWell(
        borderRadius: BorderRadius.circular(24),
        onTap: widget.onOrdersTabTap,
        child: GlassContainer(
          borderRadius: 24,
          padding: const EdgeInsets.all(14),
          border: Border.all(
            color: (isPreorder ? ZaadColors.gold : ZaadColors.brown).withValues(
              alpha: 0.35,
            ),
          ),
          child: isPreorder
              ? Row(
                  children: [
                    Container(
                      width: 46,
                      height: 46,
                      decoration: BoxDecoration(
                        color: ZaadColors.gold,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: const Icon(
                        Icons.event_available_rounded,
                        color: Colors.white,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 2,
                                ),
                                decoration: BoxDecoration(
                                  color: ZaadColors.goldLight,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  'تذكير طلب مسبق • #${ord['id']}',
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: ZaadColors.brown,
                                  ),
                                ),
                              ),
                              const Spacer(),
                              const Text(
                                'التفاصيل ←',
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: ZaadColors.brownSoft,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${ord['restaurantName'] ?? ''}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 12,
                              color: ZaadColors.brown,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 10,
                          height: 10,
                          decoration: const BoxDecoration(
                            color: ZaadColors.olive,
                            shape: BoxShape.circle,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'طلب #${ord['id']} • ${ord['restaurantName'] ?? ''}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 11.5,
                              color: ZaadColors.brown,
                            ),
                          ),
                        ),
                        Text(
                          _statusLabel(status),
                          style: const TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
                            color: ZaadColors.olive,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: LinearProgressIndicator(
                        value: progress,
                        minHeight: 7,
                        backgroundColor: Colors.white.withValues(alpha: 0.8),
                        valueColor: const AlwaysStoppedAnimation(
                          ZaadColors.brown,
                        ),
                      ),
                    ),
                  ],
                ),
        ),
      ),
    );
  }
}

class AllKitchensScreen extends StatelessWidget {
  const AllKitchensScreen({
    required this.api,
    required this.stores,
    required this.favoriteIds,
    required this.onToggleFavorite,
    required this.onOpenKitchen,
    super.key,
  });

  final AuthApi api;
  final List<Map<String, dynamic>> stores;
  final Set<int> favoriteIds;
  final ValueChanged<int> onToggleFavorite;
  final ValueChanged<Map<String, dynamic>> onOpenKitchen;

  @override
  Widget build(BuildContext context) {
    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);
    return ListView(
      padding: EdgeInsets.fromLTRB(hPad, 20, hPad, 145),
      children: [
        const SafeArea(bottom: false, child: SizedBox.shrink()),
        const Text(
          'جميع المطابخ البيتية',
          style: TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w900,
            color: ZaadColors.brown,
          ),
        ),
        const SizedBox(height: 2),
        const Text(
          'مطابخ منزلية مرخصة ومفحوصة الجودة في عمّان',
          style: TextStyle(fontSize: 12, color: ZaadColors.brownSoft),
        ),
        const SizedBox(height: 16),
        if (stores.isEmpty)
          const GlassContainer(
            padding: EdgeInsets.all(24),
            child: Center(child: Text('لا توجد مطابخ متاحة حالياً')),
          )
        else
          ZaadResponsiveGrid(
            mobileCols: 1,
            tabletCols: 2,
            desktopCols: 3,
            children: [
              for (final store in stores)
                ZaadWovenKitchenCard(
                  store: store,
                  margin: EdgeInsets.zero,
                  isFavorite: favoriteIds.contains(
                    _id(store['id'] ?? store['restaurantId'] ?? 0),
                  ),
                  onToggleFavorite: () => onToggleFavorite(
                    _id(store['id'] ?? store['restaurantId'] ?? 0),
                  ),
                  onTap: () => onOpenKitchen(store),
                ),
            ],
          ),
      ],
    );
  }
}

class RestaurantMenuScreen extends StatefulWidget {
  const RestaurantMenuScreen({
    required this.api,
    required this.menu,
    required this.onAdd,
    this.defaultPreorder = false,
    this.defaultPreorderSlot = 'اليوم - الساعة 6:30 مساءً',
    this.isFavorite = false,
    this.onToggleFavorite,
    super.key,
  });

  final AuthApi api;
  final Map<String, dynamic> menu;
  final Future<void> Function(CartEntry entry) onAdd;
  final bool defaultPreorder;
  final String defaultPreorderSlot;
  final bool isFavorite;
  final VoidCallback? onToggleFavorite;

  @override
  State<RestaurantMenuScreen> createState() => _RestaurantMenuScreenState();
}

class _RestaurantMenuScreenState extends State<RestaurantMenuScreen> {
  late bool _fav = widget.isFavorite;

  Future<void> _chooseProduct(
    BuildContext context,
    Map<String, dynamic> product,
    Map<String, dynamic> restaurant,
    int branchId,
  ) async {
    final catalogProduct = {
      ...product,
      'branchId': branchId,
      'restaurantId': restaurant['id'] ?? branchId,
      'kitchenName': '${restaurant['name'] ?? ''}',
    };
    final result = await showDialog<CartEntry>(
      context: context,
      builder: (_) => ProductChoicesDialog(
        product: catalogProduct,
        initialPreorder: widget.defaultPreorder,
        initialPreorderSlot: widget.defaultPreorderSlot,
      ),
    );
    if (result != null) {
      await widget.onAdd(result);
    }
  }

  @override
  Widget build(BuildContext context) {
    final restaurant = Map<String, dynamic>.from(
      widget.menu['restaurant'] as Map,
    );
    final branch = Map<String, dynamic>.from(widget.menu['branch'] as Map);
    final categories = (widget.menu['categories'] as List? ?? const [])
        .map((item) => Map<String, dynamic>.from(item as Map))
        .toList();
    final uncategorized =
        (widget.menu['uncategorizedProducts'] as List? ?? const [])
            .map((item) => Map<String, dynamic>.from(item as Map))
            .toList();
    final offers = (widget.menu['offers'] as List? ?? const [])
        .map((item) => Map<String, dynamic>.from(item as Map))
        .toList();
    final meta = zaadEnrichStoreMeta({
      ...restaurant,
      'branchName': branch['name'],
      'city': branch['city'],
      'preparationTimeMinutes': branch['preparationTimeMinutes'],
    });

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
                                    child: Text(
                                      meta.badge,
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 10,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    '${restaurant['name']}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 16.5,
                                      fontWeight: FontWeight.w900,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            InkWell(
                              borderRadius: BorderRadius.circular(14),
                              onTap: () {
                                setState(() => _fav = !_fav);
                                widget.onToggleFavorite?.call();
                              },
                              child: Container(
                                width: 40,
                                height: 40,
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.16),
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.28),
                                  ),
                                ),
                                child: Icon(
                                  _fav
                                      ? Icons.favorite_rounded
                                      : Icons.favorite_border_rounded,
                                  color: _fav
                                      ? Colors.red.shade300
                                      : Colors.white,
                                  size: 18,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Text(
                          '${branch['name']} • ${branch['city']} • ${meta.specialty}',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.92),
                            fontSize: 11,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          children: [
                            _heroChip(
                              Icons.star_rounded,
                              '${meta.rating} (${meta.reviews})',
                              iconColor: const Color(0xFFFCD34D),
                            ),
                            _heroChip(
                              null,
                              'متوسط الفرد: ${formatJOD(meta.avgPerPerson)}',
                            ),
                            _heroChip(
                              Icons.schedule_rounded,
                              branch['isOpen'] == true
                                  ? meta.prepTime
                                  : 'مغلق حاليًا',
                              iconColor: ZaadColors.goldLight,
                            ),
                          ],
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
                32,
              ),
              children: [
                GlassContainer(
                  borderRadius: 24,
                  padding: const EdgeInsets.all(16),
                  margin: const EdgeInsets.only(bottom: 14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(
                            Icons.verified_user_rounded,
                            size: 16,
                            color: ZaadColors.olive,
                          ),
                          const SizedBox(width: 6),
                          const Expanded(
                            child: Text(
                              'قصة المطبخ ومعايير النظافة',
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 12.5,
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
                              color: ZaadColors.olive.withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: const Text(
                              'مطبخ مرخص',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w800,
                                color: ZaadColors.olive,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(
                        meta.story,
                        style: const TextStyle(
                          fontSize: 11.5,
                          height: 1.5,
                          color: Color(0xFF57534E),
                        ),
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          for (final tag in meta.hygieneTags)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 5,
                              ),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.88),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: Colors.white),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(
                                    Icons.check_rounded,
                                    size: 12,
                                    color: ZaadColors.olive,
                                  ),
                                  const SizedBox(width: 4),
                                  Text(
                                    tag,
                                    style: const TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w800,
                                      color: ZaadColors.brown,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                for (final offer in offers)
                  GlassContainer(
                    borderRadius: 20,
                    padding: const EdgeInsets.all(14),
                    margin: const EdgeInsets.only(bottom: 12),
                    tintColor: ZaadColors.goldLight.withValues(alpha: 0.85),
                    child: Row(
                      children: [
                        const Icon(
                          Icons.local_offer_rounded,
                          color: ZaadColors.brown,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '${offer['title']}',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                  color: ZaadColors.brown,
                                ),
                              ),
                              Text(
                                '${offer['description'] ?? 'عرض متاح عند إتمام الطلب'}',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  color: ZaadColors.brownSoft,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                const Text(
                  'قائمة وجبات المطبخ',
                  style: TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 14,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(height: 10),
                for (final category in categories) ...[
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8, top: 6),
                    child: Text(
                      '${category['name']}',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 13.5,
                        color: ZaadColors.brownDark,
                      ),
                    ),
                  ),
                  ZaadResponsiveGrid(
                    mobileCols: 1,
                    tabletCols: 2,
                    desktopCols: 3,
                    children: [
                      for (final raw
                          in (category['products'] as List? ?? const [])) ...[
                        () {
                          final product = Map<String, dynamic>.from(raw as Map);
                          return _ProductTile(
                            product: product,
                            prepLabel: meta.prepTime,
                            margin: EdgeInsets.zero,
                            onAdd: () => _chooseProduct(
                              context,
                              product,
                              restaurant,
                              _id(branch['id']),
                            ),
                          );
                        }(),
                      ],
                    ],
                  ),
                ],
                if (uncategorized.isNotEmpty)
                  ZaadResponsiveGrid(
                    mobileCols: 1,
                    tabletCols: 2,
                    desktopCols: 3,
                    children: [
                      for (final product in uncategorized)
                        _ProductTile(
                          product: product,
                          prepLabel: meta.prepTime,
                          margin: EdgeInsets.zero,
                          onAdd: () => _chooseProduct(
                            context,
                            product,
                            restaurant,
                            _id(branch['id']),
                          ),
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

  Widget _heroChip(IconData? icon, String text, {Color? iconColor}) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.white.withValues(alpha: 0.25)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13, color: iconColor ?? Colors.white),
            const SizedBox(width: 4),
          ],
          Text(
            text,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 11,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

class _ProductTile extends StatelessWidget {
  const _ProductTile({
    required this.product,
    required this.onAdd,
    this.prepLabel = '45 دقيقة',
    this.margin,
  });

  final Map<String, dynamic> product;
  final VoidCallback onAdd;
  final String prepLabel;
  final EdgeInsetsGeometry? margin;

  @override
  Widget build(BuildContext context) {
    return GlassContainer(
      borderRadius: 24,
      padding: const EdgeInsets.all(14),
      margin: margin ?? const EdgeInsets.only(bottom: 12),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onAdd,
        child: Row(
          children: [
            ZaadDishThumbnail(
              imageUrl: product['imageUrl']?.toString(),
              size: 74,
              borderRadius: 16,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${product['name']}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 13.5,
                            color: ZaadColors.brown,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.9),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: Colors.white),
                        ),
                        child: Text(
                          formatJOD(_number(product['price'])),
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 11.5,
                            color: ZaadColors.brown,
                          ),
                        ),
                      ),
                    ],
                  ),
                  if (_cleanProductDesc(product['description']).isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      _cleanProductDesc(product['description']),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 11,
                        color: Color(0xFF78716C),
                      ),
                    ),
                  ],
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Icon(
                        Icons.schedule_rounded,
                        size: 12,
                        color: ZaadColors.brownSoft,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        prepLabel,
                        style: const TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w600,
                          color: ZaadColors.brownSoft,
                        ),
                      ),
                      const Spacer(),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 5,
                        ),
                        decoration: BoxDecoration(
                          color: ZaadColors.brown,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Text(
                          'أضف للسلة',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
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
      ),
    );
  }
}

class ProductChoicesDialog extends StatefulWidget {
  const ProductChoicesDialog({
    required this.product,
    this.initialPreorder = false,
    this.initialPreorderSlot = '',
    super.key,
  });

  final Map<String, dynamic> product;
  final bool initialPreorder;
  final String initialPreorderSlot;

  @override
  State<ProductChoicesDialog> createState() => _ProductChoicesDialogState();
}

class _ProductChoicesDialogState extends State<ProductChoicesDialog> {
  final Map<int, int> _singleOptions = {};
  final Set<int> _multipleOptions = {};
  final Set<int> _addons = {};
  final Set<String> _removedIngredients = {};
  final _instructionsController = TextEditingController();
  late bool _isPreorder = widget.initialPreorder;
  late String _preorderSlot = widget.initialPreorderSlot.trim().isNotEmpty
      ? widget.initialPreorderSlot
      : zaadDefaultPreorderLabel();
  int _qty = 1;

  static const _removablePresets = [
    'بدون مكسرات',
    'بدون بصل',
    'زيادة جميد',
    'دون بهارات حارة',
  ];

  @override
  void dispose() {
    _instructionsController.dispose();
    super.dispose();
  }

  double _computeUnitPrice() {
    var unit = _number(widget.product['price']);
    final optionGroups = (widget.product['options'] as List? ?? const [])
        .map((group) => Map<String, dynamic>.from(group as Map))
        .toList();
    for (final g in optionGroups) {
      final gid = _id(g['groupId']);
      final selectedSingle = _singleOptions[gid];
      for (final rawOpt in (g['options'] as List? ?? const [])) {
        final opt = Map<String, dynamic>.from(rawOpt as Map);
        final oid = _id(opt['id']);
        if (oid == selectedSingle || _multipleOptions.contains(oid)) {
          unit += _number(opt['priceDelta'] ?? 0);
        }
      }
    }
    final addonGroups = (widget.product['addonGroups'] as List? ?? const [])
        .map((group) => Map<String, dynamic>.from(group as Map))
        .toList();
    for (final g in addonGroups) {
      for (final rawAddon in (g['addons'] as List? ?? const [])) {
        final addon = Map<String, dynamic>.from(rawAddon as Map);
        if (_addons.contains(_id(addon['id']))) {
          unit += _number(addon['priceDelta'] ?? addon['price'] ?? 0);
        }
      }
    }
    return unit;
  }

  Widget _multipleOptionTile(Map<String, dynamic> option) {
    final optionId = _id(option['id']);
    return CheckboxListTile(
      value: _multipleOptions.contains(optionId),
      onChanged: (selected) => setState(() {
        if (selected == true) {
          _multipleOptions.add(optionId);
        } else {
          _multipleOptions.remove(optionId);
        }
      }),
      title: Text('${option['name']}'),
      secondary: Text('+${_price(option['priceDelta'] ?? 0)}'),
      contentPadding: EdgeInsets.zero,
      controlAffinity: ListTileControlAffinity.leading,
    );
  }

  @override
  Widget build(BuildContext context) {
    final optionGroups = (widget.product['options'] as List? ?? const [])
        .map((group) => Map<String, dynamic>.from(group as Map))
        .toList();
    final addonGroups = (widget.product['addonGroups'] as List? ?? const [])
        .map((group) => Map<String, dynamic>.from(group as Map))
        .toList();
    final unitPrice = _computeUnitPrice();
    final total = unitPrice * _qty;

    return AlertDialog(
      backgroundColor: ZaadColors.cream,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
      contentPadding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
      title: Row(
        children: [
          ZaadDishThumbnail(
            imageUrl: widget.product['imageUrl']?.toString(),
            size: 52,
            borderRadius: 14,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if ('${widget.product['kitchenName'] ?? ''}'.isNotEmpty)
                  Text(
                    '${widget.product['kitchenName']}',
                    style: const TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                      color: ZaadColors.brownSoft,
                    ),
                  ),
                Text(
                  '${widget.product['name']}',
                  style: const TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 15,
                    color: ZaadColors.brown,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
      content: SizedBox(
        width: 400,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (_cleanProductDesc(widget.product['description']).isNotEmpty) ...[
                Text(
                  _cleanProductDesc(widget.product['description']),
                  style: const TextStyle(
                    fontSize: 11.5,
                    color: Color(0xFF57534E),
                  ),
                ),
                const SizedBox(height: 10),
              ],
              for (final group in optionGroups) ...[
                Padding(
                  padding: const EdgeInsets.only(bottom: 6, top: 4),
                  child: Text(
                    '${group['name']}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 12.5,
                      color: ZaadColors.brown,
                    ),
                  ),
                ),
                if (group['selectionType'] == 'single')
                  InputDecorator(
                    decoration: InputDecoration(
                      labelText: 'اختر ${group['name']}',
                      filled: true,
                      fillColor: Colors.white,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(16),
                      ),
                    ),
                    child: DropdownButtonHideUnderline(
                      child: DropdownButton<int>(
                        value: _singleOptions[_id(group['groupId'])],
                        isExpanded: true,
                        hint: const Text('اختر خيارًا'),
                        items: (group['options'] as List? ?? const []).map((
                          rawOption,
                        ) {
                          final option = Map<String, dynamic>.from(
                            rawOption as Map,
                          );
                          return DropdownMenuItem<int>(
                            value: _id(option['id']),
                            child: Text(
                              '${option['name']} (+${_price(option['priceDelta'] ?? 0)})',
                            ),
                          );
                        }).toList(),
                        onChanged: (value) => setState(() {
                          if (value != null) {
                            _singleOptions[_id(group['groupId'])] = value;
                          }
                        }),
                      ),
                    ),
                  )
                else
                  ...(group['options'] as List? ?? const []).map((rawOption) {
                    final option = Map<String, dynamic>.from(rawOption as Map);
                    return _multipleOptionTile(option);
                  }),
              ],
              for (final group in addonGroups) ...[
                Padding(
                  padding: const EdgeInsets.only(bottom: 6, top: 8),
                  child: Text(
                    '${group['name']}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 12.5,
                      color: ZaadColors.brown,
                    ),
                  ),
                ),
                ...(group['addons'] as List? ?? const []).map((rawAddon) {
                  final addon = Map<String, dynamic>.from(rawAddon as Map);
                  final id = _id(addon['id']);
                  return _ChoiceTile(
                    choice: addon,
                    selected: _addons.contains(id),
                    onChanged: (selected) {
                      setState(
                        () => selected ? _addons.add(id) : _addons.remove(id),
                      );
                    },
                  );
                }),
              ],
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.78),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.white),
                ),
                child: Column(
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: ChoiceChip(
                            selected: !_isPreorder,
                            selectedColor: ZaadColors.brown,
                            label: Center(
                              child: Text(
                                'اطلب الآن',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: !_isPreorder
                                      ? Colors.white
                                      : ZaadColors.brown,
                                ),
                              ),
                            ),
                            onSelected: (_) =>
                                setState(() => _isPreorder = false),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: ChoiceChip(
                            selected: _isPreorder,
                            selectedColor: ZaadColors.brown,
                            label: Center(
                              child: Text(
                                'طلب مسبق (عزيمة)',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: _isPreorder
                                      ? Colors.white
                                      : ZaadColors.brown,
                                ),
                              ),
                            ),
                            onSelected: (_) =>
                                setState(() => _isPreorder = true),
                          ),
                        ),
                      ],
                    ),
                    if (_isPreorder) ...[
                      const SizedBox(height: 8),
                      ZaadGlassDateTimeField(
                        value: _preorderSlot,
                        onChanged: (v) => setState(() => _preorderSlot = v),
                        label: 'موعد التسليم المطلوب',
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final ing in _removablePresets)
                    FilterChip(
                      selected: _removedIngredients.contains(ing),
                      selectedColor: ZaadColors.goldLight,
                      label: Text(ing, style: const TextStyle(fontSize: 11)),
                      onSelected: (val) => setState(() {
                        if (val) {
                          _removedIngredients.add(ing);
                        } else {
                          _removedIngredients.remove(ing);
                        }
                      }),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _instructionsController,
                maxLength: 300,
                decoration: InputDecoration(
                  labelText: 'ملاحظات لست البيت (اختياري)',
                  hintText: 'مثال: زيادة جميد، بدون مكسرات...',
                  filled: true,
                  fillColor: Colors.white,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
      actions: [
        Row(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    constraints: const BoxConstraints(),
                    padding: const EdgeInsets.all(6),
                    onPressed: () =>
                        setState(() => _qty = (_qty - 1).clamp(1, 99)),
                    icon: const Icon(Icons.remove, size: 16),
                  ),
                  Text(
                    '$_qty',
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      color: ZaadColors.brown,
                    ),
                  ),
                  IconButton(
                    constraints: const BoxConstraints(),
                    padding: const EdgeInsets.all(6),
                    onPressed: () => setState(() => _qty++),
                    icon: const Icon(Icons.add, size: 16),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('رجوع'),
            ),
            const SizedBox(width: 4),
            Expanded(
              child: FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: ZaadColors.brown,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                ),
                onPressed: () {
                  final parts = <String>[
                    if (_removedIngredients.isNotEmpty)
                      _removedIngredients.join('، '),
                    if (_instructionsController.text.trim().isNotEmpty)
                      _instructionsController.text.trim(),
                  ];
                  Navigator.pop(
                    context,
                    CartEntry(
                      product: widget.product,
                      optionIds: [..._singleOptions.values, ..._multipleOptions],
                      addonIds: _addons.toList(),
                      quantity: _qty,
                      specialInstructions: parts.join(' • '),
                      isPreorder: _isPreorder,
                      preorderTime: _isPreorder ? _preorderSlot : '',
                      kitchenId: _id(
                        widget.product['restaurantId'] ??
                            widget.product['branchId'] ??
                            1,
                      ),
                      kitchenName: '${widget.product['kitchenName'] ?? ''}',
                      unitPriceOverride: unitPrice,
                    ),
                  );
                },
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Text(
                      'أضف للسلة',
                      style: TextStyle(fontWeight: FontWeight.w800),
                    ),
                    if (total > 0)
                      Text(
                        formatJOD(total),
                        style: const TextStyle(fontSize: 10),
                      ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _ChoiceTile extends StatelessWidget {
  const _ChoiceTile({
    required this.choice,
    required this.selected,
    required this.onChanged,
  });

  final Map<String, dynamic> choice;
  final bool selected;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final price = choice['priceDelta'] ?? choice['price'] ?? 0;
    return CheckboxListTile(
      value: selected,
      onChanged: (value) => onChanged(value == true),
      title: Text('${choice['name']}'),
      secondary: Text('+${_price(price)}'),
      contentPadding: EdgeInsets.zero,
      controlAffinity: ListTileControlAffinity.leading,
    );
  }
}

/// Embedded HTML-faithful Cart + Checkout tab (and reused by CartScreen)
class CartCheckoutPanel extends StatefulWidget {
  const CartCheckoutPanel({
    required this.api,
    required this.entries,
    required this.location,
    required this.isPickup,
    required this.isPreorder,
    required this.preorderSlot,
    required this.user,
    required this.onChangeQuantity,
    required this.onRemoveItem,
    required this.onPickLocation,
    required this.onModifyTimingTap,
    required this.onBrowseKitchensTap,
    required this.onOrderPlaced,
    super.key,
  });

  final AuthApi api;
  final List<CartEntry> entries;
  final AmmanMapLocationSelection location;
  final bool isPickup;
  final bool isPreorder;
  final String preorderSlot;
  final Map<String, dynamic>? user;
  final void Function(int index, int delta) onChangeQuantity;
  final void Function(int index) onRemoveItem;
  final ValueChanged<AmmanMapLocationSelection> onPickLocation;
  final VoidCallback onModifyTimingTap;
  final VoidCallback onBrowseKitchensTap;
  final VoidCallback onOrderPlaced;

  @override
  State<CartCheckoutPanel> createState() => _CartCheckoutPanelState();
}

class _CartCheckoutPanelState extends State<CartCheckoutPanel> {
  final _couponController = TextEditingController();
  final _notesController = TextEditingController();
  final _partialVisaController = TextEditingController();

  String _paymentMethod = 'COD'; // COD | ONLINE
  bool _preorderFullVisa = false;
  String _remainingPayMethod = 'CASH'; // CASH | VISA
  bool _working = false;
  String? _error;

  @override
  void dispose() {
    _couponController.dispose();
    _notesController.dispose();
    _partialVisaController.dispose();
    super.dispose();
  }

  double get _subtotal => double.parse(
    widget.entries
        .fold<double>(0, (s, e) => s + (e.effectiveUnitPrice * e.quantity))
        .toStringAsFixed(3),
  );
  double get _deliveryFee => widget.isPickup ? 0.000 : 1.500;
  double get _grandTotal =>
      double.parse((_subtotal + _deliveryFee).toStringAsFixed(3));
  double get _minDeposit =>
      double.parse((_grandTotal * 0.20).toStringAsFixed(3));

  bool get _hasPreorder =>
      widget.isPreorder || widget.entries.any((e) => e.isPreorder);

  double get _enteredDeposit {
    if (!_hasPreorder) return 0.0;
    if (_preorderFullVisa) return _grandTotal;
    final parsed = double.tryParse(_partialVisaController.text.trim());
    return parsed ?? _minDeposit;
  }

  Future<int> _resolveBackendAddressId() async {
    final existing = _readList(await widget.api.get('/addresses'));
    if (widget.location.savedAddressId != null) {
      final hit = existing.any(
        (a) => _id(a['id']) == widget.location.savedAddressId,
      );
      if (hit) return widget.location.savedAddressId!;
    }
    if (existing.isNotEmpty) {
      final exact = existing.where(
        (a) =>
            '${a['city']}'.contains(widget.location.area) &&
            '${a['addressLine']}'.isNotEmpty,
      );
      if (exact.isNotEmpty) return _id(exact.first['id']);
      return _id(existing.first['id']);
    }
    final created = _readObject(
      await widget.api.post(
        '/addresses',
        body: {
          'label': widget.location.tag,
          'recipientName': '${widget.user?['fullName'] ?? 'عميل زاد'}',
          'recipientPhone': '${widget.user?['phone'] ?? '+962791111111'}',
          'addressLine': widget.location.street,
          'city': widget.location.area,
          'latitude': widget.location.latitude,
          'longitude': widget.location.longitude,
          'isDefault': true,
        },
      ),
    );
    return _id(created['id']);
  }

  Future<void> _openMap() async {
    List<Map<String, dynamic>> addresses = [];
    try {
      addresses = _readList(await widget.api.get('/addresses'));
    } catch (_) {}
    if (!mounted) return;
    final picked = await showModalBottomSheet<AmmanMapLocationSelection>(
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
          bottom: MediaQuery.of(context).viewInsets.bottom + 10,
        ),
        child: AmmanInteractiveMapSheet(
          initialLocation: widget.location,
          savedAddresses: addresses,
        ),
      ),
    );
    if (picked != null && mounted) {
      widget.onPickLocation(picked);
      showZaadSnack(context, 'تم اعتماد عنوان التوصيل بنجاح');
    }
  }

  Future<void> _submitOrder() async {
    if (_working || widget.entries.isEmpty) return;

    final hasPre = _hasPreorder;
    final deposit = _enteredDeposit;
    if (hasPre && !_preorderFullVisa) {
      if (deposit < _minDeposit || deposit > _grandTotal) {
        setState(
          () => _error =
              'الحد الأدنى للدفع الجزئي بالفيزا هو 20% (${formatJOD(_minDeposit)})',
        );
        return;
      }
    }

    setState(() {
      _working = true;
      _error = null;
    });

    if (hasPre || _paymentMethod == 'ONLINE') {
      final charge = hasPre ? deposit : _grandTotal;
      final paid = await showModalBottomSheet<bool>(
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
            bottom: MediaQuery.of(context).viewInsets.bottom + 10,
          ),
          child: VisaPaymentSheet(
            chargeAmount: charge,
            cardHolder: '${widget.user?['fullName'] ?? 'SARA AL-AJLOUNI'}',
          ),
        ),
      );
      if (paid != true) {
        if (mounted) setState(() => _working = false);
        return;
      }
    }

    try {
      final addressId = await _resolveBackendAddressId();
      final branchId = widget.entries.first.branchId;
      final preorderMatches = widget.entries.where((e) => e.isPreorder);
      final slot = preorderMatches.isNotEmpty
          ? preorderMatches.first.preorderTime
          : widget.preorderSlot;
      final effectiveSlot = slot.isNotEmpty ? slot : widget.preorderSlot;
      final remaining = double.parse(
        (_grandTotal - deposit).clamp(0, _grandTotal).toStringAsFixed(3),
      );
      final remMethodLabel = _remainingPayMethod == 'CASH'
          ? 'كاش عند الاستلام'
          : 'فيزا عند الاستلام';

      final notesParts = <String>[
        if (widget.isPickup) 'استلام من المطبخ',
        if (hasPre)
          '[طلب مسبق: $effectiveSlot | مدفوع Visa: ${deposit.toStringAsFixed(3)} JOD | المتبقي عند الاستلام ($remMethodLabel): ${remaining.toStringAsFixed(3)} JOD]',
        if (_notesController.text.trim().isNotEmpty)
          _notesController.text.trim(),
      ];

      final body = <String, Object?>{
        'branchId': branchId,
        'addressId': addressId,
        'items': widget.entries.map((e) => e.toJson()).toList(),
        if (_couponController.text.trim().isNotEmpty)
          'couponCode': _couponController.text.trim(),
        if (notesParts.isNotEmpty) 'orderNotes': notesParts.join(' • '),
      };

      final order = _readObject(await widget.api.post('/orders', body: body));
      if (!mounted) return;
      showZaadSnack(
        context,
        hasPre
            ? 'تم سداد (${formatJOD(deposit)}) بالفيزا وتأكيد حجزك رقم #${order['id']}'
            : 'تم إنشاء الطلب رقم #${order['id']} بنجاح!',
      );
      widget.onOrderPlaced();
    } catch (error) {
      if (!mounted) return;
      setState(
        () => _error = error.toString().replaceFirst('FormatException: ', ''),
      );
    } finally {
      if (mounted) setState(() => _working = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final hasPre = _hasPreorder;
    if (hasPre && _partialVisaController.text.trim().isEmpty) {
      _partialVisaController.text = _minDeposit.toStringAsFixed(3);
    }
    final deposit = _enteredDeposit;
    final remaining = double.parse(
      (_grandTotal - deposit).clamp(0, _grandTotal).toStringAsFixed(3),
    );
    final pct = _grandTotal > 0 ? ((deposit / _grandTotal) * 100).round() : 20;
    final remMethodText = _remainingPayMethod == 'CASH'
        ? 'كاش عند الاستلام'
        : 'فيزا عند الاستلام';
    final preorderMatches = widget.entries.where((e) => e.isPreorder);
    final effectiveSlot = preorderMatches.isNotEmpty
        ? preorderMatches.first.preorderTime
        : widget.preorderSlot;

    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);

    return ListView(
      padding: EdgeInsets.fromLTRB(hPad, 18, hPad, 130),
      children: [
        const SafeArea(bottom: false, child: SizedBox.shrink()),
        Row(
          children: [
            const Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'سلة المشتريات',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w900,
                      color: ZaadColors.brown,
                    ),
                  ),
                  Text(
                    'راجع وجباتك وأكمل طلبك',
                    style: TextStyle(
                      fontSize: 12,
                      color: ZaadColors.brownSoft,
                    ),
                  ),
                ],
              ),
            ),
            InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: widget.onBrowseKitchensTap,
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 7,
                ),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.85),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Colors.white),
                ),
                child: const Text(
                  '+ إضافة وجبات',
                  style: TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w800,
                    color: ZaadColors.brown,
                  ),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        if (widget.entries.isEmpty)
          GlassContainer(
            borderRadius: 28,
            padding: const EdgeInsets.all(28),
            margin: const EdgeInsets.only(top: 18),
            child: Column(
              children: [
                Container(
                  width: 64,
                  height: 64,
                  decoration: BoxDecoration(
                    color: ZaadColors.goldLight,
                    borderRadius: BorderRadius.circular(22),
                  ),
                  child: const Icon(
                    Icons.shopping_bag_outlined,
                    size: 32,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(height: 12),
                const Text(
                  'السلة فارغة',
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 15,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'اختر مطبخاً بيتياً من الرئيسية وأضف وجباتك المفضلة',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 12, color: Color(0xFF78716C)),
                ),
                const SizedBox(height: 14),
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: ZaadColors.brown,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                  onPressed: widget.onBrowseKitchensTap,
                  child: const Text('تصفح المطابخ البيتية'),
                ),
              ],
            ),
          )
        else
          LayoutBuilder(
            builder: (context, constraints) {
              final cartAndDeliveryColumn = Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var i = 0; i < widget.entries.length; i++)
                    _buildCartItemCard(widget.entries[i], i),
          GlassContainer(
            borderRadius: 24,
            padding: const EdgeInsets.all(14),
            margin: const EdgeInsets.only(bottom: 12),
            child: Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: ZaadColors.goldLight,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Icon(
                    widget.isPickup
                        ? Icons.storefront_rounded
                        : Icons.location_on_rounded,
                    color: ZaadColors.brown,
                    size: 20,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        widget.isPickup
                            ? 'موقع الاستلام من المطبخ'
                            : 'عنوان التوصيل',
                        style: const TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w800,
                          color: ZaadColors.brownSoft,
                        ),
                      ),
                      Text(
                        widget.isPickup
                            ? '${widget.entries.first.kitchenName} - عمّان'
                            : '${widget.location.area} (${widget.location.street})',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                          color: ZaadColors.brown,
                        ),
                      ),
                    ],
                  ),
                ),
                if (!widget.isPickup)
                  TextButton(onPressed: _openMap, child: const Text('تغيير')),
              ],
            ),
          ),
          GlassContainer(
            borderRadius: 24,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            margin: const EdgeInsets.only(bottom: 12),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: ZaadColors.brown,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    widget.isPickup ? 'استلام من المطبخ' : 'توصيل لباب البيت',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Flexible(
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: ZaadColors.goldLight,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      hasPre
                          ? 'مسبق (${effectiveSlot.isNotEmpty ? effectiveSlot : widget.preorderSlot})'
                          : 'فوري',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: ZaadColors.brown,
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
                TextButton(
                  onPressed: widget.onModifyTimingTap,
                  child: const Text('تعديل', style: TextStyle(fontSize: 11)),
                ),
              ],
            ),
          ),
                ],
              );
              final paymentAndSummaryColumn = Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  GlassContainer(
                    borderRadius: 24,
                    padding: const EdgeInsets.all(14),
                    margin: const EdgeInsets.only(bottom: 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Wrap(
                          alignment: WrapAlignment.spaceBetween,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 8,
                          runSpacing: 6,
                          children: [
                            const Text(
                              'طريقة الدفع',
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 12.5,
                                color: ZaadColors.brown,
                              ),
                            ),
                            if (hasPre)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 2,
                                ),
                                decoration: BoxDecoration(
                                  color: ZaadColors.goldLight,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: const Text(
                                  'فيزا (Visa) للحجز',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: ZaadColors.brownDark,
                                  ),
                                ),
                              ),
                          ],
                        ),
                const SizedBox(height: 10),
                if (!hasPre)
                  Row(
                    children: [
                      Expanded(
                        child: _paymentChip(
                          label: 'عند الاستلام',
                          icon: Icons.payments_outlined,
                          selected: _paymentMethod == 'COD',
                          onTap: () => setState(() => _paymentMethod = 'COD'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _paymentChip(
                          label: 'بطاقة فيزا (Visa)',
                          icon: Icons.credit_card_rounded,
                          selected: _paymentMethod == 'ONLINE',
                          onTap: () =>
                              setState(() => _paymentMethod = 'ONLINE'),
                        ),
                      ),
                    ],
                  )
                else ...[
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: ZaadColors.goldLight.withValues(alpha: 0.75),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: const Text(
                      'لتأكيد الطلب المسبق، يُدفع عبر فيزا (Visa) إما المبلغ كاملاً أو دفعة جزئية (حد أدنى 20%).',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: ZaadColors.brown,
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: _preorderModeCard(
                          title: 'دفع جزئي (فيزا)',
                          subtitle: 'حد أدنى 20%',
                          selected: !_preorderFullVisa,
                          onTap: () =>
                              setState(() => _preorderFullVisa = false),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _preorderModeCard(
                          title: 'دفع كامل (فيزا)',
                          subtitle: '100% مقدماً',
                          selected: _preorderFullVisa,
                          onTap: () => setState(() => _preorderFullVisa = true),
                        ),
                      ),
                    ],
                  ),
                  if (!_preorderFullVisa) ...[
                    const SizedBox(height: 10),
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
                                  'مبلغ الدفعة الآن بالفيزا (د.أ)',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                    color: ZaadColors.brown,
                                  ),
                                ),
                              ),
                              Text(
                                'الحد الأدنى: ${formatJOD(_minDeposit)}',
                                style: const TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                  color: ZaadColors.brownSoft,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          TextField(
                            controller: _partialVisaController,
                            keyboardType: const TextInputType.numberWithOptions(
                              decimal: true,
                            ),
                            onChanged: (_) => setState(() => _error = null),
                            decoration: InputDecoration(
                              suffixText: 'د.أ',
                              filled: true,
                              fillColor: ZaadColors.cream,
                              contentPadding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 10,
                              ),
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),
                          const Text(
                            'طريقة دفع المبلغ المتبقي عند الاستلام:',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: ZaadColors.brown,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              Expanded(
                                child: _paymentChip(
                                  label: 'كاش عند الاستلام',
                                  icon: Icons.payments_outlined,
                                  selected: _remainingPayMethod == 'CASH',
                                  onTap: () => setState(
                                    () => _remainingPayMethod = 'CASH',
                                  ),
                                ),
                              ),
                              const SizedBox(width: 6),
                              Expanded(
                                child: _paymentChip(
                                  label: 'فيزا عند الاستلام',
                                  icon: Icons.credit_card_rounded,
                                  selected: _remainingPayMethod == 'VISA',
                                  onTap: () => setState(
                                    () => _remainingPayMethod = 'VISA',
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ],
            ),
          ),
          GlassContainer(
            borderRadius: 24,
            padding: const EdgeInsets.all(14),
            margin: const EdgeInsets.only(bottom: 12),
            child: Column(
              children: [
                TextField(
                  controller: _couponController,
                  decoration: InputDecoration(
                    labelText: 'كوبون خصم (اختياري - مثال: ZAAD10)',
                    prefixIcon: const Icon(Icons.discount_outlined, size: 18),
                    filled: true,
                    fillColor: Colors.white.withValues(alpha: 0.9),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _notesController,
                  decoration: InputDecoration(
                    labelText: 'ملاحظات إضافية للمطبخ أو الكابتن',
                    prefixIcon: const Icon(Icons.notes_rounded, size: 18),
                    filled: true,
                    fillColor: Colors.white.withValues(alpha: 0.9),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
              ],
            ),
          ),
          GlassContainer(
            borderRadius: 24,
            padding: const EdgeInsets.all(16),
            margin: const EdgeInsets.only(bottom: 12),
            child: Column(
              children: [
                _summaryRow('مجموع الوجبات', formatJOD(_subtotal)),
                const SizedBox(height: 6),
                _summaryRow(
                  widget.isPickup
                      ? 'رسوم الاستلام من المطبخ'
                      : 'رسوم التوصيل الساخن',
                  formatJOD(_deliveryFee),
                ),
                const Divider(height: 18),
                _summaryRow(
                  'الإجمالي الكلي',
                  formatJOD(_grandTotal),
                  bold: true,
                ),
                if (hasPre) ...[
                  const Divider(height: 18),
                  Row(
                    children: [
                      const Icon(
                        Icons.credit_card_rounded,
                        size: 14,
                        color: ZaadColors.gold,
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          _preorderFullVisa
                              ? 'المبلغ المدفوع كاملاً بالفيزا (100%)'
                              : 'الدفعة الجزئية بالفيزا ($pct%)',
                          style: const TextStyle(
                            fontSize: 12,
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
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          formatJOD(deposit),
                          style: const TextStyle(
                            fontWeight: FontWeight.w900,
                            fontSize: 12.5,
                            color: ZaadColors.brown,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  _summaryRow('المتبقي ($remMethodText)', formatJOD(remaining)),
                ],
              ],
            ),
          ),
          if (_error != null) ...[
            Text(
              _error!,
              textAlign: TextAlign.center,
              style: TextStyle(
                color: Theme.of(context).colorScheme.error,
                fontWeight: FontWeight.w700,
                fontSize: 12,
              ),
            ),
            const SizedBox(height: 8),
          ],
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: ZaadColors.brown,
              foregroundColor: Colors.white,
              minimumSize: const Size.fromHeight(52),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(18),
              ),
            ),
            onPressed: _working ? null : _submitOrder,
            icon: _working
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Icon(Icons.check_circle_rounded, size: 18),
            label: Text(
              hasPre
                  ? 'دفع (${formatJOD(deposit)}) بالفيزا وتأكيد الحجز'
                  : 'تأكيد وإرسال الطلب للمطبخ',
              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
            ),
          ),
                ],
              );
              if (constraints.maxWidth >= 920) {
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(flex: 6, child: cartAndDeliveryColumn),
                    const SizedBox(width: 20),
                    Expanded(flex: 5, child: paymentAndSummaryColumn),
                  ],
                );
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [cartAndDeliveryColumn, paymentAndSummaryColumn],
              );
            },
          ),
      ],
    );
  }

  Widget _buildCartItemCard(CartEntry item, int index) {
    return GlassContainer(
      borderRadius: 24,
      padding: const EdgeInsets.all(14),
      margin: const EdgeInsets.only(bottom: 10),
      child: Row(
        children: [
          ZaadDishThumbnail(
            imageUrl: item.product['imageUrl']?.toString(),
            size: 50,
            borderRadius: 14,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${item.quantity}× ${item.product['name']}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 12.5,
                    color: ZaadColors.brown,
                  ),
                ),
                Text(
                  item.kitchenName.isNotEmpty
                      ? item.kitchenName
                      : '${item.portionLabel} ',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 10.5,
                    color: ZaadColors.brownSoft,
                  ),
                ),
                if (item.isPreorder && item.preorderTime.isNotEmpty)
                  Container(
                    margin: const EdgeInsets.only(top: 4),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: ZaadColors.goldLight,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      'موعد: ${item.preorderTime}',
                      style: const TextStyle(
                        fontSize: 9.5,
                        fontWeight: FontWeight.w800,
                        color: ZaadColors.brown,
                      ),
                    ),
                  ),
                if (item.specialInstructions.isNotEmpty)
                  Text(
                    'ملاحظة: ${item.specialInstructions}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 10,
                      color: Color(0xFF78716C),
                    ),
                  ),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                formatJOD(item.effectiveUnitPrice * item.quantity),
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 12.5,
                  color: ZaadColors.brown,
                ),
              ),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    constraints: const BoxConstraints(),
                    padding: const EdgeInsets.all(4),
                    onPressed: () => widget.onChangeQuantity(index, -1),
                    icon: const Icon(
                      Icons.remove_circle_outline,
                      size: 16,
                      color: ZaadColors.brown,
                    ),
                  ),
                  IconButton(
                    constraints: const BoxConstraints(),
                    padding: const EdgeInsets.all(4),
                    onPressed: () => widget.onChangeQuantity(index, 1),
                    icon: const Icon(
                      Icons.add_circle_outline,
                      size: 16,
                      color: ZaadColors.brown,
                    ),
                  ),
                  InkWell(
                    onTap: () => widget.onRemoveItem(index),
                    child: const Text(
                      'حذف',
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                        color: Colors.red,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _paymentChip({
    required String label,
    required IconData icon,
    required bool selected,
    required VoidCallback onTap,
  }) {
    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
        decoration: BoxDecoration(
          color: selected ? Colors.white : Colors.white.withValues(alpha: 0.55),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: selected ? ZaadColors.brown : Colors.white,
            width: selected ? 1.8 : 1,
          ),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              icon,
              size: 15,
              color: selected ? ZaadColors.brown : ZaadColors.brownSoft,
            ),
            const SizedBox(width: 5),
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  color: selected ? ZaadColors.brown : ZaadColors.brownSoft,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _preorderModeCard({
    required String title,
    required String subtitle,
    required bool selected,
    required VoidCallback onTap,
  }) {
    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: selected ? Colors.white : Colors.white.withValues(alpha: 0.55),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: selected ? ZaadColors.brown : Colors.white,
            width: selected ? 1.8 : 1,
          ),
        ),
        child: Column(
          children: [
            Text(
              title,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w800,
                color: selected ? ZaadColors.brown : ZaadColors.brownSoft,
              ),
            ),
            Text(
              subtitle,
              style: const TextStyle(
                fontSize: 9.5,
                color: ZaadColors.brownSoft,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _summaryRow(String label, String value, {bool bold = false}) {
    final style = TextStyle(
      fontSize: bold ? 14 : 12,
      fontWeight: bold ? FontWeight.w900 : FontWeight.w700,
      color: bold ? ZaadColors.brown : const Color(0xFF57534E),
    );
    return Row(
      children: [
        Expanded(child: Text(label, style: style)),
        Text(value, style: style),
      ],
    );
  }
}

/// Preserved standalone CartScreen for direct testability
class CartScreen extends StatefulWidget {
  const CartScreen({required this.api, required this.entries, super.key});

  final AuthApi api;
  final List<CartEntry> entries;

  @override
  State<CartScreen> createState() => _CartScreenState();
}

class _CartScreenState extends State<CartScreen> {
  late final List<CartEntry> _entries = List.of(widget.entries);
  AmmanMapLocationSelection _location = const AmmanMapLocationSelection(
    area: 'عمّان - خلدا',
    street: 'شارع وصفي التل، مجمع 42',
    tag: 'المنزل',
    latitude: 31.9963,
    longitude: 35.8458,
  );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: ZaadColors.shellBg,
      appBar: AppBar(title: const Text('سلة التسوق')),
      body: CartCheckoutPanel(
        api: widget.api,
        entries: _entries,
        location: _location,
        isPickup: false,
        isPreorder: false,
        preorderSlot: zaadDefaultPreorderLabel(),
        user: null,
        onChangeQuantity: (idx, delta) => setState(() {
          final next = _entries[idx].quantity + delta;
          if (next <= 0) {
            _entries.removeAt(idx);
          } else {
            _entries[idx] = _entries[idx].copyWith(quantity: next);
          }
        }),
        onRemoveItem: (idx) => setState(() => _entries.removeAt(idx)),
        onPickLocation: (loc) => setState(() => _location = loc),
        onModifyTimingTap: () => Navigator.pop(context),
        onBrowseKitchensTap: () => Navigator.pop(context),
        onOrderPlaced: () => Navigator.pop(context, true),
      ),
    );
  }
}

class OrderHistoryScreen extends StatefulWidget {
  const OrderHistoryScreen({
    required this.api,
    this.externalOrders,
    this.onRefreshOrders,
    this.onReorderToCart,
    super.key,
  });

  final AuthApi api;
  final List<Map<String, dynamic>>? externalOrders;
  final Future<void> Function()? onRefreshOrders;
  final Future<void> Function(List<CartEntry> entries, int orderId)?
      onReorderToCart;

  @override
  State<OrderHistoryScreen> createState() => _OrderHistoryScreenState();
}

class _OrderHistoryScreenState extends State<OrderHistoryScreen> {
  List<Map<String, dynamic>> _orders = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.externalOrders != null) {
      _orders = widget.externalOrders!;
      _loading = false;
    } else {
      _load();
    }
  }

  Future<void> _load() async {
    if (widget.onRefreshOrders != null) {
      await widget.onRefreshOrders!();
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final orders = _readList(await widget.api.get('/orders'));
      if (mounted) {
        setState(() {
          _orders = orders;
          _loading = false;
        });
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error.toString().replaceFirst('FormatException: ', '');
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final orders = widget.externalOrders ?? _orders;
    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: EdgeInsets.fromLTRB(hPad, 18, hPad, 140),
        children: [
          const SafeArea(bottom: false, child: SizedBox.shrink()),
          Row(
            children: [
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'طلباتي وحالة التحضير',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w900,
                        color: ZaadColors.brown,
                      ),
                    ),
                    Text(
                      'تابع طلباتك الحالية والمجدولة للعزائم',
                      style: TextStyle(
                        fontSize: 12,
                        color: ZaadColors.brownSoft,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                onPressed: _load,
                icon: const Icon(Icons.refresh_rounded, color: ZaadColors.brown),
              ),
            ],
          ),
          const SizedBox(height: 14),
          if (_loading)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_error != null)
            GlassContainer(
              padding: const EdgeInsets.all(20),
              child: Center(child: Text(_error!)),
            )
          else if (orders.isEmpty)
            GlassContainer(
              borderRadius: 26,
              padding: const EdgeInsets.all(28),
              child: const Column(
                children: [
                  CircleAvatar(
                    radius: 26,
                    backgroundColor: ZaadColors.goldLight,
                    child: Icon(
                      Icons.access_time_rounded,
                      color: ZaadColors.brown,
                      size: 28,
                    ),
                  ),
                  SizedBox(height: 12),
                  Text(
                    'لا توجد طلبات نشطة حالياً',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: ZaadColors.brown,
                    ),
                  ),
                  SizedBox(height: 4),
                  Text(
                    'اطلب وجبتك البيتية الأولى وتابع مراحل تحضيرها هنا',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 12, color: Color(0xFF78716C)),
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
                for (final order in orders)
                  GlassContainer(
                    borderRadius: 24,
                    padding: const EdgeInsets.all(15),
                    margin: EdgeInsets.zero,
                    child: InkWell(
                      borderRadius: BorderRadius.circular(18),
                      onTap: () async {
                        await Navigator.of(context).push<void>(
                          MaterialPageRoute<void>(
                            builder: (_) => OrderDetailsScreen(
                              api: widget.api,
                              orderId: _id(order['id']),
                              onReorderToCart: widget.onReorderToCart,
                            ),
                          ),
                        );
                        if (mounted) _load();
                      },
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Text(
                                '#${order['id']}',
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: ZaadColors.brownSoft,
                                ),
                              ),
                              const SizedBox(width: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 2,
                                ),
                                decoration: BoxDecoration(
                                  color: ZaadColors.goldLight,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  '${order['orderNotes'] ?? ''}'.contains(
                                        'استلام من المطبخ',
                                      )
                                      ? 'استلام من المطبخ'
                                      : 'توصيل لباب البيت',
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: ZaadColors.brown,
                                  ),
                                ),
                              ),
                              const Spacer(),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.9),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(
                                  formatJOD(_number(order['totalPrice'])),
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w900,
                                    fontSize: 12,
                                    color: ZaadColors.brown,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            '${order['restaurantName'] ?? ''}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 14,
                              color: ZaadColors.brown,
                            ),
                          ),
                          if ('${order['itemsSummary'] ?? ''}'.isNotEmpty)
                            Text(
                              '${order['itemsSummary']}',
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 12,
                                color: Color(0xFF57534E),
                              ),
                            ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Text(
                                _statusLabel(order['status']),
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w800,
                                  color: ZaadColors.olive,
                                ),
                              ),
                              const Spacer(),
                              const Text(
                                'التفاصيل والتتبع ←',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: ZaadColors.brown,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

class OrderDetailsScreen extends StatefulWidget {
  const OrderDetailsScreen({
    required this.api,
    required this.orderId,
    this.onReorderToCart,
    super.key,
  });

  final AuthApi api;
  final int orderId;
  final Future<void> Function(List<CartEntry> entries, int orderId)?
      onReorderToCart;

  @override
  State<OrderDetailsScreen> createState() => _OrderDetailsScreenState();
}

class _OrderDetailsScreenState extends State<OrderDetailsScreen> {
  Map<String, dynamic>? _order;
  bool _loading = true;
  bool _working = false;
  String? _error;
  Timer? _trackingTimer;
  int? _simulatedStep;

  static const _flowStages = [
    ('pending', 'تم استلام الطلب'),
    ('preparing', 'جاري التحضير البيتي'),
    ('on_the_way', 'خرج للتوصيل'),
    ('delivered', 'تم التسليم'),
  ];

  @override
  void initState() {
    super.initState();
    _load();
    _trackingTimer = Timer.periodic(const Duration(seconds: 20), (_) {
      if (mounted &&
          _order?['captainId'] != null &&
          const {
            'assigned_to_captain',
            'picked_up',
            'on_the_way',
          }.contains(_order?['status'])) {
        _load();
      }
    });
  }

  @override
  void dispose() {
    _trackingTimer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final order = _readObject(
        await widget.api.get('/orders/${widget.orderId}'),
      );
      if (mounted) {
        setState(() {
          _order = order;
          _loading = false;
        });
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error.toString().replaceFirst('FormatException: ', '');
          _loading = false;
        });
      }
    }
  }

  Future<void> _cancel() async {
    if (_working) return;
    setState(() => _working = true);
    try {
      await widget.api.post('/orders/${widget.orderId}/cancel');
      await _load();
    } catch (error) {
      if (mounted) {
        setState(
          () => _error = error.toString().replaceFirst('FormatException: ', ''),
        );
      }
    } finally {
      if (mounted) setState(() => _working = false);
    }
  }

  Future<void> _reorder() async {
    if (_working) return;
    setState(() => _working = true);
    try {
      final entries = await zaadLoadOrderEntriesForCart(
        widget.api,
        widget.orderId,
      );
      if (!mounted) return;
      if (entries.isEmpty) {
        setState(() => _error = 'تعذر تحميل أصناف الطلب إلى السلة');
        return;
      }
      if (widget.onReorderToCart != null) {
        Navigator.of(context).pop();
        await widget.onReorderToCart!(entries, widget.orderId);
        return;
      }
      await Navigator.of(context).pushReplacement<void, void>(
        MaterialPageRoute<void>(
          builder: (_) => CartScreen(api: widget.api, entries: entries),
        ),
      );
    } catch (error) {
      if (mounted) {
        setState(
          () => _error = error.toString().replaceFirst('FormatException: ', ''),
        );
      }
    } finally {
      if (mounted) setState(() => _working = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final order = _order;
    final status = '${order?['status'] ?? 'pending'}';
    final defaultIdx = status == 'delivered'
        ? 3
        : ['ready_for_pickup', 'assigned_to_captain', 'picked_up', 'on_the_way']
              .contains(status)
        ? 2
        : ['confirmed', 'preparing'].contains(status)
        ? 1
        : 0;
    final activeIdx = _simulatedStep ?? defaultIdx;

    final hPad = zaadHorizontalPadding(MediaQuery.sizeOf(context).width);

    return Scaffold(
      backgroundColor: ZaadColors.shellBg,
      body: Column(
        children: [
          SafeArea(
            bottom: false,
            child: Padding(
              padding: EdgeInsets.fromLTRB(hPad, 12, hPad, 8),
              child: GlassContainer(
                borderRadius: 22,
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 8,
                ),
                child: Row(
                  children: [
                    IconButton(
                      onPressed: () => Navigator.pop(context),
                      icon: const Icon(Icons.arrow_forward_rounded),
                    ),
                    Expanded(
                      child: Text(
                        'تتبع الطلب #${widget.orderId}',
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w900,
                          color: ZaadColors.brown,
                        ),
                      ),
                    ),
                    IconButton(
                      onPressed: _load,
                      icon: const Icon(Icons.refresh_rounded),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null && order == null
                ? Center(child: Text(_error!))
                : ListView(
                    padding: EdgeInsets.fromLTRB(hPad, 8, hPad, 28),
                    children: [
                      LayoutBuilder(
                        builder: (context, constraints) {
                          final trackingColumn = Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              GlassContainer(
                                borderRadius: 24,
                                padding: const EdgeInsets.all(16),
                                margin: const EdgeInsets.only(bottom: 12),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${order?['restaurantName'] ?? ''}',
                              style: const TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w900,
                                color: ZaadColors.brown,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              'الحالة: ${_statusLabel(status)} • المتوقع ${order?['expectedDeliveryMinutes'] ?? '—'} دقيقة',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 12.5,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'العنوان: ${order?['addressLine'] ?? ''} • ${order?['city'] ?? ''}',
                              style: const TextStyle(
                                fontSize: 12,
                                color: ZaadColors.brownSoft,
                              ),
                            ),
                            if ('${order?['orderNotes'] ?? ''}'.isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 6),
                                child: Text(
                                  'تفاصيل إضافية: ${order?['orderNotes']}',
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    color: ZaadColors.brownDark,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                      GlassContainer(
                        borderRadius: 24,
                        padding: const EdgeInsets.all(16),
                        margin: const EdgeInsets.only(bottom: 12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                for (var i = 0; i < _flowStages.length; i++)
                                  Expanded(
                                    child: Text(
                                      _flowStages[i].$2,
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w800,
                                        color: i <= activeIdx
                                            ? ZaadColors.brown
                                            : const Color(0xFFA8A29E),
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(999),
                              child: LinearProgressIndicator(
                                value: (activeIdx + 1) / _flowStages.length,
                                minHeight: 7,
                                backgroundColor: Colors.white,
                                valueColor: const AlwaysStoppedAnimation(
                                  ZaadColors.brown,
                                ),
                              ),
                            ),
                            const SizedBox(height: 10),
                            OutlinedButton(
                              onPressed: () {
                                setState(() {
                                  _simulatedStep =
                                      ((_simulatedStep ?? defaultIdx) + 1) %
                                      _flowStages.length;
                                });
                              },
                              child: const Text(
                                'محاكاة انتقال المرحلة التالية ←',
                              ),
                            ),
                          ],
                        ),
                      ),
                            ],
                          );
                          final invoiceColumn = Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              GlassContainer(
                                borderRadius: 24,
                                padding: const EdgeInsets.all(16),
                                margin: const EdgeInsets.only(bottom: 12),
                                child: Column(
                                  children: [
                                    for (final item
                                        in order?['items'] as List? ?? const [])
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text(
                                  '${item['productName']} × ${item['quantity']}',
                                ),
                                trailing: Text(
                                  formatJOD(_number(item['lineTotal'])),
                                ),
                              ),
                            const Divider(),
                            _invoiceRow(
                              'المنتجات',
                              order?['subtotalAmount'],
                            ),
                            _invoiceRow('التوصيل', order?['deliveryFee']),
                            _invoiceRow('الخصم', order?['discountAmount']),
                            _invoiceRow(
                              'الإجمالي',
                              order?['totalPrice'],
                              bold: true,
                            ),
                          ],
                        ),
                      ),
                      if (status == 'pending') ...[
                        OutlinedButton(
                          onPressed: _working ? null : _cancel,
                          child: const Text('إلغاء الطلب'),
                        ),
                        const SizedBox(height: 8),
                      ],
                      FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: ZaadColors.brown,
                          foregroundColor: Colors.white,
                          minimumSize: const Size.fromHeight(48),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        onPressed: _working ? null : _reorder,
                        child: const Text('إعادة الطلب'),
                      ),
                            ],
                          );
                          if (constraints.maxWidth >= 900) {
                            return Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(flex: 6, child: trackingColumn),
                                const SizedBox(width: 20),
                                Expanded(flex: 5, child: invoiceColumn),
                              ],
                            );
                          }
                          return Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [trackingColumn, invoiceColumn],
                          );
                        },
                      ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  Widget _invoiceRow(String label, dynamic value, {bool bold = false}) {
    final style = TextStyle(
      fontWeight: bold ? FontWeight.w900 : FontWeight.w600,
      color: bold ? ZaadColors.brown : null,
    );
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          Expanded(child: Text(label, style: style)),
          Text(formatJOD(_number(value)), style: style),
        ],
      ),
    );
  }
}
