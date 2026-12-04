// This is a basic Flutter widget test.
//
// To perform an interaction with a widget in your test, use the WidgetTester
// utility in the flutter_test package. For example, you can send tap and scroll
// gestures. You can also use WidgetTester to find child widgets in the widget
// tree, read text, and verify that the values of widget properties are correct.

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:zaad_auth/zaad_auth.dart';

import 'package:mobile_store/main.dart';
import 'package:mobile_store/restaurant_workspace.dart';

class _RestaurantApiClient extends http.BaseClient {
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final path = request.url.path;
    final data = switch (path) {
      '/api/v1/orders' => [
        {
          'id': '99',
          'customerName': 'عميل زاد',
          'city': 'عمّان - خلدا',
          'status': 'pending',
          'itemsSummary': 'سدر منسف أردني × 1',
          'merchantSubtotal': 17.647,
          'commissionAmount': 2.647,
          'merchantNet': 15.0,
          'contractCommissionRate': '15.00',
          'totalPrice': 17.647,
          'currencyCode': 'JOD',
          'branchId': '7',
        },
        {
          'id': '100',
          'customerName': 'ليلى الخصاونة',
          'city': 'عمّان - عبدون',
          'status': 'preparing',
          'itemsSummary': 'سدر مقلوبة عائلية × 1',
          'merchantSubtotal': 20.0,
          'commissionAmount': 3.0,
          'merchantNet': 17.0,
          'contractCommissionRate': '15.00',
          'totalPrice': 20.0,
          'currencyCode': 'JOD',
          'branchId': '7',
        },
      ],
      '/api/v1/restaurant/branches' => [
        {
          'id': '7',
          'name': 'مطبخ أم عمر الكركية',
          'city': 'عمّان',
          'isOpen': true,
          'isActive': true,
          'preparationTimeMinutes': 35,
          'openingHours': [],
        },
      ],
      '/api/v1/restaurant/products' => [
        {
          'id': '11',
          'name': 'منسف أردني باللحم البلدي',
          'description':
              'منسف أصيل [ZAAD_META:{"prep":"45 دقيقة","allowCustom":true,"custom":["بدون مكسرات","زيادة جميد"],"portions":[{"label":"وجبة فردية","price":7.5,"available":true},{"label":"سدر عائلي","price":26.0,"available":true}]}]',
          'price': 8.5,
          'merchantPrice': 7.5,
          'currencyCode': 'JOD',
          'isAvailable': true,
        },
      ],
      '/api/v1/restaurant/quick-replies' ||
      '/api/v1/restaurant/notifications' ||
      '/api/v1/restaurant/categories' ||
      '/api/v1/restaurant/reviews' => [],
      '/api/v1/restaurant/dashboard' => {
        'salesTotal': 15,
        'merchantGrossTotal': 17.647,
        'commissionTotal': 2.647,
        'contractCommissionRate': '15.00',
        'completedCount': 1,
        'cancelledCount': 0,
        'activeCount': 1,
        'ordersCount': 2,
        'averageOrderValue': 15,
      },
      _ => <dynamic>[],
    };
    final body = jsonEncode({
      'success': true,
      'data': data,
      'message': 'ok',
      'errorCode': null,
    });
    return http.StreamedResponse(
      Stream.value(utf8.encode(body)),
      200,
      headers: {'content-type': 'application/json'},
    );
  }
}

void main() {
  testWidgets('store app displays its orders screen', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(
      ZaadKitchenPartnerApp(
        authApi: AuthApi(
          baseUrl: 'http://127.0.0.1:3000/api/v1',
          tokenStore: MemoryTokenStore(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('تسجيل الدخول'), findsOneWidget);
    expect(find.text('KITCHEN PARTNER'), findsOneWidget);
  });

  testWidgets('restaurant workspace renders responsive tabs, menu editor, captain modal, and 3-decimal wallet ledger', (
    WidgetTester tester,
  ) async {
    final api = AuthApi(
      baseUrl: 'http://127.0.0.1:3000/api/v1',
      tokenStore: MemoryTokenStore(),
      client: _RestaurantApiClient(),
    );
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: RestaurantWorkspace(api: api),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('طلب #99'), findsOneWidget);
    expect(find.textContaining('صافي المطبخ: 15.000'), findsOneWidget);

    await tester.tap(find.text('تحضير'));
    await tester.pumpAndSettle();
    expect(find.text('طلب #100'), findsOneWidget);
    expect(find.text('طلب كابتن'), findsOneWidget);

    await tester.tap(find.text('طلب كابتن'));
    await tester.pumpAndSettle();
    expect(find.text('تخصيص سيارة حصراً (Car Only)'), findsOneWidget);
    await tester.tap(find.byTooltip('إغلاق').last);
    await tester.pumpAndSettle();

    await tester.tap(find.text('المنيو'));
    await tester.pumpAndSettle();
    expect(find.text('إدارة منيو المطبخ'), findsOneWidget);
    expect(find.text('منسف أردني باللحم البلدي'), findsOneWidget);
    expect(find.text('7.500 د.أ'), findsWidgets);

    await tester.tap(find.text('تعديل شامل والأحجام'));
    await tester.pumpAndSettle();
    expect(find.text('الأحجام والأسعار (د.أ)'), findsOneWidget);
    expect(find.text('السماح للعميل بتعديل المكونات'), findsOneWidget);
    expect(find.text('صورة الوجبة (تظهر في تطبيق الزبون)'), findsOneWidget);
    expect(find.text('رفع صورة من الجهاز'), findsOneWidget);
    expect(
      resolveZaadMediaUrl(
        '/uploads/products/mansaf.png',
        apiBaseUrl: api.baseUrl,
      ),
      'http://127.0.0.1:3000/uploads/products/mansaf.png',
    );
    await tester.tap(find.byTooltip('إغلاق').last);
    await tester.pumpAndSettle();

    await tester.tap(find.text('الأرباح'));
    await tester.pumpAndSettle();
    expect(find.text('المحفظة والأرباح المالية'), findsOneWidget);
    expect(find.text('15.000 د.أ'), findsWidgets);
    expect(find.text('-2.647 د.أ'), findsOneWidget);
    expect(find.text('تحصيل الكباتن عند التسليم (عهدة)'), findsOneWidget);
    expect(find.textContaining('طلبات التوصيل يحصّل الكابتن قيمتها'), findsOneWidget);

    // Confirm narrow mobile size renders with zero layout overflows.
    await tester.binding.setSurfaceSize(const Size(360, 800));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}
