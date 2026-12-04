import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile_driver/main.dart';
import 'package:zaad_auth/zaad_auth.dart';

const Map<String, String> _utf8JsonHeaders = {
  'content-type': 'application/json; charset=utf-8',
};

void main() {
  testWidgets('driver login screen shows captain portal branding', (
    tester,
  ) async {
    final mockApi = AuthApi(
      baseUrl: 'http://127.0.0.1:3000/api/v1',
      tokenStore: MemoryTokenStore(),
      client: MockClient(
        (_) async => http.Response('{}', 200, headers: _utf8JsonHeaders),
      ),
    );

    await tester.pumpWidget(ZaadCaptainApp(authApi: mockApi));
    await tester.pumpAndSettle();

    expect(find.text('تسجيل الدخول'), findsWidgets);
    expect(find.textContaining('CAPTAIN DELIVERY'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'captain workspace executes 2-phase trip, support triage, drawer tabs, and responsive layout',
    (tester) async {
      String currentOrderStatus = 'ready_for_pickup';
      final List<String> patchStatuses = <String>[];
      int locationPings = 0;

      final mockClient = MockClient((request) async {
        final path = request.url.path;
        if (path.endsWith('/captains/me')) {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'id': 1,
                'fullName': 'أحمد الطراونة',
                'availabilityStatus': 'available',
                'verificationStatus': 'verified',
                'vehicles': [
                  {
                    'id': 10,
                    'vehicleType': 'car',
                    'plateNumber': '20-48120',
                    'model': 'كيا سيراتو',
                    'color': 'فضي',
                    'isPrimary': true,
                  },
                ],
              },
            }),
            200,
            headers: _utf8JsonHeaders,
          );
        }
        if (path.endsWith('/orders') && request.method == 'GET') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': [
                {
                  'id': 3,
                  'status': currentOrderStatus,
                  'restaurantName': 'مطبخ أم عمر الكركية',
                  'restaurantAddress': 'تلاع العلي، عمّان',
                  'restaurantPhone': '+962791112233',
                  'customerName': 'سارة الحديدي',
                  'customerPhone': '+962795556677',
                  'deliveryAddress': 'خلدا، شارع وصفي التل',
                  'deliveryFee': '1.500',
                  'totalPrice': '9.250',
                  'paymentMethod': 'cash',
                  'orderNotes':
                      '[طلب مسبق: غداً 2:00 | المتبقي عند الاستلام: 7.400 JOD] سيارة حصراً',
                  'items': [
                    {'quantity': 1, 'productName': 'منسف كركي أصلي'},
                  ],
                },
              ],
            }),
            200,
            headers: _utf8JsonHeaders,
          );
        }
        if (path.endsWith('/captains/me/deliveries')) {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': [
                {
                  'id': 2,
                  'status': 'delivered',
                  'restaurantName': 'مطبخ الديوان',
                  'customerName': 'زيد العجلوني',
                  'deliveryAddress': 'الجبيهة',
                  'deliveryFee': '1.750',
                  'totalPrice': '14.500',
                  'paymentMethod': 'cash',
                },
              ],
            }),
            200,
            headers: _utf8JsonHeaders,
          );
        }
        if (path.endsWith('/captains/me/earnings')) {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'deliveredCount': currentOrderStatus == 'delivered' ? 2 : 1,
                'grossDeliveryFees': currentOrderStatus == 'delivered'
                    ? '3.250'
                    : '1.750',
                'platformCommissions': '0.350',
                'netEarnings': currentOrderStatus == 'delivered'
                    ? '2.900'
                    : '1.400',
                'codCollectedTotal': '14.500',
                'wallet': {
                  'balance': '2.900',
                  'currencyCode': 'JOD',
                  'status': 'active',
                },
              },
            }),
            200,
            headers: _utf8JsonHeaders,
          );
        }
        if (path.endsWith('/orders/3/status') && request.method == 'PATCH') {
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          currentOrderStatus = body['status'].toString();
          patchStatuses.add(currentOrderStatus);
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {'id': 3, 'status': currentOrderStatus},
            }),
            200,
            headers: _utf8JsonHeaders,
          );
        }
        if (path.endsWith('/orders/3/location') && request.method == 'PATCH') {
          locationPings++;
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {'ok': true},
            }),
            200,
            headers: _utf8JsonHeaders,
          );
        }
        return http.Response(
          jsonEncode({'success': true, 'data': {}}),
          200,
          headers: _utf8JsonHeaders,
        );
      });

      final tokenStore = MemoryTokenStore();
      await tokenStore.saveTokens('access-1', 'refresh-1');
      final api = AuthApi(
        baseUrl: 'http://127.0.0.1:3000/api/v1',
        tokenStore: tokenStore,
        client: mockClient,
      );

      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      for (final size in const [Size(1440, 900), Size(360, 800)]) {
        currentOrderStatus = 'ready_for_pickup';
        patchStatuses.clear();
        locationPings = 0;

        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1.0;

        await tester.pumpWidget(
          MaterialApp(
            key: ValueKey('app_$size'),
            theme: buildZaadAppTheme(),
            builder: (context, child) => Directionality(
              textDirection: TextDirection.rtl,
              child: child ?? const SizedBox.shrink(),
            ),
            home: CaptainWorkspace(
              key: ValueKey('workspace_$size'),
              api: api,
              user: const {'id': 7, 'fullName': 'أحمد الطراونة'},
              onLogout: () async {},
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('طلب جاهز للتوصيل #3'), findsOneWidget);
        expect(find.text('سيارة حصراً'), findsOneWidget);
        expect(find.text('+1.500 د.أ'), findsOneWidget);
        expect(find.textContaining('7.400 د.أ'), findsOneWidget);
        expect(tester.takeException(), isNull);

        // Accept offer -> Phase 1: Pickup from Kitchen
        await tester.ensureVisible(find.text('قبول الرحلة (+1.500 د.أ)'));
        await tester.tap(find.text('قبول الرحلة (+1.500 د.أ)'));
        await tester.pumpAndSettle();

        expect(patchStatuses, ['assigned_to_captain']);
        expect(locationPings, greaterThanOrEqualTo(1));
        expect(find.text('المرحلة ١: الاستلام من المطبخ'), findsOneWidget);
        expect(find.text('مطبخ أم عمر الكركية'), findsWidgets);
        expect(find.text('تم الاستلام من المطبخ'), findsOneWidget);
        expect(tester.takeException(), isNull);

        // Phase 1 -> Phase 2: Deliver to Customer
        await tester.ensureVisible(find.text('تم الاستلام من المطبخ'));
        await tester.tap(find.text('تم الاستلام من المطبخ'));
        await tester.pumpAndSettle();

        expect(patchStatuses, ['assigned_to_captain', 'picked_up', 'on_the_way']);
        expect(find.text('المرحلة ٢: التسليم للعميل'), findsOneWidget);
        expect(find.text('سارة الحديدي'), findsOneWidget);
        expect(find.text('تم تسليم الطلب للعميل بنجاح'), findsOneWidget);
        expect(tester.takeException(), isNull);

        // Complete delivery -> Delivered
        await tester.ensureVisible(find.text('تم تسليم الطلب للعميل بنجاح'));
        await tester.tap(find.text('تم تسليم الطلب للعميل بنجاح'));
        await tester.pumpAndSettle();

        expect(patchStatuses.last, 'delivered');
        expect(
          find.text('أنت متاح الآن • بانتظار إشعارات الطلبات من مطابخ عمّان'),
          findsOneWidget,
        );

        // Support sheet
        await tester.tap(find.byIcon(Icons.headset_mic_rounded));
        await tester.pumpAndSettle();
        expect(find.text('مركز مساعدة الكابتن'), findsOneWidget);
        await tester.tap(find.byTooltip('إغلاق'));
        await tester.pumpAndSettle();

        // Navigate via Hamburger Drawer -> Deliveries
        await tester.tap(find.byIcon(Icons.menu_rounded).first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('سجل التوصيلات'));
        await tester.pumpAndSettle();
        expect(find.text('سجل التوصيلات المكتملة'), findsOneWidget);
        expect(find.textContaining('مطبخ الديوان'), findsOneWidget);
        expect(tester.takeException(), isNull);

        // Navigate via Hamburger Drawer -> Wallet & COD
        await tester.tap(find.byIcon(Icons.menu_rounded).first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('المحفظة والعهدة'));
        await tester.pumpAndSettle();
        expect(find.text('رصيد محفظة الكابتن المتاح'), findsOneWidget);
        expect(find.text('14.500 د.أ'), findsWidgets);
        expect(find.text('الحد الأقصى: 100.000 د.أ'), findsOneWidget);
        expect(find.text('توريد عهدة الكاش الحالية'), findsOneWidget);
        expect(tester.takeException(), isNull);

        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      }
    },
  );

  testWidgets('multi-vehicle captain prompts vehicle selector after load', (
    tester,
  ) async {
    final mockClient = MockClient((request) async {
      final path = request.url.path;
      if (path.endsWith('/captains/me')) {
        return http.Response(
          jsonEncode({
            'success': true,
            'data': {
              'id': 2,
              'fullName': 'عمر الشوبكي',
              'availabilityStatus': 'available',
              'vehicles': [
                {
                  'id': 21,
                  'vehicleType': 'car',
                  'plateNumber': '11-10101',
                  'model': 'هيونداي أكسنت',
                  'isPrimary': true,
                },
                {
                  'id': 22,
                  'vehicleType': 'scooter',
                  'plateNumber': 'M-902',
                  'model': 'سكوتر سريع',
                  'isPrimary': false,
                },
              ],
            },
          }),
          200,
          headers: _utf8JsonHeaders,
        );
      }
      if (path.endsWith('/orders') || path.endsWith('/captains/me/deliveries')) {
        return http.Response(
          jsonEncode({'success': true, 'data': []}),
          200,
          headers: _utf8JsonHeaders,
        );
      }
      if (path.endsWith('/captains/me/earnings')) {
        return http.Response(
          jsonEncode({
            'success': true,
            'data': {
              'deliveredCount': 0,
              'netEarnings': '0.000',
              'codCollectedTotal': '0.000',
              'wallet': {'balance': '0.000'},
            },
          }),
          200,
          headers: _utf8JsonHeaders,
        );
      }
      return http.Response(
        jsonEncode({'success': true, 'data': {}}),
        200,
        headers: _utf8JsonHeaders,
      );
    });

    final tokenStore = MemoryTokenStore();
    await tokenStore.saveTokens('access-2', 'refresh-2');
    final api = AuthApi(
      baseUrl: 'http://127.0.0.1:3000/api/v1',
      tokenStore: tokenStore,
      client: mockClient,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildZaadAppTheme(),
        builder: (context, child) => Directionality(
          textDirection: TextDirection.rtl,
          child: child ?? const SizedBox.shrink(),
        ),
        home: CaptainWorkspace(
          api: api,
          user: const {'id': 8, 'fullName': 'عمر الشوبكي'},
          onLogout: () async {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('اختيار المركبة للعمل اليوم'), findsOneWidget);
    expect(find.textContaining('هيونداي أكسنت'), findsWidgets);
    expect(find.textContaining('سكوتر سريع'), findsWidgets);

    await tester.tap(find.textContaining('سكوتر سريع'));
    await tester.pumpAndSettle();

    expect(find.text('اختيار المركبة للعمل اليوم'), findsNothing);
    expect(find.textContaining('سكوتر سريع'), findsWidgets);
    expect(tester.takeException(), isNull);
  });
}
