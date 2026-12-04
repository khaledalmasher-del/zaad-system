import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:zaad_auth/zaad_auth.dart';

import 'package:mobile_customer/features/customer_design_widgets.dart';
import 'package:mobile_customer/features/customer_ordering.dart';
import 'package:mobile_customer/main.dart';

void main() {
  testWidgets('customer app keeps authentication before customer pages', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(
      ZaadApp(
        authApi: AuthApi(
          baseUrl: 'http://127.0.0.1:3000/api/v1',
          tokenStore: MemoryTokenStore(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('تسجيل الدخول'), findsOneWidget);
  });

  testWidgets('product choice dialog returns server catalog choice IDs', (
    WidgetTester tester,
  ) async {
    CartEntry? selected;
    final product = {
      'id': '10',
      'name': 'وجبة',
      'options': [
        {
          'groupId': '20',
          'name': 'الحجم',
          'selectionType': 'single',
          'options': [
            {'id': '101', 'name': 'كبير', 'priceDelta': '1.00'},
          ],
        },
      ],
      'addonGroups': const [],
    };

    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: FilledButton(
              onPressed: () async {
                selected = await showDialog<CartEntry>(
                  context: context,
                  builder: (_) => ProductChoicesDialog(product: product),
                );
              },
              child: const Text('اختيار'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('اختيار'));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(DropdownButton<int>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('كبير (+1.000)').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('أضف للسلة'));
    await tester.pumpAndSettle();

    expect(selected?.productId, 10);
    expect(selected?.optionIds, [101]);
  });

  testWidgets(
    'cart displays the empty state without asking for a client price',
    (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CartScreen(
            api: AuthApi(
              baseUrl: 'http://127.0.0.1:3000/api/v1',
              tokenStore: MemoryTokenStore(),
            ),
            entries: const [],
          ),
        ),
      );

      expect(find.text('السلة فارغة'), findsOneWidget);
      expect(find.text('السعر الإجمالي'), findsNothing);
    },
  );

  testWidgets(
    'home shell adapts across screen sizes, opens custom glass time picker, and reorder loads into cart',
    (WidgetTester tester) async {
      var directReorderCalled = false;
      http.Response jsonRes(Object body) => http.Response(
        jsonEncode(body),
        200,
        headers: const {'content-type': 'application/json; charset=utf-8'},
      );
      final client = MockClient((request) async {
        final path = request.url.path;
        if (path.endsWith('/stores')) {
          return jsonRes({
            'success': true,
            'data': [
              {
                'id': 1,
                'name': 'مطبخ أم عمر الكركية',
                'restaurantType': 'طبخات رئيسية',
                'branchName': 'خلدا',
                'city': 'عمّان',
                'isOpen': true,
              },
            ],
          });
        }
        if (path.endsWith('/orders')) {
          return jsonRes({
            'success': true,
            'data': [
              {
                'id': '6',
                'restaurantName': 'مطبخ أم عمر الكركية',
                'itemsSummary': 'منسف لحم بلدي',
                'totalPrice': '8.500',
                'status': 'delivered',
                'orderNotes': '',
              },
            ],
          });
        }
        if (path.endsWith('/orders/6') && request.method == 'GET') {
          return jsonRes({
            'success': true,
            'data': {
              'id': '6',
              'branchId': 1,
              'restaurantId': 1,
              'restaurantName': 'مطبخ أم عمر الكركية',
              'items': [
                {
                  'productId': 11,
                  'productName': 'منسف لحم بلدي',
                  'quantity': 2,
                  'unitPrice': '4.250',
                  'selectedOptions': const [
                    {'kind': 'option', 'id': 3, 'name': 'صينية وسط'},
                  ],
                  'specialInstructions': 'بدون مكسرات',
                },
              ],
            },
          });
        }
        if (path.endsWith('/orders/6/reorder')) {
          directReorderCalled = true;
          return jsonRes({});
        }
        return jsonRes({'success': true, 'data': []});
      });

      final api = AuthApi(
        baseUrl: 'http://127.0.0.1:3000/api/v1',
        tokenStore: MemoryTokenStore(),
        client: client,
      );

      await tester.binding.setSurfaceSize(const Size(1440, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: CustomerHomeShell(
              api: api,
              user: const {'fullName': 'سارة'},
              onLogout: () async {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(DualGlassCapsules), findsOneWidget);
      await tester.tap(find.text('لاحقاً'));
      await tester.pumpAndSettle();
      expect(find.byType(ZaadGlassDateTimeField), findsOneWidget);

      await tester.tap(find.byType(ZaadGlassDateTimeField));
      await tester.pumpAndSettle();
      expect(find.text('تحديد الموعد والوقت المناسب'), findsOneWidget);
      expect(find.text('تأكيد التاريخ والوقت'), findsOneWidget);
      await tester.tap(find.text('تأكيد التاريخ والوقت'));
      await tester.pumpAndSettle();

      await tester.drag(
        find.byType(Scrollable).first,
        const Offset(0, -350),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('إعادة الطلب').first);
      await tester.pumpAndSettle();

      expect(directReorderCalled, isFalse);
      expect(find.text('سلة المشتريات'), findsOneWidget);
      expect(find.text('2× منسف لحم بلدي'), findsOneWidget);

      // Verify narrow phone resize also renders without layout errors.
      await tester.binding.setSurfaceSize(const Size(360, 800));
      await tester.pumpAndSettle();
    },
  );
}
