import 'dart:async';

import 'package:flutter/material.dart';
import 'package:zaad_auth/zaad_auth.dart';

import 'constants/api_config.dart';
import 'features/customer_design_widgets.dart';
import 'features/customer_ordering.dart';

void main() {
  runApp(const ZaadApp());
}

class ZaadApp extends StatefulWidget {
  const ZaadApp({super.key, this.authApi});

  final AuthApi? authApi;

  @override
  State<ZaadApp> createState() => _ZaadAppState();
}

class _ZaadAppState extends State<ZaadApp> {
  late final AuthApi _api = widget.authApi ?? AuthApi(baseUrl: ApiConfig.baseUrl);

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'تطبيق زاد (ZAAD)',
      debugShowCheckedModeBanner: false,
      theme: buildZaadAppTheme(),
      builder: (context, child) => Directionality(
        textDirection: TextDirection.rtl,
        child: child ?? const SizedBox.shrink(),
      ),
      home: AuthGate(
        api: _api,
        role: 'customer',
        title: 'تطبيق زاد (ZAAD)',
        childBuilder: (context, user, onLogout) =>
            CustomerHomeShell(api: _api, user: user, onLogout: onLogout),
      ),
    );
  }
}

class CustomerHomeShell extends StatefulWidget {
  const CustomerHomeShell({
    required this.api,
    required this.user,
    required this.onLogout,
    super.key,
  });

  final AuthApi api;
  final Map<String, dynamic> user;
  final Future<void> Function() onLogout;

  @override
  State<CustomerHomeShell> createState() => _CustomerHomeShellState();
}

class _CustomerHomeShellState extends State<CustomerHomeShell> {
  int _index = 0;
  bool _isPickup = false;
  bool _isPreorder = false;
  String _preorderSlot = zaadDefaultPreorderLabel();
  AmmanMapLocationSelection _location = const AmmanMapLocationSelection(
    area: 'عمّان - خلدا',
    street: 'شارع وصفي التل، مجمع 42',
    tag: 'المنزل',
    latitude: 31.9963,
    longitude: 35.8458,
  );

  final List<CartEntry> _cart = [];
  final Set<int> _favoriteIds = {1};
  List<Map<String, dynamic>> _stores = [];
  List<Map<String, dynamic>> _orders = [];

  String get _draftStorageKey =>
      'zaad.customer.draft.${widget.user['id'] ?? 'guest'}';

  @override
  void initState() {
    super.initState();
    _restoreLocalDraft();
    _syncShellData();
  }

  Future<void> _restoreLocalDraft() async {
    final cached = await widget.api.readJsonCache(_draftStorageKey);
    if (cached == null || !mounted) return;
    final rawCart = cached['cart'];
    final restoredCart = rawCart is List
        ? rawCart.map(CartEntry.fromDraftJson).whereType<CartEntry>().toList()
        : const <CartEntry>[];
    final locRaw = cached['location'];
    final favRaw = cached['favoriteIds'];

    setState(() {
      if (restoredCart.isNotEmpty && _cart.isEmpty) {
        _cart.addAll(restoredCart);
      }
      if (cached['isPickup'] is bool) _isPickup = cached['isPickup'] as bool;
      if (cached['isPreorder'] is bool) {
        _isPreorder = cached['isPreorder'] as bool;
      }
      if (cached['preorderSlot'] is String &&
          (cached['preorderSlot'] as String).trim().isNotEmpty) {
        _preorderSlot = cached['preorderSlot'] as String;
      }
      if (locRaw is Map) {
        _location = AmmanMapLocationSelection(
          area: '${locRaw['area'] ?? _location.area}',
          street: '${locRaw['street'] ?? _location.street}',
          tag: '${locRaw['tag'] ?? _location.tag}',
          latitude:
              double.tryParse('${locRaw['latitude'] ?? ''}') ??
              _location.latitude,
          longitude:
              double.tryParse('${locRaw['longitude'] ?? ''}') ??
              _location.longitude,
        );
      }
      if (favRaw is List) {
        _favoriteIds
          ..clear()
          ..addAll(favRaw.map((e) => int.tryParse('$e') ?? 0).where((i) => i > 0));
      }
    });
  }

  void _persistLocalDraft() {
    unawaited(
      widget.api.saveJsonCache(_draftStorageKey, {
        'isPickup': _isPickup,
        'isPreorder': _isPreorder,
        'preorderSlot': _preorderSlot,
        'favoriteIds': _favoriteIds.toList(),
        'location': {
          'area': _location.area,
          'street': _location.street,
          'tag': _location.tag,
          'latitude': _location.latitude,
          'longitude': _location.longitude,
        },
        'cart': _cart.map((e) => e.toDraftJson()).toList(),
      }),
    );
  }

  Future<void> _syncShellData() async {
    try {
      final results = await Future.wait<dynamic>([
        widget.api.getJson('/stores'),
        widget.api.getJson('/orders'),
      ]);
      if (!mounted) return;
      final storesRaw = (results[0] as List?) ?? const [];
      final ordersRaw = (results[1] as List?) ?? const [];
      setState(() {
        _stores = storesRaw
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
        _orders = ordersRaw
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
      });
    } catch (_) {}
  }

  Future<void> _addToCart(CartEntry entry) async {
    if (_cart.isNotEmpty && _cart.first.branchId != entry.branchId) {
      final replace = await showDialog<bool>(
        context: context,
        builder: (ctx) => Dialog(
          backgroundColor: Colors.transparent,
          child: GlassContainer(
            borderRadius: 32,
            padding: const EdgeInsets.all(20),
            tintColor: ZaadColors.cream.withValues(alpha: 0.96),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: ZaadColors.goldLight,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: const Icon(
                    Icons.error_outline_rounded,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(height: 12),
                const Text(
                  'الطلب من مطبخ بيتي واحد',
                  style: TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 15,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'سلتك تحتوي حالياً على وجبات من (${_cart.first.kitchenName}). هل ترغب ببدء سلة جديدة من (${entry.kitchenName}) لضمان وصول الأكل ساخناً؟',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 12,
                    color: Color(0xFF57534E),
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: ZaadColors.brown,
                          side: const BorderSide(color: Colors.white),
                          backgroundColor: Colors.white.withValues(alpha: 0.85),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        onPressed: () => Navigator.pop(ctx, false),
                        child: const Text(
                          'الإبقاء على السلة',
                          style: TextStyle(fontSize: 11.5),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: ZaadColors.brown,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        onPressed: () => Navigator.pop(ctx, true),
                        child: const Text(
                          'بدء سلة جديدة',
                          style: TextStyle(fontSize: 11.5),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      );
      if (replace != true || !mounted) return;
      setState(() {
        _cart
          ..clear()
          ..add(entry);
      });
      _persistLocalDraft();
      showZaadSnack(
        context,
        'تم بدء سلة جديدة وإضافة "${entry.product['name']}"',
      );
      return;
    }

    setState(() => _cart.add(entry));
    _persistLocalDraft();
    showZaadSnack(context, 'تمت إضافة "${entry.product['name']}" إلى السلة');
  }

  Future<void> _openStoreMenu(Map<String, dynamic> store) async {
    try {
      final menu = Map<String, dynamic>.from(
        await widget.api.getJson('/stores/${store['id']}/menu') as Map,
      );
      if (!mounted) return;
      final sid = int.tryParse('${store['id'] ?? store['restaurantId'] ?? 0}') ?? 0;
      await Navigator.of(context).push<void>(
        MaterialPageRoute<void>(
          builder: (_) => RestaurantMenuScreen(
            api: widget.api,
            menu: menu,
            defaultPreorder: _isPreorder,
            defaultPreorderSlot: _preorderSlot,
            isFavorite: _favoriteIds.contains(sid),
            onToggleFavorite: () => _toggleFavorite(sid),
            onAdd: _addToCart,
          ),
        ),
      );
    } on AuthException catch (e) {
      if (mounted) showZaadSnack(context, e.message);
    }
  }

  void _toggleFavorite(int id) {
    setState(() {
      if (_favoriteIds.contains(id)) {
        _favoriteIds.remove(id);
        showZaadSnack(context, 'تمت الإزالة من المفضلة');
      } else {
        _favoriteIds.add(id);
        showZaadSnack(context, 'تمت الإضافة إلى مطابخك المفضلة');
      }
    });
    _persistLocalDraft();
  }

  Future<void> _loadReorderEntries(
    List<CartEntry> entries,
    int orderId,
  ) async {
    if (entries.isEmpty) {
      if (mounted) {
        showZaadSnack(context, 'تعذر العثور على وجبات متاحة لإعادة الطلب');
      }
      return;
    }
    if (_cart.isNotEmpty && _cart.first.branchId != entries.first.branchId) {
      final replace = await showDialog<bool>(
        context: context,
        builder: (ctx) => Dialog(
          backgroundColor: Colors.transparent,
          child: GlassContainer(
            borderRadius: 32,
            padding: const EdgeInsets.all(20),
            tintColor: ZaadColors.cream.withValues(alpha: 0.96),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: ZaadColors.goldLight,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: const Icon(
                    Icons.shopping_bag_rounded,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(height: 12),
                const Text(
                  'الطلب من مطبخ بيتي واحد',
                  style: TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 15,
                    color: ZaadColors.brown,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'سلتك تحتوي حالياً على وجبات من (${_cart.first.kitchenName}). هل ترغب باستبدالها بوجبات الطلب #$orderId من (${entries.first.kitchenName})؟',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 12,
                    color: Color(0xFF57534E),
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: ZaadColors.brown,
                          side: const BorderSide(color: Colors.white),
                          backgroundColor: Colors.white.withValues(alpha: 0.85),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        onPressed: () => Navigator.pop(ctx, false),
                        child: const Text(
                          'الإبقاء على السلة',
                          style: TextStyle(fontSize: 11.5),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: ZaadColors.brown,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        onPressed: () => Navigator.pop(ctx, true),
                        child: const Text(
                          'نقل إلى السلة',
                          style: TextStyle(fontSize: 11.5),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      );
      if (replace != true || !mounted) return;
      setState(() {
        _cart
          ..clear()
          ..addAll(entries);
        _index = 2;
      });
      _persistLocalDraft();
      showZaadSnack(
        context,
        'تم نقل وجبات الطلب #$orderId إلى السلة للمراجعة وإتمام الطلب',
      );
      return;
    }

    setState(() {
      _cart.addAll(entries);
      _index = 2;
    });
    _persistLocalDraft();
    showZaadSnack(
      context,
      'تم نقل وجبات الطلب #$orderId إلى السلة للمراجعة وإتمام الطلب',
    );
  }

  Future<void> _reorderOrder(int orderId) async {
    try {
      final entries = await zaadLoadOrderEntriesForCart(widget.api, orderId);
      if (!mounted) return;
      await _loadReorderEntries(entries, orderId);
    } on AuthException catch (e) {
      if (mounted) showZaadSnack(context, e.message);
    } catch (_) {
      if (mounted) showZaadSnack(context, 'تعذر نقل أصناف الطلب إلى السلة حالياً');
    }
  }

  double get _cartGrandTotal {
    final sub = _cart.fold<double>(
      0,
      (s, e) => s + e.effectiveUnitPrice * e.quantity,
    );
    if (sub <= 0) return 0;
    return sub + (_isPickup ? 0.0 : 1.5);
  }

  @override
  Widget build(BuildContext context) {
    final totalQty = _cart.fold<int>(0, (s, e) => s + e.quantity);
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
          IndexedStack(
            index: _index,
            children: [
              StoresScreen(
                api: widget.api,
                user: widget.user,
                onLogout: widget.onLogout,
                location: _location,
                isPickup: _isPickup,
                isPreorder: _isPreorder,
                preorderSlot: _preorderSlot,
                favoriteIds: _favoriteIds,
                cart: _cart,
                orders: _orders,
                onLocationSelected: (loc) {
                  setState(() => _location = loc);
                  _persistLocalDraft();
                },
                onPickupChanged: (v) {
                  setState(() => _isPickup = v);
                  _persistLocalDraft();
                },
                onPreorderChanged: (v) {
                  setState(() => _isPreorder = v);
                  _persistLocalDraft();
                },
                onSlotChanged: (slot) {
                  setState(() => _preorderSlot = slot);
                  _persistLocalDraft();
                },
                onToggleFavorite: _toggleFavorite,
                onAddEntry: _addToCart,
                onOrdersTabTap: () => setState(() => _index = 3),
                onReorderOrder: _reorderOrder,
              ),
              AllKitchensScreen(
                api: widget.api,
                stores: _stores,
                favoriteIds: _favoriteIds,
                onToggleFavorite: _toggleFavorite,
                onOpenKitchen: _openStoreMenu,
              ),
              CartCheckoutPanel(
                api: widget.api,
                entries: _cart,
                location: _location,
                isPickup: _isPickup,
                isPreorder: _isPreorder,
                preorderSlot: _preorderSlot,
                user: widget.user,
                onChangeQuantity: (idx, delta) {
                  setState(() {
                    final next = _cart[idx].quantity + delta;
                    if (next <= 0) {
                      _cart.removeAt(idx);
                    } else {
                      _cart[idx] = _cart[idx].copyWith(quantity: next);
                    }
                  });
                  _persistLocalDraft();
                },
                onRemoveItem: (idx) {
                  setState(() => _cart.removeAt(idx));
                  _persistLocalDraft();
                },
                onPickLocation: (loc) {
                  setState(() => _location = loc);
                  _persistLocalDraft();
                },
                onModifyTimingTap: () => setState(() => _index = 0),
                onBrowseKitchensTap: () => setState(() => _index = 0),
                onOrderPlaced: () {
                  setState(() {
                    _cart.clear();
                    _index = 0;
                  });
                  _persistLocalDraft();
                  _syncShellData();
                },
              ),
              OrderHistoryScreen(
                api: widget.api,
                externalOrders: _orders,
                onRefreshOrders: _syncShellData,
                onReorderToCart: _loadReorderEntries,
              ),
            ],
          ),
          if (totalQty > 0 && _index != 2)
            Positioned(
              left: hPad,
              right: hPad,
              bottom: 80,
              child: SafeArea(
                top: false,
                child: FloatingCheckoutBar(
                  itemCount: totalQty,
                  totalPrice: _cartGrandTotal,
                  onTap: () => setState(() => _index = 2),
                ),
              ),
            ),
          Positioned(
            left: hPad,
            right: hPad,
            bottom: 12,
            child: SafeArea(
              top: false,
              child: BottomGlassDock(
                selectedIndex: _index,
                cartCount: totalQty,
                onSelect: (idx) {
                  setState(() => _index = idx);
                  if (idx == 1 || idx == 3) _syncShellData();
                },
              ),
            ),
          ),
        ],
      ),
    );
  }
}
